import { DEFAULT_FUNNEL_THEME, type FunnelDefinitionV2 } from "@speakup/shared";
import { describe, expect, it } from "vitest";
import { adminHeaders, adminLoginEnv, buildTestServer, FakeDb } from "../testing/fakes.js";

// Admin app sessions; Clerk admins (ADMIN_CLERK_USER_IDS) are covered in admin-session.test.ts.
const ADMIN = adminHeaders("admin@example.com");
const NOT_ADMIN = { authorization: "Bearer valid:user_someone" };
const env = { ...adminLoginEnv(), ADMIN_CLERK_USER_IDS: ["user_admin"] };
const LOADED = "2026-11-01T10:00:00.000Z";

const LIST = "/v1/admin/screens";
const star = (slug: string, nodeId: string) => `/v1/admin/screens/${slug}/${nodeId}/star`;

const statement = (heading: string, name?: string) => ({
  template: "statement" as const,
  ...(name === undefined ? {} : { name }),
  content: { heading, body: "Copy" },
});

/** A welcome screen leading to sign-up. */
const MAIN: FunnelDefinitionV2 = {
  version: 2,
  start: "welcome",
  nodes: {
    welcome: statement("Welcome", "Welcome screen"),
    signup: { template: "auth_gate", content: {} },
  },
  edges: [{ from: "welcome", exit: "next", to: "signup" }],
};

const SPRING: FunnelDefinitionV2 = {
  version: 2,
  start: "hello",
  nodes: { hello: statement("Hello spring") },
  edges: [],
};

function setup() {
  const db = new FakeDb();
  db.funnels.push(
    {
      id: "fn_main",
      slug: "main",
      name: "Main funnel",
      status: "live",
      version: 2,
      definition: MAIN,
      updatedAt: new Date(LOADED),
    },
    {
      id: "fn_spring",
      slug: "spring-sale",
      name: "Spring sale",
      status: "draft",
      version: 1,
      definition: { version: 2, start: "", nodes: {}, edges: [] },
      // The editor's current graph is the draft: the library lists what admins are working on.
      draftDefinition: SPRING,
      updatedAt: new Date(LOADED),
    },
  );
  return db;
}

async function server(db = setup()) {
  const app = await buildTestServer({ db, env });
  const list = () => app.inject({ method: "GET", url: LIST, headers: ADMIN });
  const put = (slug: string, nodeId: string) =>
    app.inject({ method: "PUT", url: star(slug, nodeId), headers: ADMIN });
  const del = (slug: string, nodeId: string) =>
    app.inject({ method: "DELETE", url: star(slug, nodeId), headers: ADMIN });
  return { app, db, list, put, del };
}

const ids = (body: { screens: { funnel: { slug: string }; nodeId: string }[] }) =>
  body.screens.map((s) => `${s.funnel.slug}/${s.nodeId}`);

describe("screen library: access", () => {
  const routes = [
    { method: "GET", url: LIST },
    { method: "PUT", url: star("main", "welcome") },
    { method: "DELETE", url: star("main", "welcome") },
  ] as const;

  it("401 without a session, 403 for someone who isn't an admin", async () => {
    const { app, db } = await server();
    for (const route of routes) {
      expect((await app.inject(route)).statusCode).toBe(401);
      const res = await app.inject({ ...route, headers: NOT_ADMIN });
      expect(res.statusCode).toBe(403);
    }
    expect(db.screenStars).toEqual([]);
  });
});

describe("GET /v1/admin/screens", () => {
  it("lists every funnel's screens, from its draft when it has one, with the funnel", async () => {
    const { list } = await server();
    const res = await list();
    expect(res.statusCode).toBe(200);
    expect(res.headers["cache-control"]).toBe("no-store");
    const body = res.json();
    expect(ids(body)).toEqual(["main/welcome", "main/signup", "spring-sale/hello"]);
    expect(body.screens[0]).toEqual({
      funnel: { slug: "main", name: "Main funnel" },
      nodeId: "welcome",
      node: MAIN.nodes.welcome,
      starred: false,
      label: "Welcome screen",
    });
    // Unnamed template screens: the editor calls them by their heading itself.
    expect(body.screens[2]).not.toHaveProperty("label");
  });

  it("calls an unnamed block screen by its first heading, and sends its funnel's theme", async () => {
    const db = setup();
    const spring = db.funnels[1];
    if (!spring) throw new Error("setup");
    const theme = { ...DEFAULT_FUNNEL_THEME, font: "manrope" as const };
    spring.draftDefinition = {
      version: 2,
      start: "intro",
      theme,
      nodes: {
        intro: {
          template: "blocks",
          content: {
            blocks: [
              { type: "text", id: "chip", text: "3-minute quiz" },
              { type: "heading", id: "title", text: "You’re smarter *than you sound.*" },
              { type: "button", id: "go", label: "Start", action: { type: "next" } },
            ],
          },
        },
      },
      edges: [],
    };
    const { list } = await server(db);
    const body = (await list()).json();
    expect(body.screens[2]).toMatchObject({
      nodeId: "intro",
      label: "You’re smarter than you sound.",
      theme,
    });
    // A funnel without a theme sends none: the editor draws it in the default theme.
    expect(body.screens[0]).not.toHaveProperty("theme");
  });

  it("puts starred screens first", async () => {
    const { list, put } = await server();
    expect((await put("spring-sale", "hello")).statusCode).toBe(204);
    const body = (await list()).json();
    expect(ids(body)).toEqual(["spring-sale/hello", "main/welcome", "main/signup"]);
    expect(body.screens[0].starred).toBe(true);
  });

  it("leaves out unions: they aren't screens", async () => {
    const db = setup();
    const main = db.funnels[0];
    if (!main) throw new Error("setup");
    main.definition = {
      ...MAIN,
      nodes: {
        ...MAIN.nodes,
        pick: {
          template: "single_choice",
          content: {
            heading: "Pick",
            question: { key: "pick" },
            options: [
              { id: "a", value: "a", label: "A" },
              { id: "b", value: "b", label: "B" },
            ],
          },
        },
        both: {
          template: "union",
          content: {
            allOf: [
              { node: "pick", option: "a" },
              { node: "pick", option: "b" },
            ],
          },
        },
      },
    };
    const { list } = await server(db);
    expect(ids((await list()).json())).not.toContain("main/both");
  });

  it("skips a funnel whose stored graph no longer passes today's rules", async () => {
    const db = setup();
    const spring = db.funnels[1];
    if (!spring) throw new Error("setup");
    spring.draftDefinition = { version: 2, broken: true };
    const { list } = await server(db);
    const res = await list();
    expect(res.statusCode).toBe(200);
    expect(ids(res.json())).toEqual(["main/welcome", "main/signup"]);
  });

  it("still lists screens, none starred, before the stars migration has run", async () => {
    const db = setup();
    db.screenStarTableMissing = true;
    const { list } = await server(db);
    const res = await list();
    expect(res.statusCode).toBe(200);
    expect(res.json().screens).toHaveLength(3);
  });
});

describe("starring screens", () => {
  it("stars once however often it's asked, and unstars", async () => {
    const { db, put, del, list } = await server();
    await put("main", "welcome");
    await put("main", "welcome");
    expect(db.screenStars.map((s) => [s.funnelId, s.nodeId])).toEqual([["fn_main", "welcome"]]);
    expect((await del("main", "welcome")).statusCode).toBe(204);
    expect((await del("main", "welcome")).statusCode).toBe(204);
    expect((await list()).json().screens.every((s: { starred: boolean }) => !s.starred)).toBe(true);
  });

  it("404 for a funnel or a screen that doesn't exist", async () => {
    const { db, put } = await server();
    expect((await put("nope", "welcome")).statusCode).toBe(404);
    expect((await put("main", "nope")).statusCode).toBe(404);
    expect(db.screenStars).toEqual([]);
  });

  it("400 for a malformed node id", async () => {
    const { put } = await server();
    expect((await put("main", "Not_An-Id")).statusCode).toBe(400);
  });

  it("503 before the stars migration has run", async () => {
    const db = setup();
    db.screenStarTableMissing = true;
    const { put } = await server(db);
    const res = await put("main", "welcome");
    expect(res.statusCode).toBe(503);
    expect(res.json().error.code).toBe("NOT_CONFIGURED");
  });

  it("a saved draft drops the stars of screens it no longer has", async () => {
    const { app, db, put } = await server();
    await put("main", "welcome");
    await put("main", "signup");
    await put("spring-sale", "hello");
    const without = {
      ...MAIN,
      nodes: { signup: MAIN.nodes.signup },
      start: "signup",
      edges: [],
    };
    const res = await app.inject({
      method: "PUT",
      url: "/v1/admin/funnels/main/draft",
      headers: ADMIN,
      payload: { definition: without, expectedUpdatedAt: LOADED },
    });
    expect(res.statusCode).toBe(200);
    expect(db.screenStars.map((s) => `${s.funnelId}/${s.nodeId}`).sort()).toEqual([
      "fn_main/signup",
      "fn_spring/hello",
    ]);
  });

  it("discarding a draft drops the stars of screens the published funnel doesn't have", async () => {
    // spring-sale's published graph is empty; its draft has "hello".
    const { app, db, put } = await server();
    await put("spring-sale", "hello");
    const res = await app.inject({
      method: "DELETE",
      url: `/v1/admin/funnels/spring-sale/draft?expectedUpdatedAt=${LOADED}`,
      headers: ADMIN,
    });
    expect(res.statusCode).toBe(200);
    expect(db.screenStars).toEqual([]);
  });

  it("rolling back drops the stars of screens the restored version doesn't have", async () => {
    const { app, db, put } = await server();
    db.funnelVersions.push({
      funnelId: "fn_main",
      version: 1,
      createdAt: new Date(),
      // A servable funnel: sign-up needs the recording before it.
      definition: {
        version: 2,
        start: "mic",
        nodes: {
          mic: { template: "mic_permission", content: {} },
          rec: { template: "recording", content: {} },
          signup: { template: "auth_gate", content: {} },
        },
        edges: [
          { from: "mic", exit: "next", to: "rec" },
          { from: "rec", exit: "next", to: "signup" },
        ],
      },
    });
    await put("main", "welcome");
    await put("main", "signup");
    const res = await app.inject({
      method: "POST",
      url: "/v1/admin/funnels/main/rollback",
      headers: ADMIN,
      payload: { version: 1, expectedUpdatedAt: LOADED },
    });
    expect(res.statusCode).toBe(200);
    expect(db.screenStars.map((s) => s.nodeId)).toEqual(["signup"]);
  });

  it("a draft still saves when dropping stale stars fails", async () => {
    const { app, db } = await server();
    db.screenStarTableMissing = true;
    const res = await app.inject({
      method: "PUT",
      url: "/v1/admin/funnels/main/draft",
      headers: ADMIN,
      payload: { definition: MAIN, expectedUpdatedAt: LOADED },
    });
    expect(res.statusCode).toBe(200);
  });
});
