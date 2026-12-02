import { Writable } from "node:stream";
import { DEFAULT_FUNNEL_DEFINITION, FUNNEL_PRESENCE_TTL_MS } from "@speakup/shared";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  adminHeaders,
  adminLoginEnv,
  buildTestServer,
  FakeAuth,
  FakeDb,
} from "../testing/fakes.js";

const TIM = { authorization: "Bearer valid:user_tim" };
const ANA = { authorization: "Bearer valid:user_ana" };
const NOT_ADMIN = { authorization: "Bearer valid:user_someone" };
const env = { ADMIN_CLERK_USER_IDS: ["user_tim", "user_ana"] };

const PRESENCE = "/v1/admin/funnels/main/presence";
const LIST = "/v1/admin/funnel-presence";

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
  const auth = new FakeAuth();
  auth.displayNames.set("user_tim", "Tim");
  auth.displayNames.set("user_ana", "Ana");
  return { db, auth };
}

async function server(opts: { logStream?: Writable } = {}) {
  const { db, auth } = setup();
  const app = await buildTestServer({ db, auth, env, ...opts });
  const heartbeat = (headers: Record<string, string>, url = PRESENCE) =>
    app.inject({ method: "PUT", url, headers, payload: {} });
  const leave = (headers: Record<string, string>, url = PRESENCE) =>
    app.inject({ method: "DELETE", url, headers });
  const list = (headers: Record<string, string>) =>
    app.inject({ method: "GET", url: LIST, headers });
  return { app, db, auth, heartbeat, leave, list };
}

afterEach(() => {
  vi.useRealTimers();
});

describe("funnel presence: admin app sessions", () => {
  it("shows an email admin by the email's local part, never the email", async () => {
    const { db, auth } = setup();
    const email = "mira.k@example.com";
    const app = await buildTestServer({ db, auth, env: { ...env, ...adminLoginEnv([email]) } });
    const MIRA = adminHeaders(email);
    for (const headers of [MIRA, TIM]) {
      const res = await app.inject({ method: "PUT", url: PRESENCE, headers, payload: {} });
      expect(res.statusCode).toBe(204);
    }
    // Clerk is only asked about Clerk admins.
    expect(auth.nameLookups).toBe(1);
    expect(db.funnelPresences.map((row) => row.adminKey).sort()).toEqual([email, "user_tim"]);

    for (const [headers, miraIsYou] of [
      [MIRA, true],
      [TIM, false],
    ] as const) {
      const res = await app.inject({ method: "GET", url: LIST, headers });
      expect(res.json()).toEqual({
        funnels: [
          {
            slug: "main",
            editors: [
              { name: "mira.k", isYou: miraIsYou },
              { name: "Tim", isYou: !miraIsYou },
            ],
          },
        ],
      });
      expect(res.body).not.toContain("example.com");
      expect(res.body).not.toContain("user_tim");
    }

    // Leaving removes only Mira's entry.
    const left = await app.inject({ method: "DELETE", url: PRESENCE, headers: MIRA });
    expect(left.statusCode).toBe(204);
    expect(db.funnelPresences.map((row) => row.adminKey)).toEqual(["user_tim"]);
  });
});

describe("funnel presence: access", () => {
  const routes = [
    { method: "PUT", url: PRESENCE, payload: {} },
    { method: "DELETE", url: PRESENCE },
    { method: "GET", url: LIST },
  ] as const;

  it("401 without a session", async () => {
    const { app } = await server();
    for (const route of routes) {
      expect((await app.inject(route)).statusCode).toBe(401);
    }
  });

  it("403 for a signed-in user who isn't an admin, and nothing is recorded", async () => {
    const { app, db } = await server();
    for (const route of routes) {
      const res = await app.inject({ ...route, headers: NOT_ADMIN });
      expect(res.statusCode).toBe(403);
      expect(res.json().error.code).toBe("FORBIDDEN");
    }
    expect(db.funnelPresences).toEqual([]);
  });
});

describe("PUT /v1/admin/funnels/:slug/presence (heartbeat)", () => {
  it("lists the admin by their Clerk name to another admin, without Clerk ids or the name in logs", async () => {
    const lines: string[] = [];
    const logStream = new Writable({
      write(chunk, _encoding, done) {
        lines.push(String(chunk));
        done();
      },
    });
    const { auth, heartbeat, list } = await server({ logStream });
    auth.displayNames.set("user_tim", "Xanthippe");

    const res = await heartbeat(TIM);
    expect(res.statusCode).toBe(204);
    expect(res.body).toBe("");

    const seen = await list(ANA);
    expect(seen.statusCode).toBe(200);
    expect(seen.headers["cache-control"]).toBe("no-store");
    expect(seen.json()).toEqual({
      funnels: [{ slug: "main", editors: [{ name: "Xanthippe", isYou: false }] }],
    });
    expect(seen.body).not.toContain("user_tim");
    expect(lines.join("")).not.toContain("Xanthippe");
  });

  it("marks the caller's own entry (another tab or device) with isYou, editors sorted by name", async () => {
    const { heartbeat, list } = await server();
    await heartbeat(TIM);
    await heartbeat(ANA);
    await heartbeat(ANA, "/v1/admin/funnels/spring-sale/presence");

    const res = await list(TIM);
    expect(res.json()).toEqual({
      funnels: [
        {
          slug: "main",
          editors: [
            { name: "Ana", isYou: false },
            { name: "Tim", isYou: true },
          ],
        },
        { slug: "spring-sale", editors: [{ name: "Ana", isYou: false }] },
      ],
    });
    expect(res.body).not.toMatch(/user_(tim|ana)/);
  });

  it("400 when the client sends a name: the name only comes from Clerk", async () => {
    const { app, db } = await server();
    const res = await app.inject({
      method: "PUT",
      url: PRESENCE,
      headers: TIM,
      payload: { name: "Someone else" },
    });
    expect(res.statusCode).toBe(400);
    expect(res.json().error.code).toBe("VALIDATION_ERROR");
    expect(db.funnelPresences).toEqual([]);
  });

  it("drops a stale entry from the list and deletes it on the next heartbeat", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-11-28T10:00:00Z"));
    const { db, heartbeat, list } = await server();
    await heartbeat(ANA);

    vi.setSystemTime(Date.now() + FUNNEL_PRESENCE_TTL_MS + 1);
    expect((await list(TIM)).json()).toEqual({ funnels: [] });
    expect(db.funnelPresences.map((row) => row.adminKey)).toEqual(["user_ana"]);

    await heartbeat(TIM);
    expect(db.funnelPresences.map((row) => row.adminKey)).toEqual(["user_tim"]);
  });

  it("looks the Clerk name up once while the entry stays fresh, again once it expired", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-11-28T10:00:00Z"));
    const { auth, heartbeat, list } = await server();

    await heartbeat(TIM);
    for (let beat = 0; beat < 4; beat++) {
      vi.setSystemTime(Date.now() + 30_000);
      expect((await heartbeat(TIM)).statusCode).toBe(204);
    }
    expect(auth.nameLookups).toBe(1);
    expect((await list(ANA)).json().funnels[0].editors).toEqual([{ name: "Tim", isYou: false }]);

    vi.setSystemTime(Date.now() + FUNNEL_PRESENCE_TTL_MS + 1);
    await heartbeat(TIM);
    expect(auth.nameLookups).toBe(2);
  });

  it('shows "An admin" when Clerk fails or has no name, and trims what it returns', async () => {
    const { auth, heartbeat, list } = await server();
    auth.failNameLookup = true;
    expect((await heartbeat(TIM)).statusCode).toBe(204);
    auth.failNameLookup = false;
    auth.displayNames.set("user_ana", null);
    await heartbeat(ANA);
    auth.displayNames.set("user_ana", "  \u0007Ana\u0000 ");
    await heartbeat(ANA, "/v1/admin/funnels/spring-sale/presence");

    expect((await list(TIM)).json()).toEqual({
      funnels: [
        {
          slug: "main",
          // Same name: their order isn't defined.
          editors: expect.arrayContaining([
            { name: "An admin", isYou: false },
            { name: "An admin", isYou: true },
          ]),
        },
        { slug: "spring-sale", editors: [{ name: "Ana", isYou: false }] },
      ],
    });
  });

  it("strips format characters (bidi overrides, zero-width) from a Clerk name", async () => {
    const { auth, heartbeat, list } = await server();
    auth.displayNames.set("user_tim", "\u202ETi\u200Bm\uFEFF");
    // Only stripped characters, plus a lone joiner that has nothing left to join.
    auth.displayNames.set("user_ana", "\u202E\u200B\u2066\u200D\u2060\u200E");
    await heartbeat(TIM);
    await heartbeat(ANA);

    expect((await list(TIM)).json().funnels[0].editors).toEqual([
      { name: "An admin", isYou: false },
      { name: "Tim", isYou: true },
    ]);
  });

  it("keeps ZWNJ and ZWJ, which Persian and Indic names and emoji sequences need", async () => {
    const { auth, heartbeat, list } = await server();
    auth.displayNames.set("user_tim", "\u0645\u06CC\u200C\u062E\u0648\u0627\u0647\u0645");
    auth.displayNames.set("user_ana", "Ana \u{1F469}\u200D\u{1F4BB}\u202E");
    await heartbeat(TIM);
    await heartbeat(ANA);

    const editors = (await list(TIM)).json().funnels[0].editors;
    expect(editors).toEqual(
      expect.arrayContaining([
        { name: "\u0645\u06CC\u200C\u062E\u0648\u0627\u0647\u0645", isYou: true },
        { name: "Ana \u{1F469}\u200D\u{1F4BB}", isYou: false },
      ]),
    );
  });

  it("caps a long Clerk name at 80 characters", async () => {
    const { auth, heartbeat, list } = await server();
    auth.displayNames.set("user_tim", "x".repeat(200));
    await heartbeat(TIM);
    const res = await list(ANA);
    expect(res.statusCode).toBe(200);
    expect(res.json().funnels[0].editors[0].name).toBe("x".repeat(80));
  });

  it("still answers 204 when another tab's first heartbeat created the row meanwhile", async () => {
    const { db, heartbeat, list } = await server();
    db.simulatePresenceRace = true;
    expect((await heartbeat(TIM)).statusCode).toBe(204);
    expect(db.funnelPresences).toHaveLength(1);
    expect((await list(ANA)).json().funnels[0].editors).toEqual([{ name: "Tim", isYou: false }]);
  });

  it("never touches the funnel: a draft saved with the loaded updatedAt still succeeds", async () => {
    const { app, heartbeat } = await server();
    const loaded = await app.inject({ method: "GET", url: "/v1/admin/funnels/main", headers: TIM });
    const { updatedAt } = loaded.json().funnel;

    for (const headers of [TIM, ANA, TIM]) {
      expect((await heartbeat(headers)).statusCode).toBe(204);
    }

    const saved = await app.inject({
      method: "PUT",
      url: "/v1/admin/funnels/main/draft",
      headers: TIM,
      payload: {
        definition: { version: 1, steps: DEFAULT_FUNNEL_DEFINITION.steps.slice(0, 3) },
        expectedUpdatedAt: updatedAt,
      },
    });
    expect(saved.statusCode).toBe(200);
  });

  it("404 for an unknown funnel", async () => {
    const { db, heartbeat } = await server();
    const res = await heartbeat(TIM, "/v1/admin/funnels/nope/presence");
    expect(res.statusCode).toBe(404);
    expect(res.json().error).toMatchObject({ code: "NOT_FOUND", message: "Funnel not found" });
    expect(db.funnelPresences).toEqual([]);
  });
});

describe("DELETE /v1/admin/funnels/:slug/presence (leave)", () => {
  it("removes only the caller's entry, and is idempotent", async () => {
    const { heartbeat, leave, list } = await server();
    await heartbeat(TIM);
    await heartbeat(ANA);
    await heartbeat(TIM, "/v1/admin/funnels/spring-sale/presence");

    expect((await leave(TIM)).statusCode).toBe(204);
    expect((await leave(TIM)).statusCode).toBe(204);

    expect((await list(ANA)).json()).toEqual({
      funnels: [
        { slug: "main", editors: [{ name: "Ana", isYou: true }] },
        { slug: "spring-sale", editors: [{ name: "Tim", isYou: false }] },
      ],
    });
  });

  it("404 for an unknown funnel, like the other funnel routes", async () => {
    const { leave } = await server();
    const res = await leave(TIM, "/v1/admin/funnels/nope/presence");
    expect(res.statusCode).toBe(404);
    expect(res.json().error).toMatchObject({ code: "NOT_FOUND", message: "Funnel not found" });
  });
});

describe("funnel presence before the migration ran (table missing)", () => {
  it("GET lists nobody; PUT and DELETE answer 503 NOT_CONFIGURED", async () => {
    const { db, heartbeat, leave, list } = await server();
    db.presenceTableMissing = true;

    const listed = await list(TIM);
    expect(listed.statusCode).toBe(200);
    expect(listed.json()).toEqual({ funnels: [] });

    for (const res of [await heartbeat(TIM), await leave(TIM)]) {
      expect(res.statusCode).toBe(503);
      expect(res.json().error.code).toBe("NOT_CONFIGURED");
    }
  });
});
