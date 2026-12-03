/**
 * Daily activity rules for the Path: how many minutes a recording earns, which local day it
 * belongs to, and the goal streak.
 *
 * These are pure functions shared by the API (which derives today's minutes and the streak from
 * stored attempts) and the web app, so both sides always agree on what "a day" and "a minute" mean.
 */
import type { Plan } from "../api/me.js";

/** The daily goals a user can pick, in minutes. */
export const DAILY_GOAL_OPTIONS = [5, 10, 15] as const;
export type DailyGoalMinutes = (typeof DAILY_GOAL_OPTIONS)[number];

/**
 * The goal used until the user picks one. Free allows 3 analyses a day (about 6 minutes), so a
 * 10-minute default would be a goal a free user can never meet.
 */
export function defaultDailyGoal(plan: Plan): DailyGoalMinutes {
  return plan === "pro" ? 10 : 5;
}

/**
 * Minutes earned by one completed recording: the recorded time rounded up to a whole minute, plus
 * one minute for preparing and reading the feedback. An unknown length earns just that one minute.
 */
export function practiceMinutes(durationMs: number | null): number {
  const recordedMs =
    durationMs !== null && Number.isFinite(durationMs) ? Math.max(0, durationMs) : 0;
  return Math.ceil(recordedMs / 60_000) + 1;
}

/** Longest time zone name we accept; real IANA names are far shorter. */
export const TIME_ZONE_MAX_LENGTH = 64;

/** True for a time zone name this runtime's `Intl` knows (e.g. "Europe/Kyiv", "UTC"). */
export function isValidTimeZone(tz: string): boolean {
  if (tz.length === 0 || tz.length > TIME_ZONE_MAX_LENGTH) return false;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

/**
 * The calendar day (`YYYY-MM-DD`) an instant falls on in a time zone.
 * Throws a `RangeError` for an unknown zone: validate with `isValidTimeZone` at the boundary.
 */
export function dayKeyInZone(date: Date, tz: string): string {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: tz,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  // Read the parts by name instead of trusting a locale's field order or separators.
  const part = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((p) => p.type === type)?.value ?? "";
  return `${part("year")}-${part("month")}-${part("day")}`;
}

/** What the activity rules need to know about a completed attempt. */
export interface ActivityAttempt {
  createdAt: Date;
  durationMs: number | null;
}

/** Practice minutes per local day (`YYYY-MM-DD` → minutes). Days without practice are absent. */
export function minutesByDay(
  attempts: readonly ActivityAttempt[],
  tz: string,
): Map<string, number> {
  // One formatter per zone would be faster, but a user has at most a few hundred attempts.
  const byDay = new Map<string, number>();
  for (const attempt of attempts) {
    const key = dayKeyInZone(attempt.createdAt, tz);
    byDay.set(key, (byDay.get(key) ?? 0) + practiceMinutes(attempt.durationMs));
  }
  return byDay;
}

/** The day before a `YYYY-MM-DD` key. Calendar arithmetic in UTC, so DST never skips a day. */
function previousDayKey(dayKey: string): string {
  const day = new Date(`${dayKey}T00:00:00Z`);
  day.setUTCDate(day.getUTCDate() - 1);
  return day.toISOString().slice(0, 10);
}

/**
 * Consecutive days at or over the goal, counting back from today. If today's goal is not met yet,
 * the count starts from yesterday: the day is not over, so a streak that reached yesterday is
 * still alive.
 */
export function goalStreak(
  minutesByDay: ReadonlyMap<string, number>,
  goal: number,
  todayKey: string,
): number {
  const met = (key: string) => (minutesByDay.get(key) ?? 0) >= goal;
  let key = met(todayKey) ? todayKey : previousDayKey(todayKey);
  let streak = 0;
  while (met(key)) {
    streak += 1;
    key = previousDayKey(key);
  }
  return streak;
}
