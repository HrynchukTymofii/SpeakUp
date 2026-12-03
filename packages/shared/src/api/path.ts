import { z } from "zod";
import { SkillSchema } from "../analysis.js";
import { DAILY_GOAL_OPTIONS, TIME_ZONE_MAX_LENGTH } from "../path/activity.js";
import { SlugSchema } from "./courses.js";

/**
 * GET /v1/path query. `tz` is the browser's IANA time zone: "today" and the streak are counted in
 * the user's local days. Only the length is bounded here; the route checks the name with
 * `isValidTimeZone`, and uses UTC when it is absent or not a zone the server knows.
 */
export const PathQuerySchema = z.object({
  tz: z.string().max(TIME_ZONE_MAX_LENGTH).optional(),
});
export type PathQuery = z.infer<typeof PathQuerySchema>;

/** A user's standing on one unit's big exercise. */
export const PathBigExerciseSchema = z.object({
  /** Unit number, 1-8. */
  unit: z.number().int().positive(),
  exerciseSlug: SlugSchema,
  /** True once any attempt reached the bar; a pass is never taken back by a later attempt. */
  passed: z.boolean(),
  /** Completed attempts on this exercise. */
  tries: z.number().int().nonnegative(),
  /** The highest-scoring attempt. Null until the first completed attempt. */
  best: z
    .object({
      attemptId: z.string(),
      score: z.number().int().min(0).max(100),
      bar: z.number().int().min(0).max(100),
      weakestSkill: SkillSchema.nullable(),
    })
    .nullable(),
});
export type PathBigExercise = z.infer<typeof PathBigExerciseSchema>;

/**
 * GET /v1/path response (and PUT /v1/path/daily-goal): the caller's Path progress, derived on
 * read from their stored attempts.
 */
export const PathResponseSchema = z.object({
  dailyGoal: z.object({
    minutes: z.number().int().positive(),
    /** False while the plan's default goal is in use because the user has not picked one. */
    chosen: z.boolean(),
  }),
  today: z.object({
    minutes: z.number().int().nonnegative(),
    goalMet: z.boolean(),
  }),
  streakDays: z.number().int().nonnegative(),
  /** Every exercise the user has completed at least once, each slug once. */
  completedExerciseSlugs: z.array(SlugSchema),
  /** One entry per unit, in unit order. */
  bigExercises: z.array(PathBigExerciseSchema),
});
export type PathResponse = z.infer<typeof PathResponseSchema>;

/** PUT /v1/path/daily-goal body. `strictObject` rejects unknown fields (SPEC §9). */
export const UpdateDailyGoalBodySchema = z.strictObject({
  minutes: z.literal(DAILY_GOAL_OPTIONS),
});
export type UpdateDailyGoalBody = z.infer<typeof UpdateDailyGoalBodySchema>;
