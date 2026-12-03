import { Prisma, type DbClient } from "@speakup/db";
import {
  AdminFunnelDetailResponseSchema,
  AdminFunnelResponseSchema,
  AdminFunnelsResponseSchema,
  AdminFunnelVersionsResponseSchema,
  blockContrastIssues,
  CreateFunnelBodySchema,
  DEFAULT_FUNNEL_SLUG,
  DuplicateFunnelBodySchema,
  EditableFunnelDefinitionSchema,
  ErrorCode,
  FunnelSlugSchema,
  FunnelWriteGuardSchema,
  funnelAssetRefs,
  missingScreens,
  offeredPlanIds,
  PublishableFunnelDefinitionSchema,
  graphRuleIssues,
  isScreenNode,
  isSplitNode,
  RollbackFunnelBodySchema,
  SaveFunnelDraftBodySchema,
  StoredFunnelDefinitionSchema,
  StoredFunnelDraftSchema,
  toV2,
  withDefaultVariants,
  UpdateFunnelStatusBodySchema,
  type AdminFunnel,
  type FunnelDefinitionV2,
  type FunnelDraftDefinition,
  type StoredFunnelDefinition,
} from "@speakup/shared";
import type { FastifyPluginAsyncZod } from "fastify-type-provider-zod";
import { z } from "zod";
import { AppError } from "../plugins/error-handler.js";
import { servableDefinition } from "../services/funnel-versions.js";
import { isMissingColumn, isMissingTable, plansByIds } from "../services/plans.js";

const STATS_DAYS = 30;
const DAY_MS = 24 * 60 * 60 * 1000;

const FUNNEL_SELECT = {
  id: true,
  slug: true,
  name: true,
  status: true,
  version: true,
  updatedAt: true,
  draftDefinition: true,
} as const;

type FunnelRow = {
  id: string;
  slug: string;
  name: string;
  status: "draft" | "live";
  version: number;
  updatedAt: Date;
  draftDefinition: unknown;
};

const notFound = () => new AppError(404, ErrorCode.NOT_FOUND, "Funnel not found");
const isUniqueViolation = (err: unknown) =>
  typeof err === "object" && err !== null && "code" in err && err.code === "P2002";

const slugParams = z.object({ slug: FunnelSlugSchema });

/**
 * A parsed definition as a JSON column value. It is JSON (the schemas only accept JSON), but a
 * block screen's custom block types its props as `unknown`, which Prisma's JSON type can't take.
 */
const asJson = (definition: StoredFunnelDefinition | FunnelDefinitionV2) =>
  definition as Prisma.InputJsonValue;

/**
 * Whether visitors can miss sign-up: "none" when the funnel has no sign-up screen, "some" when
 * some path from the start never reaches one, null when every path does.
 */
function signUpGap(definition: FunnelDraftDefinition | FunnelDefinitionV2): "none" | "some" | null {
  const missing = missingScreens(definition).find((screen) => screen.type === "auth_gate");
  if (!missing) return null;
  return missing.paths.length === 0 ? "none" : "some";
}

/** What a funnel with no screens stores: an empty graph (a new funnel, a never-published copy). */
const EMPTY_GRAPH: FunnelDefinitionV2 = { version: 2, start: "", nodes: {}, edges: [] };

/**
 * A stored definition or draft (raw JSON: a v1 list or a v2 graph, possibly empty) as a v2 graph,
 * or null when it no longer passes today's rules. Rows written before graphs hold v1 lists.
 */
export function readGraph(stored: unknown): FunnelDefinitionV2 | null {
  const draft = StoredFunnelDraftSchema.safeParse(stored);
  if (draft.success) return toV2(draft.data);
  // A published graph whose nodes still have the phase-2 shape is upgraded on read.
  const published = StoredFunnelDefinitionSchema.safeParse(stored);
  return published.success ? toV2(published.data) : null;
}

/** How many screens a graph has: nodes without UI (unions, routers, splits) aren't screens. */
const screenCount = (graph: FunnelDefinitionV2) =>
  Object.values(graph.nodes).filter(isScreenNode).length;

type FunnelUpdate = Parameters<DbClient["funnel"]["updateMany"]>[0]["data"];
type DbOrTx = Pick<DbClient, "funnel">;

/** One optimistic-locked write: refused when the funnel changed since the admin loaded it. */
async function updateIfUnchanged(
  db: DbOrTx,
  slug: string,
  expectedUpdatedAt: string,
  data: FunnelUpdate,
) {
  const { count } = await db.funnel.updateMany({
    where: { slug, updatedAt: new Date(expectedUpdatedAt) },
    data,
  });
  if (count === 0) {
    throw new AppError(
      409,
      ErrorCode.WRONG_STATE,
      "This funnel was changed somewhere else. Reload to see the latest version.",
    );
  }
}

/**
 * Funnel admin (funnel builder parts 3–4): list funnels, take them live/offline, duplicate one as
 * a new draft, and edit a funnel's screens as a draft that visitors see only once it's published.
 * Must be registered inside a `requireAdmin` scope.
 */
export const adminFunnelRoutes: FastifyPluginAsyncZod<{ db: DbClient }> = async (app, { db }) => {
  // Admin data changes with every click; never let a browser or proxy reuse it.
  app.addHook("onSend", async (_request, reply) => {
    reply.header("cache-control", "no-store");
  });

  /** Sessions started in the last 30 days per funnel, and how many of them signed up. */
  async function sessionStats(funnelIds: string[]) {
    const where = {
      funnelId: { in: funnelIds },
      createdAt: { gte: new Date(Date.now() - STATS_DAYS * DAY_MS) },
    };
    const [started, signedUp] = await Promise.all([
      db.funnelSession.groupBy({ by: ["funnelId"], where, _count: { _all: true } }),
      db.funnelSession.groupBy({
        by: ["funnelId"],
        where: { ...where, claimedAt: { not: null } },
        _count: { _all: true },
      }),
    ]);
    const count = (rows: typeof started, id: string) =>
      rows.find((row) => row.funnelId === id)?._count._all ?? 0;
    return (id: string) => ({ started: count(started, id), signedUp: count(signedUp, id) });
  }

  async function toAdminFunnels(rows: FunnelRow[]): Promise<AdminFunnel[]> {
    const stats = await sessionStats(rows.map((row) => row.id));
    return rows.map((row) => ({
      slug: row.slug,
      name: row.name,
      status: row.status,
      version: row.version,
      updatedAt: row.updatedAt.toISOString(),
      hasDraft: row.draftDefinition !== null,
      sessions30d: stats(row.id),
    }));
  }

  async function toAdminFunnel(row: FunnelRow): Promise<AdminFunnel> {
    const [funnel] = await toAdminFunnels([row]);
    if (!funnel) throw new Error("unreachable: one row in, one funnel out");
    return funnel;
  }

  /**
   * What visitors see, checked and as a graph: the editor can't work on a funnel whose live copy
   * is broken. It has no screens until the funnel is first published.
   */
  function publishedDefinition(row: { definition: unknown }): FunnelDefinitionV2 {
    const definition = readGraph(row.definition);
    if (!definition) {
      throw new AppError(409, ErrorCode.WRONG_STATE, "This funnel's definition is invalid");
    }
    return definition;
  }

  /** The editor's view of a funnel: what visitors see and the unpublished draft, as graphs. */
  async function toDetail(row: FunnelRow & { definition: unknown }) {
    // A stored draft that today's schema rejects isn't sent (the response schema would make it a
    // 500); the editor is told, so it can still be discarded or replaced.
    const draft = row.draftDefinition === null ? null : readGraph(row.draftDefinition);
    return {
      funnel: await toAdminFunnel(row),
      definition: publishedDefinition(row),
      draft,
      draftInvalid: row.draftDefinition !== null && draft === null,
    };
  }

  /**
   * Writes only if the funnel is still as the admin loaded it (`updatedAt`, which every write
   * changes), then answers with the new editor view. Refuses instead of overwriting a draft saved
   * meanwhile or publishing changes this admin hasn't seen.
   */
  async function writeIfUnchanged(slug: string, expectedUpdatedAt: string, data: FunnelUpdate) {
    await updateIfUnchanged(db, slug, expectedUpdatedAt, data);
    return withStarsKept(slug, await toDetail(await findFunnel(slug)));
  }

  /**
   * Makes `definition` what visitors see as a new version: bumps `Funnel.version` and inserts the
   * immutable FunnelVersion row in one transaction, so the row at `Funnel.version` always exists
   * and equals `Funnel.definition`. Same optimistic lock as every editor write.
   */
  async function publishVersion(
    slug: string,
    expectedUpdatedAt: string,
    definition: Prisma.InputJsonValue,
    data: FunnelUpdate = {},
  ) {
    await db.$transaction(async (tx) => {
      await updateIfUnchanged(tx, slug, expectedUpdatedAt, {
        ...data,
        definition,
        version: { increment: 1 },
      });
      const row = await tx.funnel.findUnique({
        where: { slug },
        select: { id: true, version: true },
      });
      if (!row) throw notFound();
      await tx.funnelVersion.create({
        data: { funnelId: row.id, version: row.version, definition },
      });
    });
    return withStarsKept(slug, await toDetail(await findFunnel(slug)));
  }

  /**
   * After every editor write, unstars the screens the funnel's current graph (the draft, else what
   * visitors see: what the library lists) no longer has (screen library, #70, #89): a save that
   * removed them, a discard, a rollback. So a screen added later with the same id doesn't inherit
   * the star. Best effort: the write is done, and a leftover star only lists nothing.
   */
  async function withStarsKept<
    D extends { draft: FunnelDefinitionV2 | null; definition: FunnelDefinitionV2 },
  >(slug: string, detail: D): Promise<D> {
    const nodeIds = Object.keys((detail.draft ?? detail.definition).nodes);
    try {
      const funnel = await db.funnel.findUnique({ where: { slug }, select: { id: true } });
      if (funnel) {
        await db.screenStar.deleteMany({
          where: { funnelId: funnel.id, nodeId: { notIn: nodeIds } },
        });
      }
    } catch (err) {
      app.log.warn({ err, slug }, "screen library: couldn't drop stars of removed screens");
    }
    return detail;
  }

  async function findFunnel(slug: string) {
    const funnel = await db.funnel.findUnique({
      where: { slug },
      select: { ...FUNNEL_SELECT, definition: true },
    });
    if (!funnel) throw notFound();
    return funnel;
  }

  app.get(
    "/admin/funnels",
    { schema: { response: { 200: AdminFunnelsResponseSchema } } },
    async () => {
      const rows = await db.funnel.findMany({
        select: FUNNEL_SELECT,
        orderBy: { createdAt: "asc" },
      });
      return { funnels: await toAdminFunnels(rows) };
    },
  );

  app.patch(
    "/admin/funnels/:slug/status",
    {
      schema: {
        params: slugParams,
        body: UpdateFunnelStatusBodySchema,
        response: { 200: AdminFunnelResponseSchema },
      },
    },
    async (request) => {
      const { slug } = request.params;
      const { status } = request.body;
      const funnel = await findFunnel(slug);

      // `main` backs the default funnel links and /f/main; taking it offline would break them.
      if (status === "draft" && slug === DEFAULT_FUNNEL_SLUG) {
        throw new AppError(409, ErrorCode.WRONG_STATE, `"${slug}" can't be taken offline`);
      }
      if (status === "live") {
        assertCanGoLive(funnel.definition);
        await ensureVersionRow(funnel);
      }

      const updated = await db.funnel.update({
        where: { slug },
        data: { status },
        select: FUNNEL_SELECT,
      });
      request.log.info({ slug, status }, "funnel status changed");
      return { funnel: await toAdminFunnel(updated) };
    },
  );

  /**
   * Only published screens that the API can serve (a live funnel it can't serve would answer every
   * visitor with a 500) and that include sign-up (without it nobody gets an account) go live.
   */
  function assertCanGoLive(definition: unknown) {
    const served = servableDefinition(definition);
    if (!served) {
      const read = readGraph(definition);
      throw new AppError(
        409,
        ErrorCode.WRONG_STATE,
        read && screenCount(read) === 0
          ? "Publish this funnel's screens before taking it live."
          : "This funnel's definition is invalid",
      );
    }
    const gap = signUpGap(served);
    if (gap) {
      throw new AppError(
        409,
        ErrorCode.WRONG_STATE,
        gap === "none"
          ? "This funnel has no sign-up screen."
          : "Some paths of this funnel don't reach a sign-up screen.",
      );
    }
  }

  /**
   * Visitors can only buy what's on sale: a paywall offering a plan that doesn't exist or was
   * archived (issue #71) isn't published, nor rolled back to.
   */
  async function assertPlansOnSale(graph: FunnelDefinitionV2, what: string) {
    const { ids } = offeredPlanIds(graph);
    if (ids.length === 0) return;
    const onSale = new Set((await plansByIds(db, ids)).map((plan) => plan.id));
    if (ids.some((id) => !onSale.has(id))) {
      throw new AppError(
        409,
        ErrorCode.WRONG_STATE,
        `${what} offers a plan that isn't on sale any more. Pick its plans again.`,
      );
    }
  }

  /**
   * Every uploaded image and video the screens use must be there for visitors (issue #72): an
   * asset that doesn't exist, is still uploading, or is of the wrong kind for its slot would leave
   * a hole on the screen. Before the media table exists, no asset does.
   */
  async function assertAssetsReady(graph: FunnelDefinitionV2, what: string) {
    const refs = funnelAssetRefs(graph);
    if (refs.length === 0) return;
    let rows: { id: string; kind: "image" | "video" }[];
    try {
      rows = await db.funnelAsset.findMany({
        where: { id: { in: refs.map((ref) => ref.id) }, status: "ready" },
        select: { id: true, kind: true },
      });
    } catch (err) {
      if (!isMissingTable(err)) throw err;
      rows = [];
    }
    const kinds = new Map(rows.map((row) => [row.id, row.kind]));
    if (refs.some((ref) => !kinds.has(ref.id))) {
      throw new AppError(
        409,
        ErrorCode.WRONG_STATE,
        `${what} uses an uploaded image or video that isn't available. Pick it again.`,
      );
    }
    if (refs.some((ref) => kinds.get(ref.id) !== ref.kind)) {
      throw new AppError(
        409,
        ErrorCode.WRONG_STATE,
        `${what} shows an uploaded file of the wrong kind (a video as an image, or the other way round).`,
      );
    }
  }

  /**
   * A funnel with an A/B split needs `FunnelSession.splits` to store each visitor's draw: until
   * the migration that adds it has run, a session of that funnel couldn't even be created. So the
   * split can't go live yet (503, like other features before their migration).
   */
  async function assertSplitsStorable(graph: FunnelDefinitionV2) {
    if (!Object.values(graph.nodes).some(isSplitNode)) return;
    try {
      await db.funnelSession.findFirst({ select: { splits: true } });
    } catch (err) {
      if (!isMissingColumn(err)) throw err;
      throw new AppError(
        503,
        ErrorCode.NOT_CONFIGURED,
        "A/B splits aren't set up on this server yet. Publish without the split for now.",
      );
    }
  }

  /**
   * A live funnel's sessions pin `Funnel.version`, so its FunnelVersion row must exist. Publish and
   * createDraft write it; this heals a funnel stored without one (e.g. copied before they did).
   */
  async function ensureVersionRow(funnel: { id: string; version: number; definition: unknown }) {
    const key = { funnelId: funnel.id, version: funnel.version };
    const row = await db.funnelVersion.findUnique({
      where: { funnelId_version: key },
      select: { version: true },
    });
    if (row) return;
    // assertCanGoLive has just parsed it, so it is a stored definition. Kept in its stored format,
    // so the row equals `Funnel.definition`.
    const definition = StoredFunnelDefinitionSchema.parse(funnel.definition);
    try {
      await db.funnelVersion.create({ data: { ...key, definition: asJson(definition) } });
    } catch (err) {
      if (!isUniqueViolation(err)) throw err; // another request wrote it meanwhile: same content
    }
  }

  /**
   * The stored draft with a default variation added where a stack has none (`withDefaultVariants`,
   * as the editor opens it), as a graph; anything that isn't a draft is left for the checks.
   */
  function withDefaultsAdded(draft: unknown): unknown {
    const editable = EditableFunnelDefinitionSchema.safeParse(draft);
    return editable.success ? withDefaultVariants(toV2(editable.data)) : draft;
  }

  /**
   * Refuses (422) a funnel whose block screens have text that doesn't reach 4.5:1 on what it sits
   * on (blockContrastIssues), with every issue's path so the editor can point at each. Only at
   * publish: a draft may be unreadable while the admin works on it.
   */
  function assertReadable(graph: FunnelDefinitionV2) {
    const issues = blockContrastIssues(graph);
    const [first] = issues;
    if (!first) return;
    const more = issues.length > 1 ? ` (and ${issues.length - 1} more)` : "";
    throw new AppError(
      422,
      ErrorCode.LOW_CONTRAST,
      `Some text is hard to read. Fix the colours before publishing: screen "${String(first.path[1])}": ${first.message}${more}`,
      {},
      issues,
    );
  }

  /** Why the stored draft can't be published, for a draft PublishableFunnelDefinitionSchema refused. */
  function publishRefusal(draft: unknown) {
    const editable = EditableFunnelDefinitionSchema.safeParse(draft);
    if (!editable.success) return "The saved changes are invalid";
    const graph = toV2(editable.data);
    if (screenCount(graph) === 0) return "Add at least one screen before publishing.";
    // A draft may be half-built (screens not connected yet, a loop…); what goes live may not.
    const [rule] = graphRuleIssues(graph);
    if (rule) return `Fix the problems marked in the editor before publishing: ${rule.message}`;
    const gap = signUpGap(editable.data);
    if (gap === "none") return "Add a sign-up screen before publishing.";
    if (gap === "some") {
      return "Some paths don't reach a sign-up screen. Add one to every path before publishing.";
    }
    return "The saved changes are invalid";
  }

  /**
   * A new draft at version 1. Drafts can't be opened by visitors, so it's safe to create before
   * anyone has reviewed it. 409 when the slug is taken, including by a create racing this one.
   * A copy with screens is published content at version 1, so its FunnelVersion row is written
   * in the same transaction: once it goes live, sessions pin version 1 and need that row.
   */
  async function createDraft(slug: string, name: string, definition: FunnelDefinitionV2) {
    const slugTaken = () => new AppError(409, ErrorCode.WRONG_STATE, `"${slug}" is already used`);
    if (await db.funnel.findUnique({ where: { slug }, select: { id: true } })) throw slugTaken();
    try {
      const created = await db.$transaction(async (tx) => {
        const row = await tx.funnel.create({
          data: { slug, name, status: "draft", version: 1, definition: asJson(definition) },
          select: FUNNEL_SELECT,
        });
        if (screenCount(definition) > 0) {
          await tx.funnelVersion.create({
            data: { funnelId: row.id, version: 1, definition: asJson(definition) },
          });
        }
        return row;
      });
      return { funnel: await toAdminFunnel(created) };
    } catch (err) {
      if (isUniqueViolation(err)) throw slugTaken();
      throw err;
    }
  }

  app.post(
    "/admin/funnels",
    { schema: { body: CreateFunnelBodySchema, response: { 201: AdminFunnelResponseSchema } } },
    async (request, reply) => {
      const { slug, name } = request.body;
      const created = await createDraft(slug, name, EMPTY_GRAPH);
      request.log.info({ slug }, "funnel created");
      return reply.code(201).send(created);
    },
  );

  app.post(
    "/admin/funnels/:slug/duplicate",
    {
      schema: {
        params: slugParams,
        body: DuplicateFunnelBodySchema,
        response: { 201: AdminFunnelResponseSchema },
      },
    },
    async (request, reply) => {
      const source = await findFunnel(request.params.slug);
      // The published screens, as visitors see them (as a graph): a never-published funnel
      // copies as empty.
      const definition = publishedDefinition(source);

      const { slug, name } = request.body;
      const created = await createDraft(slug, name, definition);
      request.log.info({ slug, from: source.slug }, "funnel duplicated");
      return reply.code(201).send(created);
    },
  );

  app.get(
    "/admin/funnels/:slug",
    { schema: { params: slugParams, response: { 200: AdminFunnelDetailResponseSchema } } },
    async (request) => toDetail(await findFunnel(request.params.slug)),
  );

  app.put(
    "/admin/funnels/:slug/draft",
    {
      schema: {
        params: slugParams,
        body: SaveFunnelDraftBodySchema,
        response: { 200: AdminFunnelDetailResponseSchema },
      },
    },
    async (request) => {
      const { slug } = request.params;
      const { definition, expectedUpdatedAt } = request.body;
      publishedDefinition(await findFunnel(slug));
      // Stored as a graph whatever the editor sent, so everything written from now on is v2.
      const draft = toV2(definition);
      const detail = await writeIfUnchanged(slug, expectedUpdatedAt, {
        draftDefinition: asJson(draft),
      });
      request.log.info({ slug }, "funnel draft saved");
      return detail;
    },
  );

  app.delete(
    "/admin/funnels/:slug/draft",
    {
      schema: {
        params: slugParams,
        querystring: FunnelWriteGuardSchema,
        response: { 200: AdminFunnelDetailResponseSchema },
      },
    },
    async (request) => {
      const { slug } = request.params;
      publishedDefinition(await findFunnel(slug));
      const detail = await writeIfUnchanged(slug, request.query.expectedUpdatedAt, {
        draftDefinition: Prisma.DbNull,
      });
      request.log.info({ slug }, "funnel draft discarded");
      return detail;
    },
  );

  app.post(
    "/admin/funnels/:slug/publish",
    {
      schema: {
        params: slugParams,
        body: FunnelWriteGuardSchema,
        response: { 200: AdminFunnelDetailResponseSchema },
      },
    },
    async (request) => {
      const { slug } = request.params;
      const funnel = await findFunnel(slug);
      if (funnel.draftDefinition === null) {
        throw new AppError(409, ErrorCode.WRONG_STATE, "There are no changes to publish");
      }
      // Re-checked here, before any write: what goes live must pass today's rules, not the ones
      // it was saved under, and needs screens and a sign-up (a draft may be saved without them).
      // Variations saved by the phase-3 editor (rules, no default) get the default the editor
      // shows them with; it changes nothing, so visitors see the same screens.
      const stored = withDefaultsAdded(funnel.draftDefinition);
      const draft = PublishableFunnelDefinitionSchema.safeParse(stored);
      if (!draft.success) {
        throw new AppError(409, ErrorCode.WRONG_STATE, publishRefusal(stored));
      }
      assertReadable(toV2(draft.data));
      await assertPlansOnSale(toV2(draft.data), "Its paywall");
      await assertAssetsReady(toV2(draft.data), "A screen");
      await assertSplitsStorable(toV2(draft.data));
      // Publishes exactly the draft this admin saw (a v1 draft saved before graphs goes live as
      // the graph it plays as); two publishes at once bump the version once.
      const graph = asJson(toV2(draft.data));
      const detail = await publishVersion(slug, request.body.expectedUpdatedAt, graph, {
        draftDefinition: Prisma.DbNull,
      });
      request.log.info({ slug, version: detail.funnel.version }, "funnel published");
      return detail;
    },
  );

  /** Version history: every published version, newest first (the UI comes with the graph editor). */
  app.get(
    "/admin/funnels/:slug/versions",
    { schema: { params: slugParams, response: { 200: AdminFunnelVersionsResponseSchema } } },
    async (request) => {
      const funnel = await findFunnel(request.params.slug);
      const rows = await db.funnelVersion.findMany({
        where: { funnelId: funnel.id },
        orderBy: { version: "desc" },
        select: { version: true, definition: true, createdAt: true },
      });
      return {
        versions: rows.map((row) => ({
          version: row.version,
          createdAt: row.createdAt.toISOString(),
          screens: screenCount(servableDefinition(row.definition) ?? EMPTY_GRAPH),
          current: row.version === funnel.version,
        })),
      };
    },
  );

  /**
   * Rollback: publishes an old version's definition again, as a new version, so history is never
   * rewritten and sessions on any version keep playing it. Held to the rules of a publish: it must
   * still be servable today and have a sign-up screen.
   */
  app.post(
    "/admin/funnels/:slug/rollback",
    {
      schema: {
        params: slugParams,
        body: RollbackFunnelBodySchema,
        response: { 200: AdminFunnelDetailResponseSchema },
      },
    },
    async (request) => {
      const { slug } = request.params;
      const { version, expectedUpdatedAt } = request.body;
      const funnel = await findFunnel(slug);
      const row = await db.funnelVersion.findUnique({
        where: { funnelId_version: { funnelId: funnel.id, version } },
        select: { definition: true },
      });
      if (!row) throw new AppError(404, ErrorCode.NOT_FOUND, `Version ${version} not found`);

      const graph = servableDefinition(row.definition);
      if (!graph) {
        throw new AppError(409, ErrorCode.WRONG_STATE, `Version ${version} is no longer valid.`);
      }
      const gap = signUpGap(graph);
      if (gap) {
        throw new AppError(
          409,
          ErrorCode.WRONG_STATE,
          gap === "none"
            ? `Version ${version} has no sign-up screen.`
            : `Version ${version} has paths that don't reach a sign-up screen.`,
        );
      }

      await assertPlansOnSale(graph, `Version ${version}'s paywall`);
      await assertAssetsReady(graph, `Version ${version}`);
      await assertSplitsStorable(graph);

      // Published as a graph, even when the old version was stored as a v1 list.
      const detail = await publishVersion(slug, expectedUpdatedAt, asJson(graph));
      request.log.info(
        { slug, from: version, version: detail.funnel.version },
        "funnel rolled back",
      );
      return detail;
    },
  );
};
