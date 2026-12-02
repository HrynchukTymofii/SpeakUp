import {
  withDefaultVariants,
  DEFAULT_FUNNEL_DEFINITION,
  toV2,
  type FunnelDefinition,
  type FunnelDefinitionV2,
  DEFAULT_FUNNEL_THEME,
} from "@speakup/shared";
import { describe, expect, it } from "vitest";
import { adminHeaders, adminLoginEnv, buildTestServer, FakeDb } from "../testing/fakes.js";

// Admin app sessions; Clerk admins (ADMIN_CLERK_USER_IDS) are covered in admin-session.test.ts.
const ADMIN = adminHeaders("admin@example.com");
const NOT_ADMIN = { authorization: "Bearer valid:user_someone" };
const env = { ...adminLoginEnv(), ADMIN_CLERK_USER_IDS: ["user_admin"] };

const DAY = 24 * 60 * 60 * 1000;

/** `main`'s updatedAt in setup(): what an admin who just opened the editor sends back. */
const LOADED = "2026-11-01T10:00:00.000Z";

const EMPTY = { version: 1 as const, steps: [] };
/** What the API stores and sends for a funnel with no screens: an empty graph. */
const EMPTY_GRAPH = { version: 2, start: "", nodes: {}, edges: [] };

/** The default funnel's first three screens: a valid, shorter funnel to save as a draft. */
const SHORT: FunnelDefinition = { version: 1, steps: DEFAULT_FUNNEL_DEFINITION.steps.slice(0, 3) };

/** The default funnel up to and including sign-up: publishable, with no paywall. */
const UP_TO_SIGN_UP: FunnelDefinition = {
  version: 1,
  steps: DEFAULT_FUNNEL_DEFINITION.steps.slice(
    0,
    DEFAULT_FUNNEL_DEFINITION.steps.findIndex((s) => s.type === "auth_gate") + 1,
  ),
};

/**
 * A branching graph: `pain` routes by answer. "investors" goes through the recording and sign-up
 * to the paywall; "interviews" goes to `skip`: straight to the end screen `done`, or with
 * "exercise" along the first path, so every path has sign-up.
 */
function forked(interviews: "done" | "exercise"): FunnelDefinitionV2 {
  const done = {
    template: "statement",
    content: { heading: "Thanks", body: "That's all." },
  } as const;
  return {
    version: 2,
    start: "pain",
    nodes: {
      pain: {
        template: "single_choice",
        content: {
          heading: "Pick one",
          question: { key: "pain" },
          routeByAnswer: true,
          options: [
            { id: "investors", value: "investors", label: "Investors" },
            { id: "interviews", value: "interviews", label: "Interviews" },
          ],
        },
      },
      exercise: { template: "recording", content: {} },
      auth: { template: "auth_gate", content: {} },
      paywall: { template: "paywall", content: {} },
      ...(interviews === "done" ? { done } : {}),
    },
    edges: [
      { from: "pain", exit: "investors", to: "exercise" },
      { from: "pain", exit: "interviews", to: interviews },
      { from: "exercise", exit: "next", to: "auth" },
      { from: "auth", exit: "next", to: "paywall" },
    ],
  };
}

function setup() {
  const db = new FakeDb();
  db.funnels.push(
    {
      id: "fn_main",
      slug: "main",
      name: "Main funnel",
      status: "live",
      version: 3,
      definition: DEFAULT_FUNNEL_DEFINITION,
      updatedAt: new Date("2026-11-01T10:00:00Z"),
    },
    {
      id: "fn_spring",
      slug: "spring-sale",
      name: "Spring sale",
      status: "draft",
      version: 1,
      definition: DEFAULT_FUNNEL_DEFINITION,
      updatedAt: new Date("2026-11-20T10:00:00Z"),
    },
  );
  return db;
}

function addSession(db: FakeDb, funnelId: string | null, ageDays: number, claimed: boolean) {
  db.funnelSessions.push({
    id: `fs_${db.funnelSessions.length}`,
    tokenHash: `t${db.funnelSessions.length}`,
    answers: {},
    currentStep: null,
    userId: null,
    ipHash: null,
    createdAt: new Date(Date.now() - ageDays * DAY),
    claimedAt: claimed ? new Date() : null,
    splits: {},
    splitsWritten: false,
    funnelId,
    funnelVersion: null,
    utmSource: null,
    utmMedium: null,
    utmCampaign: null,
    utmContent: null,
    utmTerm: null,
    referrerHost: null,
  });
}

describe("admin access", () => {
  const routes = [
    { method: "GET", url: "/v1/admin/funnels" },
    { method: "PATCH", url: "/v1/admin/funnels/spring-sale/status", payload: { status: "live" } },
    {
      method: "POST",
      url: "/v1/admin/funnels/main/duplicate",
      payload: { slug: "copy", name: "Copy" },
    },
    { method: "GET", url: "/v1/admin/funnels/main" },
    {
      method: "PUT",
      url: "/v1/admin/funnels/main/draft",
      payload: { definition: SHORT, expectedUpdatedAt: LOADED },
    },
    { method: "DELETE", url: `/v1/admin/funnels/main/draft?expectedUpdatedAt=${LOADED}` },
    {
      method: "POST",
      url: "/v1/admin/funnels/main/publish",
      payload: { expectedUpdatedAt: LOADED },
    },
  ] as const;

  it("401 without a session", async () => {
    const app = await buildTestServer({ db: setup(), env });
    for (const route of routes) {
      const res = await app.inject(route);
      expect(res.statusCode).toBe(401);
    }
  });

  it("403 for a signed-in user who isn't on ADMIN_CLERK_USER_IDS, and nothing changes", async () => {
    const db = setup();
    const app = await buildTestServer({ db, env });
    for (const route of routes) {
      const res = await app.inject({ ...route, headers: NOT_ADMIN });
      expect(res.statusCode).toBe(403);
      expect(res.json().error.code).toBe("FORBIDDEN");
    }
    expect(db.funnels.map((f) => [f.slug, f.status])).toEqual([
      ["main", "live"],
      ["spring-sale", "draft"],
    ]);
  });

  it("nobody gets in when no admins are configured", async () => {
    const app = await buildTestServer({ db: setup() });
    const list = (headers: Record<string, string>) =>
      app.inject({ method: "GET", url: "/v1/admin/funnels", headers });
    expect((await list(ADMIN)).statusCode).toBe(401);
    expect((await list({ authorization: "Bearer valid:user_admin" })).statusCode).toBe(403);
  });
});

describe("GET /v1/admin/funnels", () => {
  it("lists every funnel, drafts included, with 30-day session numbers", async () => {
    const db = setup();
    addSession(db, "fn_main", 1, true);
    addSession(db, "fn_main", 2, false);
    addSession(db, "fn_main", 40, true); // older than 30 days: not counted
    addSession(db, "fn_spring", 3, false);
    addSession(db, null, 1, true); // no funnel recorded
    const app = await buildTestServer({ db, env });

    const res = await app.inject({ method: "GET", url: "/v1/admin/funnels", headers: ADMIN });
    expect(res.statusCode).toBe(200);
    expect(res.headers["cache-control"]).toBe("no-store");
    expect(res.json()).toEqual({
      funnels: [
        {
          slug: "main",
          name: "Main funnel",
          status: "live",
          version: 3,
          updatedAt: "2026-11-01T10:00:00.000Z",
          hasDraft: false,
          sessions30d: { started: 2, signedUp: 1 },
        },
        {
          slug: "spring-sale",
          name: "Spring sale",
          status: "draft",
          version: 1,
          updatedAt: "2026-11-20T10:00:00.000Z",
          hasDraft: false,
          sessions30d: { started: 1, signedUp: 0 },
        },
      ],
    });
  });
});

describe("PATCH /v1/admin/funnels/:slug/status", () => {
  it("takes a draft live and back offline", async () => {
    const db = setup();
    const app = await buildTestServer({ db, env });
    const live = await app.inject({
      method: "PATCH",
      url: "/v1/admin/funnels/spring-sale/status",
      headers: ADMIN,
      payload: { status: "live" },
    });
    expect(live.statusCode).toBe(200);
    expect(live.json().funnel).toMatchObject({ slug: "spring-sale", status: "live", version: 1 });
    expect(db.funnels[1]?.status).toBe("live");

    const draft = await app.inject({
      method: "PATCH",
      url: "/v1/admin/funnels/spring-sale/status",
      headers: ADMIN,
      payload: { status: "draft" },
    });
    expect(draft.json().funnel.status).toBe("draft");
  });

  it("refuses to take main offline", async () => {
    const db = setup();
    const app = await buildTestServer({ db, env });
    const res = await app.inject({
      method: "PATCH",
      url: "/v1/admin/funnels/main/status",
      headers: ADMIN,
      payload: { status: "draft" },
    });
    expect(res.statusCode).toBe(409);
    expect(res.json().error.code).toBe("WRONG_STATE");
    expect(db.funnels[0]?.status).toBe("live");
  });

  it("404 for an unknown slug, 400 for a bad status", async () => {
    const app = await buildTestServer({ db: setup(), env });
    const unknown = await app.inject({
      method: "PATCH",
      url: "/v1/admin/funnels/nope/status",
      headers: ADMIN,
      payload: { status: "live" },
    });
    expect(unknown.statusCode).toBe(404);
    const bad = await app.inject({
      method: "PATCH",
      url: "/v1/admin/funnels/spring-sale/status",
      headers: ADMIN,
      payload: { status: "archived" },
    });
    expect(bad.statusCode).toBe(400);
  });

  it("refuses to take a funnel with an invalid stored definition live", async () => {
    const db = setup();
    db.funnels.push({
      id: "fn_broken",
      slug: "broken",
      name: "Broken",
      status: "draft",
      version: 1,
      definition: { nope: true },
      updatedAt: new Date(),
    });
    const app = await buildTestServer({ db, env });
    const res = await app.inject({
      method: "PATCH",
      url: "/v1/admin/funnels/broken/status",
      headers: ADMIN,
      payload: { status: "live" },
    });
    expect(res.statusCode).toBe(409);
    expect(db.funnels[2]?.status).toBe("draft");
  });

  it("refuses to take live a funnel that was never published, or whose screens lack sign-up", async () => {
    const db = setup();
    db.funnels.push(
      {
        id: "fn_new",
        slug: "new-one",
        name: "New",
        status: "draft",
        version: 1,
        definition: EMPTY,
        updatedAt: new Date(),
      },
      {
        id: "fn_short",
        slug: "short",
        name: "Short",
        status: "draft",
        version: 2,
        definition: SHORT,
        updatedAt: new Date(),
      },
    );
    const app = await buildTestServer({ db, env });
    const goLive = (slug: string) =>
      app.inject({
        method: "PATCH",
        url: `/v1/admin/funnels/${slug}/status`,
        headers: ADMIN,
        payload: { status: "live" },
      });

    const never = await goLive("new-one");
    expect(never.statusCode).toBe(409);
    expect(never.json().error).toMatchObject({
      code: "WRONG_STATE",
      message: "Publish this funnel's screens before taking it live.",
    });
    const noSignUp = await goLive("short");
    expect(noSignUp.statusCode).toBe(409);
    expect(noSignUp.json().error).toMatchObject({
      code: "WRONG_STATE",
      message: "This funnel has no sign-up screen.",
    });
    expect(db.funnels.slice(2).map((f) => f.status)).toEqual(["draft", "draft"]);
  });
});

describe("POST /v1/admin/funnels (new funnel)", () => {
  it("creates an empty draft at version 1", async () => {
    const db = setup();
    const app = await buildTestServer({ db, env });
    const res = await app.inject({
      method: "POST",
      url: "/v1/admin/funnels",
      headers: ADMIN,
      payload: { slug: "tiktok-dec", name: "TikTok December" },
    });
    expect(res.statusCode).toBe(201);
    expect(res.json().funnel).toMatchObject({
      slug: "tiktok-dec",
      name: "TikTok December",
      status: "draft",
      version: 1,
      hasDraft: false,
    });
    expect(db.funnels.find((f) => f.slug === "tiktok-dec")?.definition).toEqual(EMPTY_GRAPH);
  });

  it("409 for a taken slug, 400 for a bad one, 403 for non-admins", async () => {
    const app = await buildTestServer({ db: setup(), env });
    const post = (payload: { slug: string; name: string }, headers = ADMIN) =>
      app.inject({ method: "POST", url: "/v1/admin/funnels", headers, payload });
    expect((await post({ slug: "main", name: "Again" })).statusCode).toBe(409);
    expect((await post({ slug: "Bad Slug", name: "x" })).statusCode).toBe(400);
    expect((await post({ slug: "ok", name: "x" }, NOT_ADMIN)).statusCode).toBe(403);
  });
});

describe("POST /v1/admin/funnels/:slug/duplicate", () => {
  it("copies the definition into a new draft at version 1", async () => {
    const db = setup();
    const app = await buildTestServer({ db, env });
    const res = await app.inject({
      method: "POST",
      url: "/v1/admin/funnels/main/duplicate",
      headers: ADMIN,
      payload: { slug: "tiktok-nov", name: "  TikTok November  " },
    });
    expect(res.statusCode).toBe(201);
    expect(res.json().funnel).toMatchObject({
      slug: "tiktok-nov",
      name: "TikTok November",
      status: "draft",
      version: 1,
      sessions30d: { started: 0, signedUp: 0 },
    });
    const created = db.funnels.find((f) => f.slug === "tiktok-nov");
    // Stored as the graph the list plays as.
    expect(created?.definition).toEqual(toV2(DEFAULT_FUNNEL_DEFINITION));
    // A copy, not the same object: editing one later must not change the other.
    expect(created?.definition).not.toBe(db.funnels[0]?.definition);
  });

  it("a copy taken live has its version row: sessions play the copy, history lists v1", async () => {
    const db = setup();
    // Only "pitching" is offered, so the copy's questions differ from the bundled default's.
    const source = {
      version: 1,
      steps: UP_TO_SIGN_UP.steps.map((s) =>
        s.id === "goal" && s.type === "single_choice"
          ? { ...s, options: [{ value: "pitching", label: "Pitching" }] }
          : s,
      ),
    };
    Object.assign(db.funnels[0] ?? {}, { definition: source });
    const app = await buildTestServer({ db, env });
    await app.inject({
      method: "POST",
      url: "/v1/admin/funnels/main/duplicate",
      headers: ADMIN,
      payload: { slug: "copy", name: "Copy" },
    });
    const live = await app.inject({
      method: "PATCH",
      url: "/v1/admin/funnels/copy/status",
      headers: ADMIN,
      payload: { status: "live" },
    });
    expect(live.statusCode).toBe(200);

    const history = await app.inject({
      method: "GET",
      url: "/v1/admin/funnels/copy/versions",
      headers: ADMIN,
    });
    expect(history.json().versions).toMatchObject([{ version: 1, current: true }]);

    const session = await app.inject({
      method: "POST",
      url: "/v1/funnel/sessions",
      payload: { funnel: { slug: "copy", version: 1 } },
    });
    const token = session.json().token as string;
    await app.inject({
      method: "PATCH",
      url: "/v1/funnel/sessions/current",
      headers: { authorization: `Guest ${token}` },
      payload: { answers: { goal: "meetings" } },
    });
    // "meetings" is a goal the default offers but the copy doesn't: checked against the copy.
    expect(db.funnelSessions[0]).toMatchObject({ funnelVersion: 1, answers: {} });
  });

  it("takes live a funnel whose published graph has sign-up on every path, and no other", async () => {
    const db = setup();
    db.funnels.push(
      ...(["exercise", "done"] as const).map((interviews) => ({
        id: `fn_${interviews}`,
        slug: `graph-${interviews}`,
        name: "Graph",
        status: "draft" as const,
        version: 1,
        definition: forked(interviews),
        updatedAt: new Date(),
      })),
    );
    const app = await buildTestServer({ db, env });
    const goLive = (slug: string) =>
      app.inject({
        method: "PATCH",
        url: `/v1/admin/funnels/${slug}/status`,
        headers: ADMIN,
        payload: { status: "live" },
      });
    expect((await goLive("graph-exercise")).statusCode).toBe(200);
    expect(db.funnelVersions).toEqual([
      expect.objectContaining({ funnelId: "fn_exercise", definition: forked("exercise") }),
    ]);
    const refused = await goLive("graph-done");
    expect(refused.statusCode).toBe(409);
    expect(refused.json().error.message).toBe(
      "Some paths of this funnel don't reach a sign-up screen.",
    );
  });

  it("taking live a funnel with no row for its version creates the row", async () => {
    const db = setup();
    const app = await buildTestServer({ db, env });
    const res = await app.inject({
      method: "PATCH",
      url: "/v1/admin/funnels/spring-sale/status",
      headers: ADMIN,
      payload: { status: "live" },
    });
    expect(res.statusCode).toBe(200);
    expect(db.funnelVersions).toEqual([
      expect.objectContaining({
        funnelId: "fn_spring",
        version: 1,
        definition: DEFAULT_FUNNEL_DEFINITION,
      }),
    ]);
  });

  it("duplicates a never-published funnel as an empty draft", async () => {
    const db = setup();
    const app = await buildTestServer({ db, env });
    const create = await app.inject({
      method: "POST",
      url: "/v1/admin/funnels",
      headers: ADMIN,
      payload: { slug: "blank", name: "Blank" },
    });
    expect(create.statusCode).toBe(201);
    const res = await app.inject({
      method: "POST",
      url: "/v1/admin/funnels/blank/duplicate",
      headers: ADMIN,
      payload: { slug: "blank-copy", name: "Blank copy" },
    });
    expect(res.statusCode).toBe(201);
    expect(res.json().funnel).toMatchObject({ slug: "blank-copy", status: "draft", version: 1 });
    expect(db.funnels.find((f) => f.slug === "blank-copy")?.definition).toEqual(EMPTY_GRAPH);
  });

  it("409 when the new slug is taken, 404 when the source is unknown", async () => {
    const app = await buildTestServer({ db: setup(), env });
    const taken = await app.inject({
      method: "POST",
      url: "/v1/admin/funnels/main/duplicate",
      headers: ADMIN,
      payload: { slug: "spring-sale", name: "Again" },
    });
    expect(taken.statusCode).toBe(409);
    expect(taken.json().error.code).toBe("WRONG_STATE");

    const unknown = await app.inject({
      method: "POST",
      url: "/v1/admin/funnels/nope/duplicate",
      headers: ADMIN,
      payload: { slug: "new-one", name: "New" },
    });
    expect(unknown.statusCode).toBe(404);
  });

  it("400 for a slug that isn't URL-safe or an empty name", async () => {
    const app = await buildTestServer({ db: setup(), env });
    for (const payload of [
      { slug: "Bad Slug", name: "x" },
      { slug: "ok-slug", name: "   " },
    ]) {
      const res = await app.inject({
        method: "POST",
        url: "/v1/admin/funnels/main/duplicate",
        headers: ADMIN,
        payload,
      });
      expect(res.statusCode).toBe(400);
    }
  });
});

describe("funnel editor: drafts and publishing", () => {
  type App = Awaited<ReturnType<typeof buildTestServer>>;
  const saveDraft = (app: App, definition: unknown, expectedUpdatedAt = LOADED) =>
    app.inject({
      method: "PUT",
      url: "/v1/admin/funnels/main/draft",
      headers: ADMIN,
      payload: { definition, expectedUpdatedAt },
    });
  const publish = (app: App, expectedUpdatedAt: string) =>
    app.inject({
      method: "POST",
      url: "/v1/admin/funnels/main/publish",
      headers: ADMIN,
      payload: { expectedUpdatedAt },
    });
  const discard = (app: App, expectedUpdatedAt: string) =>
    app.inject({
      method: "DELETE",
      url: `/v1/admin/funnels/main/draft?expectedUpdatedAt=${expectedUpdatedAt}`,
      headers: ADMIN,
    });

  it("GET returns what visitors see and the draft (none yet)", async () => {
    const app = await buildTestServer({ db: setup(), env });
    const res = await app.inject({ method: "GET", url: "/v1/admin/funnels/main", headers: ADMIN });
    expect(res.statusCode).toBe(200);
    expect(res.headers["cache-control"]).toBe("no-store");
    // The stored v1 list is read as the graph it plays as.
    expect(res.json()).toMatchObject({
      funnel: { slug: "main", version: 3, hasDraft: false, updatedAt: LOADED },
      definition: toV2(DEFAULT_FUNNEL_DEFINITION),
      draft: null,
      draftInvalid: false,
    });
    const unknown = await app.inject({
      method: "GET",
      url: "/v1/admin/funnels/nope",
      headers: ADMIN,
    });
    expect(unknown.statusCode).toBe(404);
  });

  it("saves a draft without changing what visitors see", async () => {
    const db = setup();
    const app = await buildTestServer({ db, env });
    const res = await saveDraft(app, forked("done"));
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({
      funnel: { hasDraft: true, version: 3 },
      draft: forked("done"),
    });
    expect(db.funnels[0]?.definition).toEqual(DEFAULT_FUNNEL_DEFINITION);
    expect(db.funnels[0]?.draftDefinition).toEqual(forked("done"));
  });

  it("stores a v1 list draft as the graph it plays as", async () => {
    const db = setup();
    const app = await buildTestServer({ db, env });
    const res = await saveDraft(app, SHORT);
    expect(res.statusCode).toBe(200);
    expect(res.json().draft).toEqual(toV2(SHORT));
    expect(db.funnels[0]?.draftDefinition).toEqual(toV2(SHORT));
  });

  it("reads a v1 draft stored before graphs as a graph", async () => {
    const db = setup();
    const main = db.funnels[0];
    if (main) main.draftDefinition = SHORT;
    const app = await buildTestServer({ db, env });
    const res = await app.inject({ method: "GET", url: "/v1/admin/funnels/main", headers: ADMIN });
    expect(res.json()).toMatchObject({ draft: toV2(SHORT), draftInvalid: false });
  });

  it("400 for a draft whose screens are in an order that breaks the funnel", async () => {
    const db = setup();
    const app = await buildTestServer({ db, env });
    const results = DEFAULT_FUNNEL_DEFINITION.steps.find((s) => s.type === "results");
    const res = await saveDraft(app, { version: 1, steps: [results, ...SHORT.steps] });
    expect(res.statusCode).toBe(400);
    expect(res.json().error.message).toContain("recording screen");
    expect(db.funnels[0]?.draftDefinition).toBeUndefined();
  });

  it("publishes a v1 draft stored before graphs as a graph", async () => {
    const db = setup();
    const main = db.funnels[0];
    if (main) main.draftDefinition = UP_TO_SIGN_UP;
    const app = await buildTestServer({ db, env });
    const res = await publish(app, LOADED);
    expect(res.statusCode).toBe(200);
    expect(db.funnels[0]).toMatchObject({ definition: toV2(UP_TO_SIGN_UP), version: 4 });
  });

  it("publishes a draft whose variations are chosen by rule and have no default yet", async () => {
    // Saved by the phase-3 editor: one variation with a rule, no default. The editor shows it
    // with a default that changes nothing, so publishing must accept it the same way.
    const draft = toV2(UP_TO_SIGN_UP);
    const mic = draft.nodes.mic;
    if (mic?.template !== "mic_permission") throw new Error("mic");
    draft.nodes.mic = {
      ...mic,
      variants: [
        {
          id: "goal-set",
          when: { answer: "goal", op: "answered" },
          content: { heading: "One last thing" },
        },
      ],
    };
    const db = setup();
    const main = db.funnels[0];
    if (main) main.draftDefinition = draft;
    const app = await buildTestServer({ db, env });
    const res = await publish(app, LOADED);
    expect(res.statusCode).toBe(200);
    // Live with the default added: visitors whose rule doesn't match see the screen as before.
    expect(db.funnels[0]?.definition).toEqual(withDefaultVariants(draft));
  });

  it("refuses to publish a graph with a path that skips sign-up", async () => {
    const db = setup();
    const app = await buildTestServer({ db, env });
    const saved = (await saveDraft(app, forked("done"))).json();
    const res = await publish(app, saved.funnel.updatedAt);
    expect(res.statusCode).toBe(409);
    expect(res.json().error).toMatchObject({
      code: "WRONG_STATE",
      message: "Some paths don't reach a sign-up screen. Add one to every path before publishing.",
    });
    expect(db.funnels[0]?.version).toBe(3);
  });

  it("saves a half-built graph as a draft, and refuses to publish it", async () => {
    const db = setup();
    const app = await buildTestServer({ db, env });
    // An exit not connected yet, and a screen nothing leads to yet: work in progress.
    const full = forked("exercise");
    const halfBuilt = {
      ...full,
      nodes: {
        ...full.nodes,
        stray: { template: "statement", content: { heading: "Hi", body: "B" } },
      },
      edges: full.edges.filter((edge) => edge.exit !== "interviews"),
    };
    const saved = await saveDraft(app, halfBuilt);
    expect(saved.statusCode).toBe(200);
    expect(saved.json()).toMatchObject({ draft: halfBuilt, draftInvalid: false });
    const read = await app.inject({ method: "GET", url: "/v1/admin/funnels/main", headers: ADMIN });
    expect(read.json()).toMatchObject({ draft: halfBuilt, draftInvalid: false });

    const res = await publish(app, saved.json().funnel.updatedAt);
    expect(res.statusCode).toBe(409);
    expect(res.json().error).toMatchObject({
      code: "WRONG_STATE",
      message:
        'Fix the problems marked in the editor before publishing: Exit "interviews" goes nowhere',
    });
    expect(db.funnels[0]).toMatchObject({ version: 3, definition: DEFAULT_FUNNEL_DEFINITION });
  });

  it("saves a block funnel with a theme as a draft, and publishes it only with sign-up", async () => {
    const db = setup();
    const app = await buildTestServer({ db, env });
    const next = { type: "button", id: "go", label: "Continue", action: { type: "next" } };
    const blocks = (...inner: object[]) => ({
      template: "blocks",
      content: { blocks: [...inner, next] },
    });
    const withoutSignUp = {
      version: 2,
      start: "hello",
      theme: DEFAULT_FUNNEL_THEME,
      nodes: {
        hello: blocks({ type: "heading", id: "title", text: "Hello" }),
        paywall: { template: "paywall", content: {} },
      },
      edges: [{ from: "hello", exit: "next", to: "paywall" }],
    };
    const saved = await saveDraft(app, withoutSignUp);
    expect(saved.statusCode).toBe(200);
    expect(saved.json()).toMatchObject({ draft: withoutSignUp, draftInvalid: false });
    expect(db.funnels[0]?.draftDefinition).toEqual(withoutSignUp);

    // The publish checks run on it: the paywall needs sign-up before it.
    const refused = await publish(app, saved.json().funnel.updatedAt);
    expect(refused.statusCode).toBe(409);
    expect(refused.json().error.message).toContain("Fix the problems marked in the editor");
    expect(db.funnels[0]?.version).toBe(3);

    // An optional email input isn't: a visitor may pass it empty.
    const email = { type: "input", id: "email", kind: "email", label: "Email" };
    const withOptionalEmail = {
      ...withoutSignUp,
      nodes: { ...withoutSignUp.nodes, hello: blocks(email) },
    };
    const optional = (
      await saveDraft(app, withOptionalEmail, saved.json().funnel.updatedAt)
    ).json();
    const stillRefused = await publish(app, optional.funnel.updatedAt);
    expect(stillRefused.statusCode).toBe(409);
    expect(db.funnels[0]?.version).toBe(3);

    // A block screen asking for the email, required, is the sign-up.
    const withEmail = {
      ...withoutSignUp,
      nodes: { ...withoutSignUp.nodes, hello: blocks({ ...email, required: true }) },
    };
    const resaved = (await saveDraft(app, withEmail, optional.funnel.updatedAt)).json();
    const res = await publish(app, resaved.funnel.updatedAt);
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ funnel: { version: 4 }, definition: withEmail });
    expect(db.funnels[0]?.definition).toEqual(withEmail);
  });

  it("saves a block funnel with unreadable text as a draft, but won't publish it (422)", async () => {
    const db = setup();
    const app = await buildTestServer({ db, env });
    const next = { type: "button", id: "go", label: "Continue", action: { type: "next" } };
    const email = { type: "input", id: "email", kind: "email", label: "Email", required: true };
    const draft = {
      version: 2,
      start: "hello",
      nodes: {
        hello: {
          template: "blocks",
          content: {
            background: "dark",
            blocks: [{ type: "heading", id: "title", text: "Hello", color: "text" }, email, next],
          },
        },
        paywall: { template: "paywall", content: {} },
      },
      edges: [{ from: "hello", exit: "next", to: "paywall" }],
    };
    const saved = await saveDraft(app, draft);
    expect(saved.statusCode).toBe(200);
    expect(saved.json()).toMatchObject({ draft, draftInvalid: false });

    const refused = await publish(app, saved.json().funnel.updatedAt);
    expect(refused.statusCode).toBe(422);
    expect(refused.json().error).toMatchObject({
      code: "LOW_CONTRAST",
      issues: [
        {
          path: ["nodes", "hello", "content", "blocks", 0, "color"],
          message: expect.stringContaining('"text" on "dark"'),
        },
      ],
    });
    expect(refused.json().error.message).toMatch(/^Some text is hard to read.*screen "hello"/);
    expect(db.funnels[0]?.version).toBe(3);
  });

  it("saves a block variation that changes nothing yet, and won't publish it", async () => {
    const db = setup();
    const app = await buildTestServer({ db, env });
    const next = { type: "button", id: "go", label: "Continue", action: { type: "next" } };
    const draft = {
      version: 2,
      start: "hello",
      nodes: {
        hello: {
          template: "blocks",
          content: {
            blocks: [
              { type: "input", id: "email", kind: "email", label: "Email", required: true },
              next,
            ],
          },
          variants: [
            { id: "default", default: true, content: {} },
            { id: "fresh", content: {} },
          ],
        },
        paywall: { template: "paywall", content: {} },
      },
      edges: [{ from: "hello", exit: "next", to: "paywall" }],
    };
    const saved = await saveDraft(app, draft);
    expect(saved.statusCode).toBe(200);
    expect(saved.json()).toMatchObject({ draft, draftInvalid: false });

    const refused = await publish(app, saved.json().funnel.updatedAt);
    expect(refused.statusCode).toBe(409);
    expect(refused.json().error.message).toContain(
      'Variation "fresh" of screen "hello" changes nothing yet',
    );
    expect(db.funnels[0]?.version).toBe(3);
  });

  it("publishes the draft: visitors get it, the version goes up, the draft is cleared", async () => {
    const db = setup();
    const app = await buildTestServer({ db, env });
    const saved = (await saveDraft(app, forked("exercise"))).json();
    const res = await publish(app, saved.funnel.updatedAt);
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({
      funnel: { version: 4, hasDraft: false },
      definition: forked("exercise"),
      draft: null,
    });
    expect(db.funnels[0]).toMatchObject({
      definition: forked("exercise"),
      draftDefinition: null,
      version: 4,
    });

    // Nothing left to publish.
    const again = await publish(app, res.json().funnel.updatedAt);
    expect(again.statusCode).toBe(409);
    expect(db.funnels[0]?.version).toBe(4);
  });

  it("records each publish as an immutable version row", async () => {
    const db = setup();
    const app = await buildTestServer({ db, env });
    const saved = (await saveDraft(app, UP_TO_SIGN_UP)).json();
    await publish(app, saved.funnel.updatedAt);
    expect(db.funnelVersions).toEqual([
      expect.objectContaining({
        funnelId: "fn_main",
        version: 4,
        definition: toV2(UP_TO_SIGN_UP),
      }),
    ]);
  });

  it("lists the published versions, newest first, marking the current one", async () => {
    const db = setup();
    const app = await buildTestServer({ db, env });
    db.funnelVersions.push(
      { funnelId: "fn_main", version: 2, definition: SHORT, createdAt: new Date("2026-10-01") },
      {
        funnelId: "fn_main",
        version: 3,
        definition: DEFAULT_FUNNEL_DEFINITION,
        createdAt: new Date("2026-11-01"),
      },
    );
    const res = await app.inject({
      method: "GET",
      url: "/v1/admin/funnels/main/versions",
      headers: ADMIN,
    });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({
      versions: [
        { version: 3, createdAt: "2026-11-01T00:00:00.000Z", screens: 18, current: true },
        { version: 2, createdAt: "2026-10-01T00:00:00.000Z", screens: 3, current: false },
      ],
    });
    const forbidden = await app.inject({
      method: "GET",
      url: "/v1/admin/funnels/main/versions",
      headers: NOT_ADMIN,
    });
    expect(forbidden.statusCode).toBe(403);
  });

  it("counts screens only in a version, never routers, splits or unions", async () => {
    const db = setup();
    const app = await buildTestServer({ db, env });
    const statement = (heading: string) =>
      ({ template: "statement", content: { heading, body: "Body" } }) as const;
    db.funnelVersions.push({
      funnelId: "fn_main",
      version: 3,
      definition: {
        version: 2,
        start: "test",
        nodes: {
          test: {
            template: "split",
            content: {
              branches: [
                { id: "a", label: "A", weight: 50 },
                { id: "b", label: "B", weight: 50 },
              ],
            },
          },
          a: statement("A"),
          b: statement("B"),
        },
        edges: [
          { from: "test", exit: "a", to: "a" },
          { from: "test", exit: "b", to: "b" },
        ],
      },
      createdAt: new Date("2026-11-01"),
    });
    const res = await app.inject({
      method: "GET",
      url: "/v1/admin/funnels/main/versions",
      headers: ADMIN,
    });
    expect(res.json().versions[0]).toMatchObject({ version: 3, screens: 2 });
  });

  it("rolls back by publishing an old version's definition as a new version", async () => {
    const db = setup();
    const app = await buildTestServer({ db, env });
    db.funnelVersions.push({
      funnelId: "fn_main",
      version: 2,
      definition: UP_TO_SIGN_UP,
      createdAt: new Date(),
    });
    const rollback = (version: number, expectedUpdatedAt = LOADED) =>
      app.inject({
        method: "POST",
        url: "/v1/admin/funnels/main/rollback",
        headers: ADMIN,
        payload: { version, expectedUpdatedAt },
      });

    expect((await rollback(7)).statusCode).toBe(404);
    const res = await rollback(2);
    expect(res.statusCode).toBe(200);
    // A version stored as a v1 list is published again as the graph it plays as.
    const graph = toV2(UP_TO_SIGN_UP);
    expect(res.json()).toMatchObject({ funnel: { version: 4 }, definition: graph });
    expect(db.funnels[0]).toMatchObject({ version: 4, definition: graph });
    expect(db.funnelVersions.find((v) => v.version === 4)?.definition).toEqual(graph);
    // Version 2 itself is untouched, and a stale view is refused like any editor write.
    expect(db.funnelVersions.find((v) => v.version === 2)?.definition).toEqual(UP_TO_SIGN_UP);
    expect((await rollback(2)).statusCode).toBe(409);
  });

  it("refuses to roll back to a version without sign-up on every path", async () => {
    const db = setup();
    const app = await buildTestServer({ db, env });
    db.funnelVersions.push(
      { funnelId: "fn_main", version: 1, definition: SHORT, createdAt: new Date() },
      { funnelId: "fn_main", version: 2, definition: forked("done"), createdAt: new Date() },
    );
    for (const [version, message] of [
      [1, "Version 1 has no sign-up screen."],
      [2, "Version 2 has paths that don't reach a sign-up screen."],
    ] as const) {
      const res = await app.inject({
        method: "POST",
        url: "/v1/admin/funnels/main/rollback",
        headers: ADMIN,
        payload: { version, expectedUpdatedAt: LOADED },
      });
      expect(res.statusCode).toBe(409);
      expect(res.json().error.message).toBe(message);
    }
    expect(db.funnels[0]?.version).toBe(3);
  });

  it("refuses writes based on a stale view: a draft saved meanwhile is neither lost nor published unseen", async () => {
    const db = setup();
    const app = await buildTestServer({ db, env });
    // Admin A saves and keeps the editor open on that state.
    const seenByA = (await saveDraft(app, UP_TO_SIGN_UP)).json().funnel.updatedAt;
    // Admin B, who loaded the same state, saves a different draft that could be published.
    const other: FunnelDefinition = { version: 1, steps: UP_TO_SIGN_UP.steps.slice(1) };
    expect((await saveDraft(app, other, seenByA)).statusCode).toBe(200);

    // A's publish, discard and save are all refused; B's draft stays and nothing goes live.
    for (const res of [
      await publish(app, seenByA),
      await discard(app, seenByA),
      await saveDraft(app, UP_TO_SIGN_UP, seenByA),
    ]) {
      expect(res.statusCode).toBe(409);
      expect(res.json().error.message).toContain("changed somewhere else");
    }
    expect(db.funnels[0]).toMatchObject({
      version: 3,
      definition: DEFAULT_FUNNEL_DEFINITION,
      draftDefinition: toV2(other),
    });
  });

  it("discards the draft", async () => {
    const db = setup();
    const app = await buildTestServer({ db, env });
    const saved = (await saveDraft(app, SHORT)).json();
    const res = await discard(app, saved.funnel.updatedAt);
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ funnel: { hasDraft: false, version: 3 }, draft: null });
    expect(db.funnels[0]?.draftDefinition).toBeNull();
  });

  it("a stored draft that no longer passes is flagged, can be discarded, and is never published", async () => {
    const db = setup();
    const main = db.funnels[0];
    // Saved under older rules; today the same screen twice fails the schema.
    if (main) main.draftDefinition = { version: 1, steps: [...SHORT.steps, ...SHORT.steps] };
    const app = await buildTestServer({ db, env });

    const res = await app.inject({ method: "GET", url: "/v1/admin/funnels/main", headers: ADMIN });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({
      funnel: { hasDraft: true },
      draft: null,
      draftInvalid: true,
    });

    expect((await publish(app, LOADED)).statusCode).toBe(409);
    expect(db.funnels[0]?.version).toBe(3);

    const discarded = await discard(app, LOADED);
    expect(discarded.statusCode).toBe(200);
    expect(discarded.json()).toMatchObject({ draftInvalid: false, funnel: { hasDraft: false } });
  });

  it("GET shows a new funnel with no screens and no draft", async () => {
    const db = setup();
    const app = await buildTestServer({ db, env });
    await app.inject({
      method: "POST",
      url: "/v1/admin/funnels",
      headers: ADMIN,
      payload: { slug: "blank", name: "Blank" },
    });
    const res = await app.inject({ method: "GET", url: "/v1/admin/funnels/blank", headers: ADMIN });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({
      funnel: { slug: "blank", version: 1, hasDraft: false },
      definition: EMPTY_GRAPH,
      draft: null,
      draftInvalid: false,
    });
  });

  it("saves an empty draft", async () => {
    const db = setup();
    const app = await buildTestServer({ db, env });
    for (const empty of [EMPTY, EMPTY_GRAPH]) {
      const res = await saveDraft(app, empty, db.funnels[0]?.updatedAt?.toISOString());
      expect(res.statusCode).toBe(200);
      expect(res.json()).toMatchObject({ funnel: { hasDraft: true }, draft: EMPTY_GRAPH });
      expect(db.funnels[0]?.draftDefinition).toEqual(EMPTY_GRAPH);
    }
  });

  it("refuses to publish an empty draft or one without a sign-up screen, and changes nothing", async () => {
    for (const [draft, message] of [
      [EMPTY, "Add at least one screen before publishing."],
      [SHORT, "Add a sign-up screen before publishing."],
    ] as const) {
      const db = setup();
      const app = await buildTestServer({ db, env });
      const saved = (await saveDraft(app, draft)).json();
      const res = await publish(app, saved.funnel.updatedAt);
      expect(res.statusCode).toBe(409);
      expect(res.json().error).toMatchObject({ code: "WRONG_STATE", message });
      expect(db.funnels[0]).toMatchObject({
        version: 3,
        definition: DEFAULT_FUNNEL_DEFINITION,
        draftDefinition: toV2(draft),
      });
      // Untouched, so other open editors don't get a false "changed somewhere else".
      expect(db.funnels[0]?.updatedAt?.toISOString()).toBe(saved.funnel.updatedAt);
    }
  });

  it("refuses to publish an A/B split until the migration that stores draws has run", async () => {
    const withSplit: FunnelDefinitionV2 = {
      version: 2,
      start: "test",
      nodes: {
        test: {
          template: "split",
          content: {
            branches: [
              { id: "a", label: "A", weight: 50 },
              { id: "b", label: "B", weight: 50 },
            ],
          },
        },
        exercise: { template: "recording", content: {} },
        auth: { template: "auth_gate", content: {} },
      },
      edges: [
        { from: "test", exit: "a", to: "exercise" },
        { from: "test", exit: "b", to: "exercise" },
        { from: "exercise", exit: "next", to: "auth" },
      ],
    };
    const db = setup();
    const app = await buildTestServer({ db, env });
    const saved = (await saveDraft(app, withSplit)).json();
    db.missingSplitsColumn = true;
    const refused = await publish(app, saved.funnel.updatedAt);
    expect(refused.statusCode).toBe(503);
    expect(refused.json().error.code).toBe("NOT_CONFIGURED");
    expect(db.funnels[0]?.version).toBe(3);

    db.missingSplitsColumn = false;
    expect((await publish(app, saved.funnel.updatedAt)).statusCode).toBe(200);
  });

  it("publishes a draft that has sign-up but no paywall", async () => {
    const db = setup();
    const app = await buildTestServer({ db, env });
    const saved = (await saveDraft(app, UP_TO_SIGN_UP)).json();
    const res = await publish(app, saved.funnel.updatedAt);
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ funnel: { version: 4 }, definition: toV2(UP_TO_SIGN_UP) });
    expect(db.funnels[0]).toMatchObject({ definition: toV2(UP_TO_SIGN_UP), version: 4 });
  });
});
