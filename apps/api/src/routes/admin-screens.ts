import type { DbClient } from "@speakup/db";
import {
  AdminScreensResponseSchema,
  ErrorCode,
  ScreenStarParamsSchema,
  blockScreenTitle,
  isBlockScreen,
  isScreenNode,
  type AdminScreen,
  type AdminScreensResponse,
} from "@speakup/shared";
import type { FastifyPluginAsyncZod } from "fastify-type-provider-zod";
import { AppError } from "../plugins/error-handler.js";
import { readGraph } from "./admin-funnels.js";

/** Prisma's "table does not exist": the API is deployed but the stars migration hasn't run. */
const isMissingTable = (err: unknown) =>
  typeof err === "object" && err !== null && "code" in err && err.code === "P2021";

/** A funnel's current graph, as the editor opens it: the draft, else what visitors see. */
function currentGraph(row: { definition: unknown; draftDefinition: unknown }) {
  return row.draftDefinition === null ? readGraph(row.definition) : readGraph(row.draftDefinition);
}

/** What the library calls a screen: its name, else a block screen's first heading, else nothing. */
function screenLabel(node: AdminScreen["node"]): string | undefined {
  if (node.name) return node.name;
  return isBlockScreen(node) ? blockScreenTitle(node.content) : undefined;
}

/**
 * Screen library (issue #70, brief §3.6a): every screen of every funnel's current graph, with the
 * team's stars. Screens aren't stored twice: a screen is a node of its funnel, and adding it to a
 * funnel (in the editor) copies it. Searching and filtering happen in the browser; a team library
 * is a few hundred screens.
 *
 * Must be registered inside a `requireAdmin` scope.
 */
export const adminScreenRoutes: FastifyPluginAsyncZod<{ db: DbClient }> = async (app, { db }) => {
  // Admin data changes with every click; never let a browser or proxy reuse it.
  app.addHook("onSend", async (_request, reply) => {
    reply.header("cache-control", "no-store");
  });

  app.get(
    "/admin/screens",
    { schema: { response: { 200: AdminScreensResponseSchema } } },
    async (request): Promise<AdminScreensResponse> => {
      const [funnels, stars] = await Promise.all([
        db.funnel.findMany({
          select: { id: true, slug: true, name: true, definition: true, draftDefinition: true },
          orderBy: { createdAt: "asc" },
        }),
        db.screenStar.findMany({ select: { funnelId: true, nodeId: true } }).catch((err) => {
          if (!isMissingTable(err)) throw err;
          // The library must keep working while the migration hasn't run.
          request.log.warn("screen library: stars table missing, nothing starred");
          return [];
        }),
      ]);
      const starred = new Set(stars.map((s) => `${s.funnelId}/${s.nodeId}`));

      const screens: AdminScreen[] = [];
      for (const funnel of funnels) {
        const graph = currentGraph(funnel);
        if (!graph) {
          // The editor says so when it's opened; one broken funnel mustn't empty the library.
          request.log.warn({ slug: funnel.slug }, "screen library: skipping an invalid funnel");
          continue;
        }
        for (const [nodeId, node] of Object.entries(graph.nodes)) {
          if (!isScreenNode(node)) continue;
          const label = screenLabel(node);
          screens.push({
            funnel: { slug: funnel.slug, name: funnel.name },
            nodeId,
            node,
            starred: starred.has(`${funnel.id}/${nodeId}`),
            ...(label === undefined ? {} : { label }),
            // A block screen is drawn in its funnel's colours, wherever the library shows it.
            ...(graph.theme === undefined ? {} : { theme: graph.theme }),
          });
        }
      }
      // Starred first; otherwise funnels in creation order and screens as they're stored.
      return {
        screens: screens.filter((s) => s.starred).concat(screens.filter((s) => !s.starred)),
      };
    },
  );

  /** The funnel's id, after checking `nodeId` is a screen of its current graph. */
  async function screenFunnelId(slug: string, nodeId: string) {
    const funnel = await db.funnel.findUnique({
      where: { slug },
      select: { id: true, definition: true, draftDefinition: true },
    });
    const nodes = funnel ? currentGraph(funnel)?.nodes : undefined;
    const node = nodes && Object.hasOwn(nodes, nodeId) ? nodes[nodeId] : undefined;
    if (!funnel || !node || !isScreenNode(node)) {
      throw new AppError(404, ErrorCode.NOT_FOUND, "Screen not found");
    }
    return funnel.id;
  }

  /** Runs a star write; before the migration has run, answers 503 instead of a 500. */
  async function starWrite(write: () => Promise<unknown>) {
    try {
      await write();
    } catch (err) {
      if (!isMissingTable(err)) throw err;
      throw new AppError(503, ErrorCode.NOT_CONFIGURED, "Stars aren't set up on this server yet");
    }
  }

  app.put(
    "/admin/screens/:slug/:nodeId/star",
    { schema: { params: ScreenStarParamsSchema } },
    async (request, reply) => {
      const { slug, nodeId } = request.params;
      const funnelId = await screenFunnelId(slug, nodeId);
      await starWrite(() =>
        db.screenStar.upsert({
          where: { funnelId_nodeId: { funnelId, nodeId } },
          create: { funnelId, nodeId },
          update: {},
        }),
      );
      return reply.code(204).send();
    },
  );

  // Unstarring a screen that's gone (deleted meanwhile) is fine: only its funnel has to exist.
  app.delete(
    "/admin/screens/:slug/:nodeId/star",
    { schema: { params: ScreenStarParamsSchema } },
    async (request, reply) => {
      const { slug, nodeId } = request.params;
      const funnel = await db.funnel.findUnique({ where: { slug }, select: { id: true } });
      if (!funnel) throw new AppError(404, ErrorCode.NOT_FOUND, "Funnel not found");
      await starWrite(() => db.screenStar.deleteMany({ where: { funnelId: funnel.id, nodeId } }));
      return reply.code(204).send();
    },
  );
};
