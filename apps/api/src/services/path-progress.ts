import type { DbClient } from "@speakup/db";
import {
  dayKeyInZone,
  defaultDailyGoal,
  evaluateBigExercise,
  FeedbackSchema,
  goalStreak,
  minutesByDay,
  PATH_BIG_EXERCISE_SLUGS,
  PATH_UNITS,
  type BigExerciseResult,
  type PathBigExercise,
  type PathResponse,
  type Plan,
} from "@speakup/shared";

/**
 * How far back the activity query reads. The streak is counted from these attempts, so it tops
 * out at this many days; reading a user's whole history on every Path load would cost more than
 * a streak longer than a year is worth.
 */
export const ACTIVITY_WINDOW_DAYS = 400;

const DAY_MS = 24 * 60 * 60 * 1000;

export interface PathProgressInput {
  userId: string;
  /** Decides the goal while the user has not picked one. */
  plan: Plan;
  /** A time zone already checked with `isValidTimeZone`: "today" and the streak use its days. */
  tz: string;
  now?: Date;
}

/** A score as the contract wants it: a whole number from 0 to 100. */
function toScore(value: number): number {
  return Math.min(100, Math.max(0, Math.round(value)));
}

interface BigAttemptRow {
  id: string;
  createdAt: Date;
  exercise: { slug: string };
  analysis: { overallScore: number; feedback: unknown } | null;
}

/** Applies the unit's pass rule to each completed attempt and keeps the best one. */
function summarizeBigExercises(rows: readonly BigAttemptRow[]): PathBigExercise[] {
  return PATH_UNITS.map((unit) => {
    const attempts = rows.filter((row) => row.exercise.slug === unit.big.exerciseSlug);
    let passed = false;
    let best: { row: BigAttemptRow; result: BigExerciseResult } | null = null;

    for (const row of attempts) {
      // Completed without an analysis should not happen; if it does, it is a try with no score.
      if (!row.analysis) continue;
      // Stored JSON: re-validate instead of trusting it. Without valid subscores the rule falls
      // back to the overall score, the same as for analyses older than subscores.
      const feedback = FeedbackSchema.safeParse(row.analysis.feedback);
      const result = evaluateBigExercise(unit.big.rule, {
        overallScore: row.analysis.overallScore,
        subscores: feedback.success ? feedback.data.subscores : null,
      });
      // Any passing attempt counts, forever: a later, worse take never takes the pass back.
      if (result.passed) passed = true;
      // Highest score wins; on a tie the newer take, so the result does not depend on row order.
      const better =
        !best ||
        result.score > best.result.score ||
        (result.score === best.result.score && row.createdAt > best.row.createdAt);
      if (better) best = { row, result };
    }

    return {
      unit: unit.number,
      exerciseSlug: unit.big.exerciseSlug,
      passed,
      tries: attempts.length,
      best: best && {
        attemptId: best.row.id,
        score: toScore(best.result.score),
        bar: toScore(best.result.bar),
        weakestSkill: best.result.weakest?.skill ?? null,
      },
    };
  });
}

/**
 * The caller's Path progress (the body of `GET /v1/path` and `PUT /v1/path/daily-goal`), derived
 * on read from their completed attempts: there are no progress tables to keep in step.
 *
 * Only completed attempts count everywhere: a failed or unfinished recording teaches nothing.
 */
export async function buildPathProgress(
  db: DbClient,
  { userId, plan, tz, now = new Date() }: PathProgressInput,
): Promise<PathResponse> {
  const completed = { userId, status: "completed" } as const;
  const since = new Date(now.getTime() - ACTIVITY_WINDOW_DAYS * DAY_MS);

  // Independent queries → run in parallel. The user row is read fresh: the auth hook's copy may
  // come from a per-process cache, and the goal may have just been saved by another API task.
  const [user, exercises, bigAttempts, activity] = await Promise.all([
    db.user.findUnique({ where: { id: userId }, select: { dailyGoalMinutes: true } }),
    // Asked of the exercise table (an EXISTS per exercise), so the answer is one row per exercise.
    // Reading attempts with `distinct` would pull every completed attempt the user ever made:
    // Prisma dedupes `distinct` in memory, and this list has no time window.
    db.exercise.findMany({
      where: { attempts: { some: completed } },
      select: { slug: true },
    }),
    db.attempt.findMany({
      where: { ...completed, exercise: { slug: { in: [...PATH_BIG_EXERCISE_SLUGS] } } },
      select: {
        id: true,
        createdAt: true,
        exercise: { select: { slug: true } },
        analysis: { select: { overallScore: true, feedback: true } },
      },
    }),
    db.attempt.findMany({
      where: { ...completed, createdAt: { gte: since } },
      select: { createdAt: true, durationMs: true },
    }),
  ]);

  const chosenGoal = user?.dailyGoalMinutes ?? null;
  const goal = chosenGoal ?? defaultDailyGoal(plan);
  const byDay = minutesByDay(activity, tz);
  const todayKey = dayKeyInZone(now, tz);
  const todayMinutes = byDay.get(todayKey) ?? 0;

  return {
    dailyGoal: { minutes: goal, chosen: chosenGoal !== null },
    today: { minutes: todayMinutes, goalMet: todayMinutes >= goal },
    streakDays: goalStreak(byDay, goal, todayKey),
    // Sorted here so the answer is stable whatever order (or collation) the database uses.
    completedExerciseSlugs: exercises.map((exercise) => exercise.slug).sort(),
    bigExercises: summarizeBigExercises(bigAttempts),
  };
}
