/**
 * Quiz logic, ported 1:1 from handoff/logic/quiz-prototype-v3.1.html.
 * Path (visited screens), profile ranking, Sound Gap, habits, "what people hear", dates and plan.
 * Every function takes the answers + visited path explicitly, so it is pure and testable.
 */
import {
  EVENT,
  GOAL_LABEL,
  HABIT_SHORT,
  HEARD,
  ORDER,
  PROFILES,
  READY,
  SCREENS,
  nonNative,
  optsOf,
} from "../../content/quiz.ts";
import type { Answers, EventKind, Option, ProfileKey, ScreenId } from "./types.ts";

/** The logo heads the first screen only; after it the header is just back, chapter title and progress. */
export function showsLogo(id: ScreenId): boolean {
  return id === ORDER[0];
}

export const MONTHS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];
export const MONTHS_LONG = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];
const DAY = 864e5;

/* ---------- navigation ---------- */

export function isShown(id: ScreenId, a: Answers): boolean {
  const s = SCREENS[id].show;
  return !s || s(a);
}

/** Next visible screen after `cur`, or null at the end of the quiz (→ paywall). */
export function nextId(cur: ScreenId, a: Answers): ScreenId | null {
  for (let i = ORDER.indexOf(cur) + 1; i < ORDER.length; i++) {
    if (isShown(ORDER[i], a)) return ORDER[i];
  }
  return null;
}

/** Visible screens of a stage with the current answers (forks recalculate). */
export function stageScreens(stage: number, a: Answers): ScreenId[] {
  return ORDER.filter((id) => SCREENS[id].stage === stage && isShown(id, a));
}

/** 0..1 fill of the current stage segment. */
export function stageFill(cur: ScreenId, a: Answers): number {
  const list = stageScreens(SCREENS[cur].stage, a);
  const i = list.indexOf(cur);
  return i < 0 ? 0 : (i + 1) / list.length;
}

/* ---------- selections & scoring ---------- */

export function selected(id: ScreenId, a: Answers): Option[] {
  const v = (a as Record<string, unknown>)[id];
  if (v == null) return [];
  const arr = Array.isArray(v) ? v : [v];
  return optsOf(id, a).filter((o) => arr.includes(o.v));
}

/** Points of one option, L2 ignored for native speakers (used to rank habits). */
export function weight(o: Option, a: Answers): number {
  let w = 0;
  for (const k in o.p ?? {}) {
    if (k === "L2" && !nonNative(a)) continue;
    w += o.p![k as ProfileKey] ?? 0;
  }
  return w;
}

export type Scores = Record<ProfileKey, number>;

export function scores(a: Answers, visited: ScreenId[]): Scores {
  const sc: Scores = { QE: 0, RU: 0, SO: 0, OP: 0, L2: 0 };
  visited.forEach((id) => {
    if (!SCREENS[id].opts) return;
    selected(id, a).forEach((o) => {
      for (const k in o.p ?? {}) sc[k as ProfileKey] += o.p![k as ProfileKey] ?? 0;
    });
  });
  if (!nonNative(a)) sc.L2 = 0;
  return sc;
}

const GOAL_PREF: Record<string, ProfileKey> = {
  interview: "OP",
  presentation: "OP",
  work: "QE",
  english: "L2",
  friends: "SO",
  dates: "SO",
  confidence: "SO",
};

export interface Ranking {
  sc: Scores;
  primary: ProfileKey;
  secondary: ProfileKey | null;
}

/** Highest score wins; the goal (Q3) breaks ties; secondary shows at ≥60% of primary. */
export function ranking(a: Answers, visited: ScreenId[]): Ranking {
  const sc = scores(a, visited);
  const pref = (a.Q3 && GOAL_PREF[a.Q3]) || "QE";
  const keys = (["QE", "RU", "SO", "OP", "L2"] as ProfileKey[]).filter(
    (k) => k !== "L2" || nonNative(a),
  );
  const base = [pref, ...keys.filter((k) => k !== pref)].filter((k) => keys.includes(k));
  const order = base.slice().sort((x, y) => sc[y] - sc[x] || base.indexOf(x) - base.indexOf(y));
  const p = order[0];
  const s = order[1];
  return { sc, primary: p, secondary: sc[p] > 0 && sc[s] > 0 && sc[s] >= 0.6 * sc[p] ? s : null };
}

export const SIGNALS_MAX = 28;

export function signals(a: Answers, visited: ScreenId[]): number {
  let n = 0;
  visited.forEach((id) => {
    if (!SCREENS[id].opts) return;
    selected(id, a).forEach((o) => {
      if (o.s) n++;
    });
  });
  n += ({ never: 0, low: 1, mid: 2, high: 3 } as Record<string, number>)[a.Q19 ?? ""] ?? 0;
  if (a.L_replay === "Often") n++;
  return n;
}

export type GapLevel = "Small" | "Medium" | "Big";

export function gap(a: Answers, visited: ScreenId[]): { signals: number; level: GapLevel } {
  const n = signals(a, visited);
  return { signals: n, level: n <= 6 ? "Small" : n <= 13 ? "Medium" : "Big" };
}

export interface HabitPick {
  screen: ScreenId;
  o: Option;
}

export function habitPicks(a: Answers, visited: ScreenId[]): HabitPick[] {
  const out: HabitPick[] = [];
  (["Q16", "Q15", "Q13"] as ScreenId[]).forEach((id) => {
    if (visited.includes(id))
      selected(id, a).forEach((o) => {
        if (!o.x && o.s) out.push({ screen: id, o });
      });
  });
  return out;
}

function byWeight(picks: HabitPick[], a: Answers): HabitPick[] {
  return picks
    .map((h, i) => ({ h, i }))
    .sort((x, y) => weight(y.h.o, a) - weight(x.h.o, a) || x.i - y.i)
    .map((x) => x.h);
}

/** Top 3 habits as the prototype computes them (full option text). */
export function topHabits(a: Answers, visited: ScreenId[]): string[] {
  return byWeight(habitPicks(a, visited), a)
    .slice(0, 3)
    .map((h) => h.o.t);
}

/** Same top 3, as the short chip labels the design shows ("Practicing in your head"). */
export function topHabitChips(a: Answers, visited: ScreenId[]): string[] {
  return byWeight(habitPicks(a, visited), a)
    .slice(0, 3)
    .map((h) => HABIT_SHORT[`${h.screen}:${h.o.v}`] ?? HEARD[h.o.v]?.[0] ?? h.o.t);
}

/** Up to 3 HEARD keys, deduplicated by what people hear. */
export function heardRows(a: Answers, visited: ScreenId[]): string[] {
  const seen = new Set<string>();
  return byWeight(
    habitPicks(a, visited).filter((h) => HEARD[h.o.v]),
    a,
  )
    .map((h) => h.o.v)
    .filter((v) => {
      const k = HEARD[v][1];
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    })
    .slice(0, 3);
}

/* ---------- dates ---------- */

export function today(now = new Date()): Date {
  const d = new Date(now);
  d.setHours(12, 0, 0, 0);
  return d;
}

export function addDays(d: Date, n: number): Date {
  const x = new Date(d);
  x.setDate(x.getDate() + n);
  return x;
}

export function iso(d: Date): string {
  const z = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}`;
}

export function fmt(d: Date): string {
  return `${MONTHS[d.getMonth()]} ${d.getDate()}`;
}

export function eventKind(a: Answers): EventKind | null {
  return a.Q20 && a.Q20 !== "none" ? (a.Q20 as EventKind) : null;
}

export function eventDate(a: Answers): Date | null {
  return eventKind(a) && a.Q20a ? new Date(a.Q20a + "T12:00:00") : null;
}

export function daysUntil(a: Answers, now = new Date()): number | null {
  const e = eventDate(a);
  return e ? Math.max(1, Math.round((e.getTime() - today(now).getTime()) / DAY)) : null;
}

export type PlanType = "sprint" | "countdown" | "standard";

export function planType(a: Answers, now = new Date()): PlanType {
  const d = daysUntil(a, now);
  if (d == null) return "standard";
  if (d <= 7) return "sprint";
  if (d <= 30) return "countdown";
  return "standard";
}

/** Last day of the plan: the day before the event, or day 28. */
export function planEnd(a: Answers, now = new Date()): Date {
  const e = eventDate(a);
  return e ? addDays(e, -1) : addDays(today(now), 28);
}

/** "Interview-ready by Nov 26" → [lead, "by Nov 26"]; "Your 28-day plan" → [text, ""]. */
export function planHeadlineParts(a: Answers, now = new Date()): [string, string] {
  const pt = planType(a, now);
  const e = eventDate(a);
  const k = eventKind(a);
  if (pt !== "standard" && e && k) return [READY[k], `by ${fmt(addDays(e, -1))}`];
  return ["Your 28-day plan", ""];
}

export function planHeadline(a: Answers, now = new Date()): string {
  const [x, y] = planHeadlineParts(a, now);
  return y ? `${x} ${y}` : x;
}

export interface PlanBlock {
  when: string;
  focus: string;
}

export function planBlocks(a: Answers, visited: ScreenId[], now = new Date()): PlanBlock[] {
  const P = PROFILES[ranking(a, visited).primary];
  const pt = planType(a, now);
  if (pt === "standard") return P.focus.map((f, i) => ({ when: `Week ${i + 1}`, focus: f }));
  const D = Math.max((daysUntil(a, now) ?? 1) - 1, 1);
  const blocks: PlanBlock[] = [];
  let carry = "";
  for (let i = 0; i < 4; i++) {
    const s = Math.floor((i * D) / 4) + 1;
    const e = Math.floor(((i + 1) * D) / 4);
    if (s > e) {
      // Fewer days than blocks: merge into the previous block (prototype), or the next one if there is none yet.
      if (blocks.length) blocks[blocks.length - 1].focus += " + " + P.focus[i];
      else carry = carry ? `${carry} + ${P.focus[i]}` : P.focus[i];
      continue;
    }
    blocks.push({
      when: s === e ? `Day ${s}` : `Days ${s}–${e}`,
      focus: carry ? `${carry} + ${P.focus[i]}` : P.focus[i],
    });
    carry = "";
  }
  return blocks;
}

/** I11: two dated goals. */
export function sequenceLines(
  a: Answers,
  visited: ScreenId[],
  now = new Date(),
): { date: string; goal: string }[] {
  const P = PROFILES[ranking(a, visited).primary];
  const t = today(now);
  const end = planEnd(a, now);
  const mid = addDays(t, Math.max(1, Math.round((end.getTime() - t.getTime()) / DAY / 3)));
  return [
    { date: fmt(mid), goal: P.goals[0] },
    { date: fmt(end), goal: P.goals[1] },
  ];
}

/** Loader step labels. */
export function loaderSteps(a: Answers, visited: ScreenId[]): string[] {
  const n = habitPicks(a, visited).length;
  const e = eventDate(a);
  const k = eventKind(a);
  return [
    n ? `Checking your ${n} speaking habits` : "Checking your answers",
    `Picking practice for ${(a.Q3 && GOAL_LABEL[a.Q3]) || "you"}`,
    e && k ? `Planning around your ${EVENT[k]} on ${fmt(e)}` : "Planning your 28 days",
  ];
}

/** Tones from Q21 in pick order, e.g. ["calm", "clear"]. */
export function tones(a: Answers): string[] {
  return a.Q21 ?? [];
}

export function cap(s: string): string {
  return s ? s[0].toUpperCase() + s.slice(1) : s;
}

/** Plan "Goal": "Calm and clear", or the profile's second goal. */
export function goalLabel(a: Answers, visited: ScreenId[]): string {
  const t = tones(a);
  return t.length ? cap(t.join(" and ")) : PROFILES[ranking(a, visited).primary].goals[1];
}

/** Plan "Now": the top habit, or what people hear for the profile. */
export function nowLabel(a: Answers, visited: ScreenId[]): string {
  return topHabitChips(a, visited)[0] ?? PROFILES[ranking(a, visited).primary].hear;
}

/** First "what matters" pick (Q4), shown as the plan focus. */
export function focusLabel(a: Answers): string | null {
  return selected("Q4", a)[0]?.t ?? null;
}
