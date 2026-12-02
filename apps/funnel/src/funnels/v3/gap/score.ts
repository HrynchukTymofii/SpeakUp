/**
 * The Gap's result: four readings (0–100, higher = more of what you mean gets heard) worked out from the answers,
 * their average, and a target. It is a reading of the answers, not a measurement of a voice, and the screens say so.
 * Pure and tested: the same answers always give the same numbers.
 */
import { num, str } from "../engine.ts";
import { minutes } from "../shared.ts";
import type { Answers } from "../types.ts";

export const READINGS = ["presence", "clarity", "pace", "composure"] as const;
export type Reading = (typeof READINGS)[number];

export const READING_COPY: Record<Reading, { name: string; what: string; drill: string }> = {
  presence: {
    name: "Presence",
    what: "Taking your share of the conversation and keeping it",
    drill: "Hold-the-floor drills: finishing your sentence when someone talks over you.",
  },
  clarity: {
    name: "Clarity",
    what: "Being understood the first time",
    drill: "Say your point first, then explain. Short drills that make it a habit.",
  },
  pace: {
    name: "Pace",
    what: "Speed and pauses when it counts",
    drill: "Pace drills with your words per minute, until slower feels natural.",
  },
  composure: {
    name: "Composure",
    what: "Sounding like yourself under pressure",
    drill: "Breathing and warm-ups that steady your voice before you speak.",
  },
};

const LOW = 22;
const HIGH = 92;
const clamp = (n: number) => Math.max(LOW, Math.min(HIGH, Math.round(n)));
const yes = (a: Answers, k: string) => a[k] === "yes";
const pick = (a: Answers, k: string, table: Record<string, number>) => table[str(a, k)] ?? 0;

export function readings(a: Answers): Record<Reading, number> {
  const share = num(a, "share", 40);
  return {
    presence: clamp(
      72 -
        (share < 20 ? 24 : share < 35 ? 12 : share > 80 ? 5 : 0) -
        pick(a, "interrupt", { stopped: 20, faded: 15, louder: 5 }) -
        (yes(a, "r_quiet") ? 12 : 0) -
        (yes(a, "r_trail") ? 6 : 0),
    ),
    clarity: clamp(
      74 -
        pick(a, "repeat", { today: 22, week: 15, month: 6 }) -
        (yes(a, "r_um") ? 10 : 0) -
        (yes(a, "r_thread") ? 9 : 0) -
        (yes(a, "r_trail") ? 6 : 0),
    ),
    pace: clamp(
      76 -
        (yes(a, "r_speed") ? 20 : 0) -
        pick(a, "went", { fast: 12 }) -
        (yes(a, "r_um") ? 6 : 0) -
        (yes(a, "r_rehearse") ? 4 : 0),
    ),
    composure: clamp(
      74 -
        pick(a, "went", { blanked: 18, dodged: 16, notme: 10, fast: 6 }) -
        pick(a, "stayed", { still: 14, days: 10, day: 5 }) -
        (yes(a, "r_rehearse") ? 8 : 0) -
        pick(a, "recorded", { avoid: 6 }),
    ),
  };
}

export function score(a: Answers): number {
  const r = readings(a);
  return Math.round(READINGS.reduce((s, k) => s + r[k], 0) / READINGS.length);
}

/** The readings from the one losing most to the strongest (ties keep READINGS' order). */
export function ranked(a: Answers): Reading[] {
  const r = readings(a);
  return [...READINGS].sort((x, y) => r[x] - r[y]);
}

/** More minutes a day, a higher target. A goal for the plan, never a promise. */
const GAIN: Record<number, number> = { 5: 16, 10: 20, 15: 23, 20: 25 };
const gain = (a: Answers) => GAIN[minutes(a)] ?? 20;

export const target = (a: Answers): number => Math.min(HIGH, score(a) + gain(a));

export function targets(a: Answers): Record<Reading, number> {
  const r = readings(a);
  const g = gain(a);
  // The weakest readings have the most room, so they get the biggest lift.
  const order = ranked(a);
  return Object.fromEntries(
    READINGS.map((k) => [k, Math.min(HIGH, r[k] + g + (order.indexOf(k) < 2 ? 4 : -4))]),
  ) as Record<Reading, number>;
}
