import type { DbClient } from "@speakup/db";
import {
  ErrorCode,
  FunnelInsightsQuerySchema,
  FunnelInsightsResponseSchema,
  FunnelSlugSchema,
  isSplitNode,
  StoredFunnelDefinitionSchema,
  StoredFunnelDraftSchema,
  toV2,
  type FunnelInsightsResponse,
  type FunnelSplitBranchResult,
} from "@speakup/shared";
import type { FastifyPluginAsyncZod } from "fastify-type-provider-zod";
import { z } from "zod";
import { AppError } from "../plugins/error-handler.js";
import type { FunnelInsightsCounts, FunnelInsightsRepo } from "../services/funnel-insights.js";

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * The migration that adds FunnelHop hasn't run yet: Prisma's "table does not exist" (P2021), or
 * Postgres's own (42P01) as a raw query reports it.
 */
function isMissingTable(err: unknown): boolean {
  if (typeof err !== "object" || err === null) return false;
  if ("code" in err && err.code === "P2021") return true;
  return "message" in err && typeof err.message === "string" && err.message.includes("42P01");
}

/** The split node ids of a stored definition or draft (once parsed); none without one. */
function splitIdsOf(def: Parameters<typeof toV2>[0] | undefined): string[] {
  if (!def) return [];
  return Object.entries(toV2(def).nodes).flatMap(([id, node]) => (isSplitNode(node) ? [id] : []));
}

/**
 * The funnel insights (issue #72) for the editor's overlay: how many sessions reached each node
 * and took each wire, and what each A/B split branch's visitors did, over the last 7, 30 or 90
 * days. Counted from FunnelHop (the wires the web app reports as visitors move on). Unclaimed
 * sessions are deleted after 7 days with their hops, so a longer range counts everyone of the
 * last 7 days plus the visitors who signed up before that.
 */
export const adminFunnelInsightsRoutes: FastifyPluginAsyncZod<{
  db: DbClient;
  insights: FunnelInsightsRepo;
}> = async (app, { db, insights }) => {
  app.get(
    "/admin/funnels/:slug/insights",
    {
      schema: {
        params: z.strictObject({ slug: FunnelSlugSchema }),
        querystring: FunnelInsightsQuerySchema,
        response: { 200: FunnelInsightsResponseSchema },
      },
    },
    async (request): Promise<FunnelInsightsResponse> => {
      const funnel = await db.funnel.findUnique({
        where: { slug: request.params.slug },
        select: { id: true, definition: true, draftDefinition: true },
      });
      if (!funnel) throw new AppError(404, ErrorCode.NOT_FOUND, "Funnel not found");

      const { days } = request.query;
      const since = new Date(Date.now() - days * DAY_MS);
      // The splits the editor may draw: in what visitors see and in the draft being edited.
      const splits = [
        ...new Set([
          ...splitIdsOf(StoredFunnelDefinitionSchema.safeParse(funnel.definition).data),
          ...splitIdsOf(StoredFunnelDraftSchema.safeParse(funnel.draftDefinition).data),
        ]),
      ];

      let counts: FunnelInsightsCounts;
      try {
        counts = await insights.counts(funnel.id, since, splits);
      } catch (err) {
        if (!isMissingTable(err)) throw err;
        throw new AppError(
          503,
          ErrorCode.NOT_CONFIGURED,
          "Insights aren't set up on this server yet",
        );
      }

      const results: Record<string, Record<string, FunnelSplitBranchResult>> = {};
      for (const id of splits) results[id] = {};
      for (const { node, branch, visitors, signups, purchases } of counts.branches) {
        const split = results[node];
        if (split) split[branch] = { visitors, signups, purchases };
      }
      return {
        days,
        since: since.toISOString(),
        sessions: counts.sessions,
        nodes: Object.fromEntries(counts.nodes.map(({ to, sessions }) => [to, { sessions }])),
        edges: counts.edges.map(({ from, exit, to, sessions }) => ({
          from: from === "" ? null : from,
          exit: from === "" ? null : exit,
          to,
          sessions,
        })),
        splits: results,
      };
    },
  );
};
