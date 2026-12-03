import { PATH_UNITS, PathResponseSchema, type Skill } from "@speakup/shared";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { buildTestServer, FakeDb } from "../testing/fakes.js";

const auth = { authorization: "Bearer valid:clerk_1" };
const otherAuth = { authorization: "Bearer valid:clerk_2" };

/** "Now" in every test: 3 Dec 2026, 23:30 in Kyiv and 13:30 in Los Angeles. */
const NOW = new Date("2026-12-03T21:30:00Z");

/** Unit 1's big exercise: passes when the mean of pace and pauses reaches 60. */
const BIG_SLUG = "big-introduce-yourself-take";

beforeEach(() => {
  // Only the clock: the server's timers and promises keep running for real.
  vi.useFakeTimers({ toFake: ["Date"], now: NOW });
});
afterEach(() => {
  vi.useRealTimers();
});

/** Builds a server with unit 1's big lesson seeded; the first requests provision the users. */
async function setup() {
  const db = new FakeDb();
  db.content.lessons.push({
    slug: "big-introduce-yourself",
    title: "Introduce yourself",
    order: 3,
    isFree: true,
    videoUrl: null,
    body: "## Your challenge",
    exercises: [
      {
        id: `ex_${BIG_SLUG}`,
        slug: BIG_SLUG,
        type: "free_speech",
        prompt: "Introduce yourself",
        referenceText: null,
        maxDurationSec: 75,
      },
    ],
  });
  const app = await buildTestServer({ db });
  await app.inject({ method: "GET", url: "/v1/me", headers: auth }); // user_1
  await app.inject({ method: "GET", url: "/v1/me", headers: otherAuth }); // user_2
  return { app, db };
}

let nextAttempt = 1;

/** Stores an attempt as the worker leaves it; `scores` adds an analysis with those subscores. */
function addAttempt(
  db: FakeDb,
  exerciseSlug: string,
  over: {
    userId?: string;
    status?: "completed" | "failed";
    createdAt?: Date;
    durationMs?: number | null;
    overallScore?: number;
    scores?: Partial<Record<Skill, number>>;
  } = {},
) {
  const id = `att_${nextAttempt++}`;
  const createdAt = over.createdAt ?? NOW;
  db.attempts.push({
    id,
    userId: over.userId ?? "user_1",
    funnelSessionId: null,
    exerciseId: `ex_${exerciseSlug}`,
    topic: null,
    status: over.status ?? "completed",
    audioKey: `audio/${id}.webm`,
    mimeType: "audio/webm",
    durationMs: over.durationMs === undefined ? 45_000 : over.durationMs,
    errorCode: over.status === "failed" ? "INTERNAL" : null,
    createdAt,
    updatedAt: createdAt,
  });
  if (over.scores || over.overallScore !== undefined) {
    const overallScore = over.overallScore ?? 50;
    db.analyses.set(id, {
      overallScore,
      metrics: {},
      feedback: {
        overallScore,
        summary: "A clear take.",
        strengths: ["Steady start"],
        issues: [],
        nextStep: "Try again tomorrow.",
        subscores: Object.entries(over.scores ?? {}).map(([skill, score]) => ({ skill, score })),
      },
    });
  }
  return id;
}

async function getPath(app: Awaited<ReturnType<typeof setup>>["app"], query = "", headers = auth) {
  const res = await app.inject({ method: "GET", url: `/v1/path${query}`, headers });
  expect(res.statusCode).toBe(200);
  // The contract, checked strictly: the route's serializer would only strip unknown fields.
  return PathResponseSchema.parse(res.json());
}

describe("GET /v1/path", () => {
  it("401 without a token", async () => {
    const { app } = await setup();
    const res = await app.inject({ method: "GET", url: "/v1/path" });
    expect(res.statusCode).toBe(401);
  });

  it("a new user gets the default goal, 0 minutes, streak 0, nothing passed", async () => {
    const { app, db } = await setup();
    const path = await getPath(app);
    expect(path.dailyGoal).toEqual({ minutes: 5, chosen: false });
    expect(path.today).toEqual({ minutes: 0, goalMet: false });
    expect(path.streakDays).toBe(0);
    expect(path.completedExerciseSlugs).toEqual([]);
    expect(path.bigExercises).toEqual(
      PATH_UNITS.map((unit) => ({
        unit: unit.number,
        exerciseSlug: unit.big.exerciseSlug,
        passed: false,
        tries: 0,
        best: null,
      })),
    );

    // The default follows the plan; a goal the user picked wins over it.
    db.makePro("user_1");
    expect((await getPath(app)).dailyGoal).toEqual({ minutes: 10, chosen: false });
    await db.user.update({ where: { id: "user_1" }, data: { dailyGoalMinutes: 15 } });
    expect((await getPath(app)).dailyGoal).toEqual({ minutes: 15, chosen: true });
  });

  it("completed attempts appear once in completedExerciseSlugs; failed ones don't", async () => {
    const { app, db } = await setup();
    addAttempt(db, "find-your-pace-read");
    addAttempt(db, "find-your-pace-read");
    addAttempt(db, "power-of-the-pause-read", { status: "failed" });
    addAttempt(db, "baseline");

    const path = await getPath(app);
    expect(path.completedExerciseSlugs).toEqual(["baseline", "find-your-pace-read"]);
  });

  it("completed exercises are asked of the exercise table, not read attempt by attempt", async () => {
    const { app, db } = await setup();
    // A heavy user: one exercise recorded 300 times, all older than the activity window.
    for (let i = 0; i < 300; i++) {
      addAttempt(db, "find-your-pace-read", { createdAt: new Date("2025-06-01T10:00:00Z") });
    }
    addAttempt(db, "find-your-pace-read", { userId: "user_2" });
    const exerciseQuery = vi.spyOn(db.exercise, "findMany");
    const attemptQuery = vi.spyOn(db.attempt, "findMany");

    const path = await getPath(app);
    expect(path.completedExerciseSlugs).toEqual(["find-your-pace-read"]);

    // One row per exercise comes back, however many attempts it has.
    expect(exerciseQuery).toHaveBeenCalledWith({
      where: { attempts: { some: { userId: "user_1", status: "completed" } } },
      select: { slug: true },
    });
    await expect(exerciseQuery.mock.results[0]?.value).resolves.toHaveLength(1);
    // Every attempt read is narrowed to the big exercises or to the activity window: none of
    // them pulls the user's whole history (Prisma dedupes `distinct` in memory).
    expect(attemptQuery).toHaveBeenCalledTimes(2);
    // A copy: re-running a query below goes through the spy and would grow the list it walks.
    for (const [args] of [...attemptQuery.mock.calls]) {
      expect(args).not.toHaveProperty("distinct");
      expect(args.where.exercise ?? args.where.createdAt).toBeDefined();
      await expect(db.attempt.findMany(args)).resolves.toHaveLength(0);
    }
  });

  it("a big exercise is passed at the bar and not one below, with the weakest skill", async () => {
    const { app, db } = await setup();
    // Mean of pace and pauses is 59.5 → 60 rounded: at the bar. One point less on pauses: 59.
    const below = addAttempt(db, BIG_SLUG, { scores: { pace: 68, pauses: 50, fillers: 20 } });

    let unit1 = (await getPath(app)).bigExercises[0];
    expect(unit1).toEqual({
      unit: 1,
      exerciseSlug: BIG_SLUG,
      passed: false,
      tries: 1,
      best: { attemptId: below, score: 59, bar: 60, weakestSkill: "pauses" },
    });

    const atBar = addAttempt(db, BIG_SLUG, { scores: { pace: 68, pauses: 51 } });
    // A later, worse take never takes the pass back; a failed take is not a try.
    addAttempt(db, BIG_SLUG, { scores: { pace: 30, pauses: 30 } });
    addAttempt(db, BIG_SLUG, { status: "failed" });

    unit1 = (await getPath(app)).bigExercises[0];
    expect(unit1).toEqual({
      unit: 1,
      exerciseSlug: BIG_SLUG,
      passed: true,
      tries: 3,
      best: { attemptId: atBar, score: 60, bar: 60, weakestSkill: "pauses" },
    });
  });

  it("a big exercise without the unit's subscores falls back to the overall score", async () => {
    const { app, db } = await setup();
    const id = addAttempt(db, BIG_SLUG, { overallScore: 72 });
    // Feedback that no longer matches the schema is ignored, not a 500.
    const broken = addAttempt(db, BIG_SLUG, { overallScore: 40 });
    db.analyses.set(broken, { overallScore: 40, metrics: {}, feedback: { nonsense: true } });

    expect((await getPath(app)).bigExercises[0]).toMatchObject({
      passed: true,
      tries: 2,
      best: { attemptId: id, score: 72, bar: 60, weakestSkill: null },
    });
  });

  it("today's minutes and streak follow tz", async () => {
    const { app, db } = await setup();
    await db.user.update({ where: { id: "user_1" }, data: { dailyGoalMinutes: 5 } });
    // Three 45 s takes (2 minutes each) at 23:00 Kyiv on 3 Dec = 13:00 in Los Angeles.
    for (let i = 0; i < 3; i++) {
      addAttempt(db, "find-your-pace-read", { createdAt: new Date("2026-12-03T21:00:00Z") });
    }
    // Three more at 00:30 Kyiv on 3 Dec, which is still 2 Dec (14:30) in Los Angeles.
    for (let i = 0; i < 3; i++) {
      addAttempt(db, "find-your-pace-read", { createdAt: new Date("2026-12-02T22:30:00Z") });
    }
    // A failed take earns nothing.
    addAttempt(db, "find-your-pace-read", { status: "failed" });

    const kyiv = await getPath(app, "?tz=Europe%2FKyiv");
    expect(kyiv.today).toEqual({ minutes: 12, goalMet: true });
    expect(kyiv.streakDays).toBe(1);

    const losAngeles = await getPath(app, "?tz=America%2FLos_Angeles");
    expect(losAngeles.today).toEqual({ minutes: 6, goalMet: true });
    expect(losAngeles.streakDays).toBe(2);

    // No tz = UTC, where all six takes fall on 2 and 3 Dec as in Los Angeles.
    const utc = await getPath(app);
    expect(utc.today).toEqual({ minutes: 6, goalMet: true });
    expect(utc.streakDays).toBe(2);
  });

  it("an unknown or empty time zone is counted in UTC instead of failing", async () => {
    const { app, db } = await setup();
    await db.user.update({ where: { id: "user_1" }, data: { dailyGoalMinutes: 5 } });
    // Three takes on 3 Dec and three on 2 Dec in UTC; in Kyiv all six fall on 3 Dec.
    for (const at of ["2026-12-03T21:00:00Z", "2026-12-02T22:30:00Z"]) {
      for (let i = 0; i < 3; i++) {
        addAttempt(db, "find-your-pace-read", { createdAt: new Date(at) });
      }
    }
    const utc = await getPath(app);
    expect(utc.streakDays).toBe(2);
    // Kyiv counts differently, so the answers below really are the UTC ones.
    expect((await getPath(app, "?tz=Europe%2FKyiv")).streakDays).toBe(1);

    // "Etc/Unknown" is what a browser reports when it cannot tell its zone; "Mars/Olympus" stands
    // for a zone newer than this runtime's tzdata.
    for (const query of ["?tz=Etc%2FUnknown", "?tz=Mars%2FOlympus", "?tz="]) {
      expect(await getPath(app, query)).toEqual(utc);
    }
  });

  it("400 for a time zone longer than 64 characters", async () => {
    const { app } = await setup();
    const res = await app.inject({
      method: "GET",
      url: `/v1/path?tz=${"a".repeat(65)}`,
      headers: auth,
    });
    expect(res.statusCode).toBe(400);
    expect(res.json().error.code).toBe("VALIDATION_ERROR");
  });

  it("another user's attempts are never counted", async () => {
    const { app, db } = await setup();
    addAttempt(db, "find-your-pace-read", { userId: "user_2" });
    addAttempt(db, BIG_SLUG, { userId: "user_2", scores: { pace: 90, pauses: 90 } });

    const mine = await getPath(app);
    expect(mine.completedExerciseSlugs).toEqual([]);
    expect(mine.today.minutes).toBe(0);
    expect(mine.bigExercises[0]).toMatchObject({ passed: false, tries: 0, best: null });

    const theirs = await getPath(app, "", otherAuth);
    expect(theirs.completedExerciseSlugs).toEqual([BIG_SLUG, "find-your-pace-read"]);
    expect(theirs.bigExercises[0]).toMatchObject({ passed: true, tries: 1 });
  });
});

describe("PUT /v1/path/daily-goal", () => {
  const url = "/v1/path/daily-goal";

  it("401 without a token", async () => {
    const { app, db } = await setup();
    const res = await app.inject({ method: "PUT", url, payload: { minutes: 15 } });
    expect(res.statusCode).toBe(401);
    expect(db.users.map((u) => u.dailyGoalMinutes ?? null)).toEqual([null, null]);
  });

  it("saves 15 and the next GET returns it with chosen: true", async () => {
    const { app } = await setup();
    const res = await app.inject({ method: "PUT", url, headers: auth, payload: { minutes: 15 } });
    expect(res.statusCode).toBe(200);
    // Same shape as GET /v1/path, already showing the new goal.
    expect(PathResponseSchema.parse(res.json()).dailyGoal).toEqual({ minutes: 15, chosen: true });

    expect((await getPath(app)).dailyGoal).toEqual({ minutes: 15, chosen: true });
    // Only the caller's goal changed.
    expect((await getPath(app, "", otherAuth)).dailyGoal).toEqual({ minutes: 5, chosen: false });
  });

  it("answers with today and the streak counted against the new goal, in tz", async () => {
    const { app, db } = await setup();
    // Three 45 s takes (2 minutes each) at 23:00 Kyiv on 3 Dec = 13:00 in Los Angeles,
    // and three more that fall on 3 Dec in Kyiv but on 2 Dec in Los Angeles.
    for (const at of ["2026-12-03T21:00:00Z", "2026-12-02T22:30:00Z"]) {
      for (let i = 0; i < 3; i++) {
        addAttempt(db, "find-your-pace-read", { createdAt: new Date(at) });
      }
    }

    const put = async (minutes: number, query: string) => {
      const res = await app.inject({
        method: "PUT",
        url: `${url}${query}`,
        headers: auth,
        payload: { minutes },
      });
      expect(res.statusCode).toBe(200);
      return PathResponseSchema.parse(res.json());
    };

    const kyiv = await put(10, "?tz=Europe%2FKyiv");
    expect(kyiv.today).toEqual({ minutes: 12, goalMet: true });
    expect(kyiv.streakDays).toBe(1);

    const losAngeles = await put(5, "?tz=America%2FLos_Angeles");
    expect(losAngeles.today).toEqual({ minutes: 6, goalMet: true });
    expect(losAngeles.streakDays).toBe(2);

    // A goal above the day's minutes: not met, and the streak is gone.
    const raised = await put(15, "?tz=Europe%2FKyiv");
    expect(raised.today).toEqual({ minutes: 12, goalMet: false });
    expect(raised.streakDays).toBe(0);
  });

  it("400 for 7 and for unknown fields", async () => {
    const { app, db } = await setup();
    const bodies = [{ minutes: 7 }, { minutes: 15, extra: true }, { minutes: "15" }, {}];
    for (const payload of bodies) {
      const res = await app.inject({ method: "PUT", url, headers: auth, payload });
      expect(res.statusCode).toBe(400);
      expect(res.json().error.code).toBe("VALIDATION_ERROR");
    }
    expect((await getPath(app)).dailyGoal).toEqual({ minutes: 5, chosen: false });
    expect(db.users[0]?.dailyGoalMinutes ?? null).toBeNull();
  });

  it("an unknown time zone still saves the goal, counted in UTC", async () => {
    const { app } = await setup();
    const res = await app.inject({
      method: "PUT",
      url: `${url}?tz=Mars%2FOlympus`,
      headers: auth,
      payload: { minutes: 15 },
    });
    expect(res.statusCode).toBe(200);
    const saved = PathResponseSchema.parse(res.json());
    expect(saved.dailyGoal).toEqual({ minutes: 15, chosen: true });
    expect(saved).toEqual(await getPath(app));
  });

  it("400 for a time zone longer than 64 characters, and nothing is saved", async () => {
    const { app } = await setup();
    const res = await app.inject({
      method: "PUT",
      url: `${url}?tz=${"a".repeat(65)}`,
      headers: auth,
      payload: { minutes: 15 },
    });
    expect(res.statusCode).toBe(400);
    expect(res.json().error.code).toBe("VALIDATION_ERROR");
    expect((await getPath(app)).dailyGoal).toEqual({ minutes: 5, chosen: false });
  });
});
