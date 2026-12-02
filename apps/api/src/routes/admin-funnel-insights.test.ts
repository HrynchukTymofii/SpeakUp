import type { FunnelDefinitionV2 } from "@speakup/shared";
import { describe, expect, it } from "vitest";
import { adminHeaders, adminLoginEnv, buildTestServer, FakeDb } from "../testing/fakes.js";

// Admin app sessions; Clerk admins (ADMIN_CLERK_USER_IDS) are covered in admin-session.test.ts.
const ADMIN = adminHeaders("admin@example.com");
const NOT_ADMIN = { authorization: "Bearer valid:user_someone" };
const env = { ...adminLoginEnv(), ADMIN_CLERK_USER_IDS: ["user_admin"] };
const DAY = 24 * 60 * 60 * 1000;

/** pain → test (a 50/50 split) → a | b → auth. */
const GRAPH: FunnelDefinitionV2 = {
  version: 2,
  start: "pain",
  nodes: {
    pain: {
      template: "single_choice",
      content: {
        heading: "Pick one",
        question: { key: "pain" },
        options: [{ id: "x", value: "x", label: "X" }],
      },
    },
    test: {
      template: "split",
      content: {
        branches: [
          { id: "a", label: "A", weight: 50 },
          { id: "b", label: "B", weight: 50 },
        ],
      },
    },
    a: { template: "statement", content: { heading: "A", body: "A" } },
    b: { template: "statement", content: { heading: "B", body: "B" } },
  },
  edges: [
    { from: "pain", exit: "next", to: "test" },
    { from: "test", exit: "a", to: "a" },
    { from: "test", exit: "b", to: "b" },
  ],
};

/** A session of `fn_ab` that walked `path` (start first), `ageDays` ago. */
function walk(
  db: FakeDb,
  path: string[],
  options: { ageDays?: number; userId?: string; branchVia?: "a" | "b" } = {},
) {
  const id = `fs_${db.funnelSessions.length}`;
  const createdAt = new Date(Date.now() - (options.ageDays ?? 0) * DAY);
  db.funnelSessions.push({
    id,
    tokenHash: id,
    answers: {},
    currentStep: null,
    userId: options.userId ?? null,
    ipHash: null,
    createdAt,
    claimedAt: options.userId ? createdAt : null,
    splits: {},
    splitsWritten: false,
    funnelId: "fn_ab",
    funnelVersion: 1,
    utmSource: null,
    utmMedium: null,
    utmCampaign: null,
    utmContent: null,
    utmTerm: null,
    referrerHost: null,
  });
  const hop = (from: string, exit: string, to: string) =>
    db.funnelHops.push({
      sessionId: id,
      visitId: id,
      funnelId: "fn_ab",
      funnelVersion: 1,
      from,
      exit,
      to,
      createdAt,
    });
  hop("", "", path[0] ?? "");
  for (let i = 1; i < path.length; i++) {
    const from = path[i - 1] ?? "";
    const to = path[i] ?? "";
    hop(from, from === "test" ? to : "next", to);
  }
}

async function setup() {
  const db = new FakeDb();
  db.funnels.push({ id: "fn_ab", slug: "ab", status: "live", version: 1, definition: GRAPH });
  const app = await buildTestServer({ db, env });
  const insights = (query = "", headers = ADMIN) =>
    app.inject({ method: "GET", url: `/v1/admin/funnels/ab/insights${query}`, headers });
  return { app, db, insights };
}

describe("GET /v1/admin/funnels/:slug/insights", () => {
  it("counts distinct sessions per node and per wire, the start wire with no from", async () => {
    const { db, insights } = await setup();
    walk(db, ["pain", "test", "a"]);
    walk(db, ["pain", "test", "b"]);
    walk(db, ["pain"]); // left on the first screen
    const res = await insights("?days=7");
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.days).toBe(7);
    expect(new Date(body.since).getTime()).toBeCloseTo(Date.now() - 7 * DAY, -4);
    expect(body.sessions).toBe(3);
    expect(body.nodes).toEqual({
      pain: { sessions: 3 },
      test: { sessions: 2 },
      a: { sessions: 1 },
      b: { sessions: 1 },
    });
    expect(body.edges).toEqual(
      expect.arrayContaining([
        { from: null, exit: null, to: "pain", sessions: 3 },
        { from: "pain", exit: "next", to: "test", sessions: 2 },
        { from: "test", exit: "a", to: "a", sessions: 1 },
        { from: "test", exit: "b", to: "b", sessions: 1 },
      ]),
    );
    expect(body.edges).toHaveLength(4);
  });

  it("per split branch: visitors, sign-ups (claimed) and purchases (a Pro subscription)", async () => {
    const { db, insights } = await setup();
    db.users.push(
      {
        id: "u_paid",
        clerkUserId: "c1",
        email: null,
        onboarding: null,
        dailyGoalMinutes: null,
        createdAt: new Date(),
      },
      {
        id: "u_free",
        clerkUserId: "c2",
        email: null,
        onboarding: null,
        dailyGoalMinutes: null,
        createdAt: new Date(),
      },
    );
    db.makePro("u_paid");
    walk(db, ["pain", "test", "a"], { userId: "u_paid" });
    walk(db, ["pain", "test", "a"], { userId: "u_free" });
    walk(db, ["pain", "test", "a"]);
    walk(db, ["pain", "test", "b"]);
    const { splits } = (await insights()).json();
    expect(splits).toEqual({
      test: {
        a: { visitors: 3, signups: 2, purchases: 1 },
        b: { visitors: 1, signups: 0, purchases: 0 },
      },
    });
  });

  it("still counts visitors whose session the 7-day cleanup deleted (never as sign-ups)", async () => {
    const { db, insights } = await setup();
    walk(db, ["pain", "test", "a"], { ageDays: 20 });
    walk(db, ["pain", "test", "a"], { ageDays: 20 });
    // The cleanup deletes the first, unclaimed session: its hops stay, unlinked (SET NULL).
    const gone = db.funnelSessions.shift();
    for (const hop of db.funnelHops) if (hop.sessionId === gone?.id) hop.sessionId = null;
    const body = (await insights()).json();
    expect(body.sessions).toBe(2);
    expect(body.nodes.pain).toEqual({ sessions: 2 });
    expect(body.splits.test.a).toEqual({ visitors: 2, signups: 0, purchases: 0 });
  });

  it("counts only the range asked for (30 days by default)", async () => {
    const { db, insights } = await setup();
    walk(db, ["pain"], { ageDays: 1 });
    walk(db, ["pain"], { ageDays: 20 });
    walk(db, ["pain"], { ageDays: 60 });
    expect((await insights("?days=7")).json().sessions).toBe(1);
    expect((await insights()).json()).toMatchObject({ days: 30, sessions: 2 });
    expect((await insights("?days=90")).json().sessions).toBe(3);
  });

  it("an empty funnel has zeros, and every split of its graph is listed", async () => {
    const { insights } = await setup();
    expect((await insights()).json()).toMatchObject({
      sessions: 0,
      nodes: {},
      edges: [],
      splits: { test: {} },
    });
  });

  it("400 for another range, 404 for an unknown funnel, 403 for a non-admin", async () => {
    const { app, insights } = await setup();
    expect((await insights("?days=14")).statusCode).toBe(400);
    expect(
      (await app.inject({ method: "GET", url: "/v1/admin/funnels/nope/insights", headers: ADMIN }))
        .statusCode,
    ).toBe(404);
    expect((await insights("", NOT_ADMIN)).statusCode).toBe(403);
  });

  it("503 until the migration that adds the hops table has run", async () => {
    const { db, insights } = await setup();
    db.missingHopsTable = true;
    expect((await insights()).statusCode).toBe(503);
  });
});
