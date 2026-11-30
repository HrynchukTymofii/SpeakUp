import type { DbClient } from "@speakup/db";
import {
  ErrorCode,
  funnelAssetRefs,
  FunnelResponseSchema,
  FunnelSlugSchema,
  FunnelVersionQuerySchema,
  type FunnelAssetsMeta,
  type FunnelDefinitionV2,
} from "@speakup/shared";
import type { FastifyPluginAsyncZod } from "fastify-type-provider-zod";
import { z } from "zod";
import { AppError } from "../plugins/error-handler.js";
import { servableDefinition } from "../services/funnel-versions.js";
import { isMissingTable } from "../services/plans.js";

/**
 * Short shared cache: ad traffic lands on the same few funnels, and a published change should
 * still show up within a minute or so.
 */
const LIVE_CACHE_CONTROL = "public, max-age=60, stale-while-revalidate=300";
/** A published version never changes, so it can be cached for good. */
const VERSION_CACHE_CONTROL = "public, max-age=31536000, immutable";

/**
 * The kind and measured size of the uploaded media a graph uses (issue #72), so screens reserve
 * their space; undefined when it uses none. Only ready assets are listed (publish checks they all
 * are). Before the media table exists the funnel is still served, without sizes.
 */
async function assetSizes(
  db: DbClient,
  graph: FunnelDefinitionV2,
): Promise<FunnelAssetsMeta | undefined> {
  const ids = [...new Set(funnelAssetRefs(graph).map((ref) => ref.id))];
  if (ids.length === 0) return undefined;
  try {
    const rows = await db.funnelAsset.findMany({
      where: { id: { in: ids }, status: "ready" },
      select: { id: true, kind: true, width: true, height: true },
    });
    return Object.fromEntries(
      rows.map(({ id, kind, width, height }) => [id, { kind, width, height }]),
    );
  } catch (err) {
    if (isMissingTable(err)) return {};
    throw err;
  }
}

/**
 * The graph without screen names (#89): they're the editor's labels, not for visitors, and web
 * bundles from before names (a strict schema) can't read a node that has one.
 */
function withoutScreenNames(def: FunnelDefinitionV2): FunnelDefinitionV2 {
  const nodes = Object.fromEntries(
    Object.entries(def.nodes).map(([id, node]) => {
      if (node.name === undefined) return [id, node];
      const copy = { ...node };
      delete copy.name;
      return [id, copy];
    }),
  );
  return { ...def, nodes };
}

/** Public funnel definitions (SPEC §7): anonymous visitors load them before any session exists. */
export const funnelPublicRoutes: FastifyPluginAsyncZod<{ db: DbClient }> = async (app, { db }) => {
  app.get(
    "/funnels/:slug",
    {
      schema: {
        params: z.object({ slug: FunnelSlugSchema }),
        querystring: FunnelVersionQuerySchema,
        response: { 200: FunnelResponseSchema },
      },
    },
    async (request, reply) => {
      const { slug } = request.params;
      const wanted = request.query.version;
      // Drafts look exactly like unknown slugs (and so do unknown versions). no-store: a funnel
      // published a minute later must not stay hidden behind a cached 404.
      const notFound = () =>
        new AppError(404, ErrorCode.NOT_FOUND, "Funnel not found", {
          "cache-control": "no-store",
        });

      const funnel = await db.funnel.findUnique({
        where: { slug },
        select: { id: true, slug: true, status: true, version: true, definition: true },
      });
      if (!funnel || funnel.status !== "live") throw notFound();

      // The live copy is `Funnel.definition`; older versions come from their immutable row.
      let stored: unknown = funnel.definition;
      if (wanted !== undefined && wanted !== funnel.version) {
        const row = await db.funnelVersion.findUnique({
          where: { funnelId_version: { funnelId: funnel.id, version: wanted } },
          select: { definition: true },
        });
        if (!row) throw notFound();
        stored = row.definition;
      }

      // The column is untyped JSON; never hand visitors (or the cache) something the web app
      // can't render. Log the slug only — the definition can be large.
      const definition = servableDefinition(stored);
      if (!definition) {
        request.log.error({ slug, version: wanted }, "stored funnel definition is invalid");
        throw new Error(`Funnel "${slug}" has an invalid definition`);
      }

      reply.header(
        "cache-control",
        wanted === undefined ? LIVE_CACHE_CONTROL : VERSION_CACHE_CONTROL,
      );
      const assets = await assetSizes(db, definition);
      return {
        funnel: {
          slug: funnel.slug,
          version: wanted ?? funnel.version,
          definition: withoutScreenNames(definition),
          ...(assets && { assets }),
        },
      };
    },
  );
};
