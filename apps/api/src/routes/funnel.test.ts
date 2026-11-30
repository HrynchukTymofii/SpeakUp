import type { FunnelDefinitionV2 } from "@speakup/shared";
import { describe, expect, it } from "vitest";
import { hashGuestToken } from "../services/guest-token.js";
import {
  buildTestServer,
  FakeDb,
  FakeQueue,
  FakeRateLimiter,
  FakeStorage,
} from "../testing/fakes.js";

const userAuth = { authorization: "Bearer valid:clerk_1" };
const otherUser = { authorization: "Bearer valid:clerk_2" };
const guest = (token: string) => ({ authorization: `Guest ${token}` });

async function setup() {
  const db = new FakeDb();
  const storage = new FakeStorage();
  const queue = new FakeQueue();
  const rateLimiter = new FakeRateLimiter();
  const app = await buildTestServer({ db, storage, queue, rateLimiter });

  const newSession = async () => {
    const res = await app.inject({ method: "POST", url: "/v1/funnel/sessions" });
    return res.json().token as string;
  };
  const createAttempt = (token: string, turnstileToken = "human") =>
    app.inject({
      method: "POST",
      url: "/v1/funnel/attempts",
      headers: guest(token),
      payload: { mimeType: "audio/webm;codecs=opus", turnstileToken },
    });
  /** Create + simulate the browser's upload + submit. Returns the attempt id. */
  const recordBaseline = async (token: string) => {
    const id: string = (await createAttempt(token)).json().attempt.id;
    const key = db.attempts.find((a) => a.id === id)?.audioKey ?? "";
    storage.objects.set(key, 40_000);
    await app.inject({
      method: "POST",
      url: `/v1/funnel/attempts/${id}/submit`,
      headers: guest(token),
      payload: { durationMs: 30_000 },
    });
    return id;
  };
  const claim = (token: string, headers = userAuth) =>
    app.inject({
      method: "POST",
      url: "/v1/funnel/claim",
      headers,
      payload: { guestToken: token },
    });

  return { app, db, storage, queue, rateLimiter, newSession, createAttempt, recordBaseline, claim };
}

describe("POST /v1/funnel/sessions", () => {
  it("returns a random token and stores only its hash and a hashed IP", async () => {
    const { db, newSession } = await setup();
    const token = await newSession();
    expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/); // 32 bytes, base64url
    const [session] = db.funnelSessions;
    expect(session?.tokenHash).toBe(hashGuestToken(token));
    expect(JSON.stringify(db.funnelSessions)).not.toContain(token);
    expect(session?.ipHash).toMatch(/^[0-9a-f]{64}$/);
    expect(session?.ipHash).not.toContain("127.0.0.1");
  });

  const createSession = (app: Awaited<ReturnType<typeof setup>>["app"], payload: object) =>
    app.inject({ method: "POST", url: "/v1/funnel/sessions", payload });

  it("stores the live funnel's id, the version shown and first-touch UTM + referrer host", async () => {
    const { app, db } = await setup();
    db.funnels.push({ id: "fn_main", slug: "main", status: "live", version: 3, definition: {} });
    db.funnelVersions.push({
      funnelId: "fn_main",
      version: 2,
      definition: {},
      createdAt: new Date(),
    });
    const res = await createSession(app, {
      funnel: { slug: "main", version: 2 },
      attribution: {
        utmSource: "tiktok",
        utmMedium: "paid",
        utmCampaign: "launch",
        utmContent: "video-a",
        utmTerm: "speaking",
        referrerHost: "www.tiktok.com",
      },
    });
    expect(res.statusCode).toBe(201);
    expect(db.funnelSessions[0]).toMatchObject({
      funnelId: "fn_main",
      funnelVersion: 2, // what the guest was shown, not the current row's version
      utmSource: "tiktok",
      utmMedium: "paid",
      utmCampaign: "launch",
      utmContent: "video-a",
      utmTerm: "speaking",
      referrerHost: "www.tiktok.com",
    });
  });

  it("pins the live version when the version shown was never published", async () => {
    const { app, db } = await setup();
    db.funnels.push({ id: "fn_main", slug: "main", status: "live", version: 3, definition: {} });
    await createSession(app, { funnel: { slug: "main", version: 9 } });
    expect(db.funnelSessions[0]).toMatchObject({ funnelId: "fn_main", funnelVersion: 3 });
  });

  it("still creates a session with no body (older web builds)", async () => {
    const { app, db } = await setup();
    const res = await app.inject({ method: "POST", url: "/v1/funnel/sessions" });
    expect(res.statusCode).toBe(201);
    expect(db.funnelSessions[0]).toMatchObject({
      funnelId: null,
      funnelVersion: null,
      utmSource: null,
      referrerHost: null,
    });
  });

  it("unknown or draft slug → session without funnelId", async () => {
    const { app, db } = await setup();
    db.funnels.push({ id: "fn_x", slug: "spring", status: "draft", version: 1, definition: {} });
    for (const slug of ["spring", "nope"]) {
      const res = await createSession(app, {
        funnel: { slug, version: 1 },
        attribution: { utmSource: "google" },
      });
      expect(res.statusCode).toBe(201);
    }
    for (const session of db.funnelSessions) {
      expect(session).toMatchObject({ funnelId: null, funnelVersion: null, utmSource: "google" });
    }
  });

  it("400 on unknown body keys", async () => {
    const { app, db } = await setup();
    const unknownKey = await createSession(app, { attribution: {}, campaign: "x" });
    expect(unknownKey.statusCode).toBe(400);
    expect(db.funnelSessions).toHaveLength(0);
  });

  it("bad attribution never blocks the session: NUL stripped, invalid fields dropped", async () => {
    // e.g. /start?utm_source=%00x — Postgres rejects NUL in text, and attribution is first-touch,
    // so a rejected value would fail every retry and the visitor could never record.
    const { app, db } = await setup();
    const res = await createSession(app, {
      attribution: {
        utmSource: "\u0000x",
        utmMedium: "\u0000",
        utmCampaign: "a".repeat(201),
        referrerHost: "https://www.google.com/search?q=x",
      },
    });
    expect(res.statusCode).toBe(201);
    expect(db.funnelSessions[0]).toMatchObject({
      utmSource: "x",
      utmMedium: null,
      utmCampaign: null,
      referrerHost: null,
    });
  });
});

describe("PUT /v1/funnel/sessions/current/email", () => {
  const put = (app: Awaited<ReturnType<typeof setup>>["app"], token: string, payload: object) =>
    app.inject({
      method: "PUT",
      url: "/v1/funnel/sessions/current/email",
      headers: guest(token),
      payload,
    });

  it("stores the email, lower-cased and trimmed, with the opt-in and when it was given", async () => {
    const { app, db, newSession } = await setup();
    const token = await newSession();
    const res = await put(app, token, { email: "  Anna@Gmail.com ", marketingOptIn: true });
    expect(res.statusCode).toBe(204);
    expect(db.funnelSessions[0]).toMatchObject({
      email: "anna@gmail.com",
      marketingOptIn: true,
      emailAt: expect.any(Date),
    });
  });

  it("400 on an address that isn't one", async () => {
    const { app, newSession } = await setup();
    const token = await newSession();
    expect((await put(app, token, { email: "anna@", marketingOptIn: false })).statusCode).toBe(400);
  });

  it("401 without a guest token", async () => {
    const { app } = await setup();
    const res = await app.inject({
      method: "PUT",
      url: "/v1/funnel/sessions/current/email",
      payload: { email: "a@b.co", marketingOptIn: false },
    });
    expect(res.statusCode).toBe(401);
  });
});

describe("PATCH /v1/funnel/sessions/current", () => {
  it("merges answers and remembers the step", async () => {
    const { app, db, newSession } = await setup();
    const token = await newSession();
    const patch = (payload: object) =>
      app.inject({
        method: "PATCH",
        url: "/v1/funnel/sessions/current",
        headers: guest(token),
        payload,
      });

    expect(
      (await patch({ answers: { goal: "presentations" }, currentStep: "goal" })).statusCode,
    ).toBe(200);
    await patch({ answers: { situations: ["meetings"] }, currentStep: "situations" });
    expect(db.funnelSessions[0]).toMatchObject({
      answers: { goal: "presentations", situations: ["meetings"] },
      currentStep: "situations",
    });
  });

  it("drops values the funnel doesn't offer instead of storing them", async () => {
    const { app, db, newSession } = await setup();
    const token = await newSession();
    const res = await app.inject({
      method: "PATCH",
      url: "/v1/funnel/sessions/current",
      headers: guest(token),
      payload: { answers: { goal: "hacking" } },
    });
    expect(res.statusCode).toBe(200);
    expect(db.funnelSessions[0]?.answers).toEqual({});
  });

  it("401 without a guest token, or with a Clerk token instead", async () => {
    const { app } = await setup();
    const payload = { answers: {} };
    const url = "/v1/funnel/sessions/current";
    expect((await app.inject({ method: "PATCH", url, payload })).statusCode).toBe(401);
    expect(
      (await app.inject({ method: "PATCH", url, payload, headers: userAuth })).statusCode,
    ).toBe(401);
    expect(
      (await app.inject({ method: "PATCH", url, payload, headers: guest("made-up") })).statusCode,
    ).toBe(401);
  });
});

describe("GET /v1/funnel/exercise", () => {
  const getExercise = (app: Awaited<ReturnType<typeof setup>>["app"], token: string) =>
    app.inject({ method: "GET", url: "/v1/funnel/exercise", headers: guest(token) });

  it("without a goal: the general impromptu check, capped at 45 s", async () => {
    const { app, newSession } = await setup();
    const res = await getExercise(app, await newSession());
    expect(res.statusCode).toBe(200);
    expect(res.json().exercise).toMatchObject({ slug: "check-general", type: "free_speech" });
    expect(res.json().exercise.maxDurationSec).toBeLessThanOrEqual(45);
    expect((await app.inject({ method: "GET", url: "/v1/funnel/exercise" })).statusCode).toBe(401);
  });

  it("picks the check for the visitor's goal", async () => {
    const { app, newSession } = await setup();
    const token = await newSession();
    await app.inject({
      method: "PATCH",
      url: "/v1/funnel/sessions/current",
      headers: guest(token),
      payload: { answers: { goal: "job-interviews" } },
    });
    expect((await getExercise(app, token)).json().exercise.slug).toBe("check-job-interviews");
  });

  it("falls back to the general check when the goal has none", async () => {
    const { app, newSession } = await setup();
    const token = await newSession();
    await app.inject({
      method: "PATCH",
      url: "/v1/funnel/sessions/current",
      headers: guest(token),
      payload: { answers: { goal: "pitching" } }, // not in the test fixture
    });
    expect((await getExercise(app, token)).json().exercise.slug).toBe("check-general");
  });
});

describe("POST /v1/funnel/attempts", () => {
  it("creates the baseline attempt with a pre-signed upload in the funnel area", async () => {
    const { db, newSession, createAttempt } = await setup();
    const res = await createAttempt(await newSession());
    expect(res.statusCode).toBe(201);
    expect(res.json().upload.url).toBeTruthy();
    const [attempt] = db.attempts;
    expect(attempt).toMatchObject({ userId: null, exerciseId: "ex_check-general" });
    expect(attempt?.funnelSessionId).toBe(db.funnelSessions[0]?.id);
    expect(attempt?.audioKey).toMatch(/^recordings\/funnel\/fs_\d+\/.+\.webm$/);
  });

  it("403 when the bot check fails", async () => {
    const { newSession, createAttempt } = await setup();
    const res = await createAttempt(await newSession(), "robot");
    expect(res.statusCode).toBe(403);
    expect(res.json().error.code).toBe("BOT_CHECK_FAILED");
  });

  it("only one baseline per session: a second recording after submit is rejected", async () => {
    const { newSession, createAttempt, recordBaseline } = await setup();
    const token = await newSession();
    await recordBaseline(token);
    const res = await createAttempt(token);
    expect(res.statusCode).toBe(409);
  });

  it("a re-take before submitting replaces the attempt and doesn't count against the IP", async () => {
    const { db, rateLimiter, newSession, createAttempt } = await setup();
    const token = await newSession();
    const first = (await createAttempt(token)).json().attempt.id;
    const second = (await createAttempt(token)).json().attempt.id;
    expect(second).not.toBe(first);
    expect(db.attempts.map((a) => a.id)).toEqual([second]);
    expect([...rateLimiter.counts.values()]).toEqual([1]);
  });

  it("429 after the per-IP daily limit (3) across sessions", async () => {
    const { newSession, createAttempt } = await setup();
    for (let i = 0; i < 3; i++) {
      expect((await createAttempt(await newSession())).statusCode).toBe(201);
    }
    const res = await createAttempt(await newSession());
    expect(res.statusCode).toBe(429);
    expect(res.json().error.code).toBe("RATE_LIMITED");
  });
});

describe("submit + status (guest)", () => {
  it("submits and enqueues; status returns progress only, never the result", async () => {
    const { app, queue, newSession, recordBaseline } = await setup();
    const token = await newSession();
    const id = await recordBaseline(token);
    expect(queue.enqueued).toEqual([id]);

    const res = await app.inject({
      method: "GET",
      url: `/v1/funnel/attempts/${id}`,
      headers: guest(token),
    });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ attempt: { id, status: "queued", stage: "queued" } });
  });

  it("404 for an attempt of another session", async () => {
    const { app, newSession, recordBaseline } = await setup();
    const id = await recordBaseline(await newSession());
    const stranger = await newSession();
    const res = await app.inject({
      method: "GET",
      url: `/v1/funnel/attempts/${id}`,
      headers: guest(stranger),
    });
    expect(res.statusCode).toBe(404);
  });

  it("rejects a recording longer than 45 s", async () => {
    const { app, db, storage, newSession, createAttempt } = await setup();
    const token = await newSession();
    const id = (await createAttempt(token)).json().attempt.id;
    storage.objects.set(db.attempts[0]?.audioKey ?? "", 40_000);
    const res = await app.inject({
      method: "POST",
      url: `/v1/funnel/attempts/${id}/submit`,
      headers: guest(token),
      payload: { durationMs: 60_000 },
    });
    expect(res.statusCode).toBe(400);
  });
});

describe("POST /v1/funnel/claim", () => {
  it("moves the attempt to the user and copies the answers into onboarding", async () => {
    const { app, db, newSession, recordBaseline, claim } = await setup();
    const token = await newSession();
    await app.inject({
      method: "PATCH",
      url: "/v1/funnel/sessions/current",
      headers: guest(token),
      payload: { answers: { goal: "job-interviews", "self-rating": 2 } },
    });
    const id = await recordBaseline(token);

    const res = await claim(token);
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ attemptId: id });

    const user = db.users[0];
    expect(db.attempts[0]?.userId).toBe(user?.id);
    expect(db.funnelSessions[0]).toMatchObject({ userId: user?.id });
    expect(db.funnelSessions[0]?.claimedAt).toBeInstanceOf(Date);
    expect(user?.onboarding).toEqual({ goal: "job-interviews", "self-rating": 2 });

    // The owner can now see the attempt through the normal (signed-in) API.
    const detail = await app.inject({
      method: "GET",
      url: `/v1/attempts/${id}`,
      headers: userAuth,
    });
    expect(detail.statusCode).toBe(200);
  });

  it("is idempotent for the same user", async () => {
    const { newSession, recordBaseline, claim } = await setup();
    const token = await newSession();
    const id = await recordBaseline(token);
    await claim(token);
    const again = await claim(token);
    expect(again.statusCode).toBe(200);
    expect(again.json().attemptId).toBe(id);
  });

  it("409 when another account already claimed the session", async () => {
    const { newSession, recordBaseline, claim } = await setup();
    const token = await newSession();
    await recordBaseline(token);
    await claim(token);
    const res = await claim(token, otherUser);
    expect(res.statusCode).toBe(409);
  });

  it("works without a recording (attemptId null), 404 for an unknown token, 401 without sign-in", async () => {
    const { app, newSession, claim } = await setup();
    const token = await newSession();
    expect((await claim(token)).json()).toEqual({ attemptId: null });
    expect((await claim("unknown-token")).statusCode).toBe(404);
    const anonymous = await app.inject({
      method: "POST",
      url: "/v1/funnel/claim",
      payload: { guestToken: token },
    });
    expect(anonymous.statusCode).toBe(401);
  });

  it("a claimed session can't record another anonymous baseline", async () => {
    const { newSession, createAttempt, claim } = await setup();
    const token = await newSession();
    await claim(token);
    expect((await createAttempt(token)).statusCode).toBe(409);
  });
});

/** A v2 funnel with its own question keys: `pain` saves to goal only for "interviews". */
const SPRING_V2: FunnelDefinitionV2 = {
  version: 2,
  start: "pain",
  nodes: {
    pain: {
      template: "single_choice",
      content: {
        heading: "What's hardest?",
        options: [
          { id: "interviews", value: "interviews", label: "Job interviews" },
          { id: "small-talk", value: "small-talk", label: "Small talk" },
        ],
        question: {
          key: "pain",
          savesTo: { field: "goal", map: { interviews: "job-interviews" } },
        },
      },
    },
    exercise: { template: "recording", content: {} },
    auth: { template: "auth_gate", content: {} },
  },
  edges: [
    { from: "pain", exit: "next", to: "exercise" },
    { from: "exercise", exit: "next", to: "auth" },
  ],
};

/** The same funnel after a publish that renamed the question. */
const SPRING_V3: FunnelDefinitionV2 = {
  ...SPRING_V2,
  nodes: {
    ...SPRING_V2.nodes,
    pain: {
      template: "single_choice",
      content: {
        heading: "What's hardest?",
        options: [{ id: "calls", value: "calls", label: "Calls" }],
        question: { key: "struggle" },
      },
    },
  },
};

describe("answers per funnel version", () => {
  async function springSession() {
    const ctx = await setup();
    ctx.db.funnels.push({
      id: "fn_spring",
      slug: "spring",
      status: "live",
      version: 2,
      definition: SPRING_V2,
    });
    ctx.db.funnelVersions.push({
      funnelId: "fn_spring",
      version: 2,
      definition: SPRING_V2,
      createdAt: new Date(),
    });
    const res = await ctx.app.inject({
      method: "POST",
      url: "/v1/funnel/sessions",
      payload: { funnel: { slug: "spring", version: 2 } },
    });
    const token = res.json().token as string;
    const patch = (answers: object) =>
      ctx.app.inject({
        method: "PATCH",
        url: "/v1/funnel/sessions/current",
        headers: guest(token),
        payload: { answers },
      });
    return { ...ctx, token, patch };
  }

  it("stores the version's own questions and options, and never anything else", async () => {
    const { db, patch } = await springSession();
    expect((await patch({ pain: "interviews" })).statusCode).toBe(200);
    expect(db.funnelSessions[0]?.answers).toEqual({ pain: "interviews" });
    // An app key this funnel doesn't ask, and an option it doesn't offer: dropped, not stored.
    expect((await patch({ goal: "pitching" })).statusCode).toBe(200);
    expect((await patch({ pain: "golf" })).statusCode).toBe(200);
    expect(db.funnelSessions[0]?.answers).toEqual({ pain: "interviews" });
  });

  it("keeps the valid answers of a PATCH that also has an unknown key", async () => {
    // A client playing another version sends its whole answers object every time; the answers
    // this version knows must still be saved.
    const { db, patch } = await springSession();
    expect((await patch({ pain: "interviews", struggle: "calls" })).statusCode).toBe(200);
    expect(db.funnelSessions[0]?.answers).toEqual({ pain: "interviews" });
  });

  it("keeps validating against the version the session started on after a publish", async () => {
    const { db, patch } = await springSession();
    const funnel = db.funnels.find((f) => f.slug === "spring");
    if (funnel) Object.assign(funnel, { version: 3, definition: SPRING_V3 });
    db.funnelVersions.push({
      funnelId: "fn_spring",
      version: 3,
      definition: SPRING_V3,
      createdAt: new Date(),
    });
    expect((await patch({ pain: "small-talk" })).statusCode).toBe(200);
    await patch({ struggle: "calls" });
    expect(db.funnelSessions[0]?.answers).toEqual({ pain: "small-talk" });
  });

  it("on claim, copies only answers mapped to app fields, as app values", async () => {
    const { db, patch, token, claim } = await springSession();
    await patch({ pain: "interviews" });
    expect((await claim(token)).statusCode).toBe(200);
    expect(db.users[0]?.onboarding).toEqual({ goal: "job-interviews" });
  });

  it("an unmapped answer stays funnel data and never reaches the profile", async () => {
    const { db, patch, token, claim } = await springSession();
    await patch({ pain: "small-talk" });
    await claim(token);
    expect(db.users[0]?.onboarding).toEqual({});
  });

  it("picks the speaking check from the mapped goal", async () => {
    const { app, patch, token } = await springSession();
    await patch({ pain: "interviews" });
    const res = await app.inject({
      method: "GET",
      url: "/v1/funnel/exercise",
      headers: guest(token),
    });
    expect(res.json().exercise.slug).toBe("check-job-interviews");
  });
});

/** SPRING_V2 with an A/B split after the question: branch "a" takes everyone, "b" is paused. */
const SPLIT_V1: FunnelDefinitionV2 = {
  ...SPRING_V2,
  nodes: {
    ...SPRING_V2.nodes,
    test: {
      template: "split",
      content: {
        branches: [
          { id: "a", label: "Copy A", weight: 100 },
          { id: "b", label: "Copy B", weight: 0 },
        ],
      },
    },
  },
  edges: [
    { from: "pain", exit: "next", to: "test" },
    { from: "test", exit: "a", to: "exercise" },
    { from: "test", exit: "b", to: "exercise" },
    { from: "exercise", exit: "next", to: "auth" },
  ],
};

describe("A/B split draws", () => {
  async function splitSession(definition: FunnelDefinitionV2 = SPLIT_V1) {
    const ctx = await setup();
    ctx.db.funnels.push({ id: "fn_ab", slug: "ab", status: "live", version: 1, definition });
    ctx.db.funnelVersions.push({
      funnelId: "fn_ab",
      version: 1,
      definition,
      createdAt: new Date(),
    });
    const res = await ctx.app.inject({
      method: "POST",
      url: "/v1/funnel/sessions",
      payload: { funnel: { slug: "ab", version: 1 } },
    });
    const token = res.json().token as string;
    const patch = () =>
      ctx.app.inject({
        method: "PATCH",
        url: "/v1/funnel/sessions/current",
        headers: guest(token),
        payload: { answers: {} },
      });
    return { ...ctx, res, token, patch };
  }

  it("draws every split when the session starts, stores it and returns it with the token", async () => {
    const { db, res } = await splitSession();
    expect(res.statusCode).toBe(201);
    expect(res.json().splits).toEqual({ test: "a" });
    expect(db.funnelSessions[0]?.splits).toEqual({ test: "a" });
  });

  it("draws nothing for a funnel without splits (and leaves the column alone)", async () => {
    const { db, res } = await splitSession(SPRING_V2);
    expect(res.json().splits).toEqual({});
    expect(db.funnelSessions[0]?.splitsWritten).toBe(false);
  });

  it("answers each PATCH with the draws; a session without one gets it then, once", async () => {
    const { db, patch } = await splitSession();
    const session = db.funnelSessions[0];
    if (!session) throw new Error("no session");
    session.splits = {}; // e.g. created before the draw could be stored
    const res = await patch();
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ splits: { test: "a" } });
    expect(session.splits).toEqual({ test: "a" });
  });

  it("keeps a draw for good, even after its branch is paused", async () => {
    const { db, patch } = await splitSession();
    const session = db.funnelSessions[0];
    if (!session) throw new Error("no session");
    session.splits = { test: "b" };
    expect((await patch()).json()).toEqual({ splits: { test: "b" } });
    expect(session.splits).toEqual({ test: "b" });
  });

  /** SPLIT_V1 with a second split after branch "a": "x" takes everyone. */
  const TWO_SPLITS: FunnelDefinitionV2 = {
    ...SPLIT_V1,
    nodes: {
      ...SPLIT_V1.nodes,
      again: {
        template: "split",
        content: {
          branches: [
            { id: "x", label: "X", weight: 100 },
            { id: "y", label: "Y", weight: 0 },
          ],
        },
      },
    },
    edges: [
      ...SPLIT_V1.edges.filter((e) => !(e.from === "test" && e.exit === "a")),
      { from: "test", exit: "a", to: "again" },
      { from: "again", exit: "x", to: "exercise" },
      { from: "again", exit: "y", to: "exercise" },
    ],
  };

  it("doesn't write the draws again on a save that draws nothing new (whatever the key order)", async () => {
    const { db, patch } = await splitSession(TWO_SPLITS);
    const session = db.funnelSessions[0];
    if (!session) throw new Error("no session");
    session.splits = { again: "x", test: "a" };
    session.splitsWritten = false;
    expect((await patch()).json()).toEqual({ splits: { test: "a", again: "x" } });
    expect(session.splitsWritten).toBe(false);
  });

  it("keeps a draw stored meanwhile by another save instead of overwriting it", async () => {
    const { db, patch } = await splitSession();
    const session = db.funnelSessions[0];
    if (!session) throw new Error("no session");
    session.splits = {};
    // Another PATCH draws "b" between this one's read and its write.
    db.beforeSplitsWrite = () => {
      session.splits = { test: "b" };
    };
    expect((await patch()).json()).toEqual({ splits: { test: "b" } });
    expect(session.splits).toEqual({ test: "b" });
  });

  it("an unlinked session (older build, test run) has no draws", async () => {
    const { app, newSession } = await setup();
    const token = await newSession();
    const res = await app.inject({
      method: "PATCH",
      url: "/v1/funnel/sessions/current",
      headers: guest(token),
      payload: { answers: {} },
    });
    expect(res.json()).toEqual({ splits: {} });
  });
});

describe("hops (wires walked) with the session PATCH", () => {
  async function hopSession() {
    const ctx = await setup();
    ctx.db.funnels.push({
      id: "fn_ab",
      slug: "ab",
      status: "live",
      version: 1,
      definition: SPLIT_V1,
    });
    ctx.db.funnelVersions.push({
      funnelId: "fn_ab",
      version: 1,
      definition: SPLIT_V1,
      createdAt: new Date(),
    });
    const res = await ctx.app.inject({
      method: "POST",
      url: "/v1/funnel/sessions",
      payload: { funnel: { slug: "ab", version: 1 } },
    });
    const token = res.json().token as string;
    const patch = (hops: unknown) =>
      ctx.app.inject({
        method: "PATCH",
        url: "/v1/funnel/sessions/current",
        headers: guest(token),
        payload: { answers: { pain: "interviews" }, hops },
      });
    return { ...ctx, token, patch };
  }

  const start = { from: null, exit: null, to: "pain" };
  const intoSplit = { from: "pain", exit: "next", to: "test" };
  const outOfSplit = { from: "test", exit: "a", to: "exercise" };

  it("stores each wire of the version's graph once per session, the start as from/exit ''", async () => {
    const { db, patch } = await hopSession();
    expect((await patch([start])).statusCode).toBe(200);
    expect((await patch([start, intoSplit, outOfSplit])).statusCode).toBe(200);
    const sessionId = db.funnelSessions[0]?.id;
    expect(db.funnelHops.map(({ from, exit, to }) => ({ from, exit, to }))).toEqual([
      { from: "", exit: "", to: "pain" },
      { from: "pain", exit: "next", to: "test" },
      { from: "test", exit: "a", to: "exercise" },
    ]);
    expect(db.funnelHops.every((h) => h.sessionId === sessionId && h.visitId === sessionId)).toBe(
      true,
    );
    expect(db.funnelHops.every((h) => h.funnelId === "fn_ab" && h.funnelVersion === 1)).toBe(true);
  });

  it("drops hops that aren't wires of the session's version, and keeps the rest", async () => {
    const { db, patch } = await hopSession();
    const res = await patch([
      { from: null, exit: null, to: "exercise" }, // not the start
      { from: "pain", exit: "next", to: "auth" }, // no such wire
      { from: "test", exit: "c", to: "exercise" }, // no such exit
      outOfSplit,
    ]);
    expect(res.statusCode).toBe(200);
    expect(db.funnelHops.map((h) => h.to)).toEqual(["exercise"]);
  });

  it("drops a hop out of a split through a branch the session didn't draw", async () => {
    const { db, patch } = await hopSession();
    expect(db.funnelSessions[0]?.splits).toEqual({ test: "a" });
    await patch([intoSplit, { from: "test", exit: "b", to: "exercise" }, outOfSplit]);
    expect(db.funnelHops.map(({ from, exit }) => `${from}:${exit}`)).toEqual([
      "pain:next",
      "test:a",
    ]);
  });

  it("never fails the PATCH when hops can't be stored (best effort)", async () => {
    const { db, patch } = await hopSession();
    db.failHopInserts = true;
    expect((await patch([start])).statusCode).toBe(200);
    expect(db.funnelSessions[0]?.answers).toEqual({ pain: "interviews" });
    expect(db.funnelHops).toEqual([]);
  });

  it("stores no hops for a session not linked to a funnel (older builds, test runs)", async () => {
    const { app, db, newSession } = await setup();
    const token = await newSession();
    await app.inject({
      method: "PATCH",
      url: "/v1/funnel/sessions/current",
      headers: guest(token),
      payload: { answers: {}, hops: [{ from: null, exit: null, to: "goal" }] },
    });
    expect(db.funnelHops).toEqual([]);
  });

  it("refuses more than 20 hops in one PATCH", async () => {
    const { patch } = await hopSession();
    expect((await patch(Array.from({ length: 21 }, () => start))).statusCode).toBe(400);
  });
});
