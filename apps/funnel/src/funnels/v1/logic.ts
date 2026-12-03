/**
 * Unmuted v1 funnel logic: path, skips, dates, profile, plan. Pure: no React, no DOM, relative imports only.
 * Date helpers are shared with the quiz so both funnels count days the same way.
 */
import { addDays, iso, today } from "../../lib/quiz/logic.ts";
import {
  COPY,
  DATING_OPTION,
  ORDER,
  SCIENCE_QUOTES,
  SCREEN,
  SITUATIONS,
  VOICE_GOAL,
} from "./content.ts";
import type { Answers, Archetype, Flags, Option, ScreenId } from "./types.ts";

const DAY = 864e5;
/** Plan length without a big moment. */
export const DEFAULT_PLAN_DAYS = 28;
/** "You showed n of 28 signs" (screen 27). */
export const SIGNS_MAX = 28;

/* ---------- Path ---------- */

/** The logo heads the first screen only; after it the header is just back, chapter title and progress. */
export function showsLogo(id: ScreenId): boolean {
  return id === ORDER[0];
}

/** Flags are unused since the voice check left the funnel; kept so A/B screens can come back. */
// eslint-disable-next-line @typescript-eslint/no-unused-vars
export function visible(id: ScreenId, a: Answers, flags: Flags): boolean {
  switch (id) {
    case "quiet_cost":
      return a.quiet_count !== "never";
    case "quiet_never":
      return a.quiet_count === "never";
    default:
      return true;
  }
}

/** The next screen to show, or null after the last one. */
export function nextId(id: ScreenId, a: Answers, f: Flags): ScreenId | null {
  for (let i = ORDER.indexOf(id) + 1; i < ORDER.length; i++) {
    if (visible(ORDER[i], a, f)) return ORDER[i];
  }
  return null;
}

/** How far into its section a screen is (0…1), for the 4-part progress bar. */
export function sectionFill(id: ScreenId, a: Answers, f: Flags): number {
  const sec = SCREEN[id].section;
  const list = ORDER.filter((x) => SCREEN[x].section === sec && visible(x, a, f));
  const i = list.indexOf(id);
  return list.length < 2 || i < 0 ? 0 : i / (list.length - 1);
}

/* ---------- Clips ---------- */

/** Every clip the funnel plays, in the order they're seen: the order they download ahead in. */
export function clipsInOrder(): string[] {
  return [
    COPY.science.video,
    COPY.personalityFit.video,
    COPY.voicePerception.video,
    COPY.leaderLine.video,
    COPY.paywall.video,
  ].filter((v): v is string => !!v);
}

/* ---------- Loader ---------- */

/** Stretches in one loader run, each easing to its own speed: enough for a few speed-ups and slow-downs. */
const LOADER_STRETCHES = 5;
/** Samples of the precomputed curve: fine enough that the pace never visibly steps between frames. */
const LOADER_SAMPLES = 400;

/**
 * Loader progress over one run, 0 → 1: sometimes slower, sometimes faster, but smooth (owner). The pace eases between
 * random target speeds (0.45–1.85, at most ~4× apart) along a cosine, so it never jumps; progress is that pace summed
 * up. A new shape each call; never goes back.
 */
export function loaderCurve(rand: () => number = Math.random): (x: number) => number {
  const n = LOADER_STRETCHES;
  const speeds = Array.from({ length: n + 1 }, () => 0.45 + 1.4 * rand());
  const pace = (t: number) => {
    const i = Math.min(n - 1, Math.floor(t * n));
    const u = t * n - i;
    return speeds[i] + (speeds[i + 1] - speeds[i]) * (0.5 - 0.5 * Math.cos(Math.PI * u));
  };
  const m = LOADER_SAMPLES;
  const sums = [0];
  for (let k = 1; k <= m; k++) sums.push(sums[k - 1] + (pace((k - 1) / m) + pace(k / m)) / 2);
  const table = sums.map((v) => v / sums[m]);
  return (x) => {
    const t = Math.min(1, Math.max(0, x)) * m;
    const k = Math.min(m - 1, Math.floor(t));
    return table[k] + (table[k + 1] - table[k]) * (t - k);
  };
}

/* ---------- What it costs ---------- */

const QUIET_PER_MONTH: Record<string, number> = { never: 0, "1-3": 2, "4-10": 7, lots: 12 };

export function quietPerYear(a: Answers): number {
  return (QUIET_PER_MONTH[a.quiet_count ?? ""] ?? 0) * 12;
}

/* ---------- Dates ---------- */

export function parseIso(s: string): Date {
  const [y, m, d] = s.split("-").map(Number);
  return new Date(y, m - 1, d, 12);
}

/** The big moment's date, or null without one. */
export function momentDate(a: Answers, now = new Date()): Date | null {
  if (!a.big_moment || a.big_moment === "none" || !a.moment_date) return null;
  const d = parseIso(a.moment_date);
  return d > today(now) ? d : null;
}

export function daysLeft(a: Answers, now = new Date()): number | null {
  const d = momentDate(a, now);
  return d ? Math.max(1, Math.round((d.getTime() - today(now).getTime()) / DAY)) : null;
}

/** Plan length by daily practice: more minutes a day, sooner there. No answer reads as 10 minutes (8 weeks). */
const WEEKS_BY_MINUTES: Record<string, number> = { "5": 12, "10": 8, "15": 6, "20": 4 };
export function planWeeks(a: Answers): number {
  return WEEKS_BY_MINUTES[a.minutes_per_day ?? ""] ?? 8;
}

/** The plan ends on the moment if there is one, else after planWeeks. */
export function planEnd(a: Answers, now = new Date()): Date {
  return momentDate(a, now) ?? addDays(today(now), planWeeks(a) * 7);
}

export function planDays(a: Answers, now = new Date()): number {
  return daysLeft(a, now) ?? planWeeks(a) * 7;
}

/** Screen 29: "By {early}: …", "By {end}: …". Early is 9 days before the end, or halfway on short plans. */
export function commitDates(a: Answers, now = new Date()): { early: Date; end: Date } {
  const end = planEnd(a, now);
  const days = planDays(a, now);
  const early = days > 10 ? addDays(end, -9) : addDays(today(now), Math.floor(days / 2));
  return { early, end };
}

export const isoToday = (now = new Date()) => iso(today(now));

/* ---------- Plan ---------- */

/**
 * Day ranges for the 4 plan blocks. The spec's example is a 13-day plan (1–3, 4–6, 7–9, 10–13); longer or shorter
 * plans scale the same split. Short plans may share days but never go backwards.
 */
export function planBlocks(days: number): [number, number][] {
  const d = Math.max(1, days);
  const out: [number, number][] = [];
  let prev = 0;
  [3, 6, 9, 13].forEach((share, i) => {
    const end = i === 3 ? d : Math.min(d, Math.max(prev + 1, Math.round((share * d) / 13)));
    const from = Math.min(prev + 1, end);
    out.push([from, end]);
    prev = end;
  });
  return out;
}

/* ---------- Profile ---------- */

const ORDERED: Archetype[] = ["rusher", "quiet_expert", "over_explainer", "mumbler", "monotone"];

/** Screen 27 archetype: points from the answers that point at each habit. Ties go to the earlier archetype. */
export function archetype(a: Answers): Archetype {
  const s: Record<Archetype, number> = {
    rusher: 0,
    quiet_expert: 0,
    over_explainer: 0,
    mumbler: 0,
    monotone: 0,
  };
  const add = (k: Archetype, n: number) => (s[k] += n);
  for (const v of a.voice_now ?? []) {
    if (v === "fast") add("rusher", 2);
    if (v === "nervous") add("rusher", 1);
    if (v === "quiet") {
      add("quiet_expert", 2);
      add("mumbler", 1);
    }
    if (v === "soft") add("mumbler", 2);
    if (v === "flat") add("monotone", 3);
    if (v === "loud") add("over_explainer", 1);
  }
  if (a.q_fillers === "yes") {
    add("rusher", 1);
    add("over_explainer", 1);
  }
  if (a.q_repeat === "yes") add("mumbler", 2);
  if (a.q_write_vs_talk === "me") {
    add("quiet_expert", 1);
    add("over_explainer", 1);
  }
  if (a.q_write_vs_talk === "sometimes") add("over_explainer", 1);
  if (a.group_style === "talk") {
    add("over_explainer", 2);
    add("rusher", 1);
  }
  if (a.group_style === "listen") add("quiet_expert", 2);
  if (a.talked_over === "stop" || a.talked_over === "give") add("quiet_expert", 2);
  if (a.talked_over === "louder") add("rusher", 1);
  if (a.quiet_count === "4-10") add("quiet_expert", 1);
  if (a.quiet_count === "lots") add("quiet_expert", 2);
  if (a.situation === "english") add("mumbler", 1);
  for (const d of a.difficulties ?? []) {
    if (d === "fast") add("rusher", 1);
    if (d === "nervous") add("quiet_expert", 1);
    if (d === "pronunciation" || d === "fluent") add("mumbler", 1);
    if (d === "clearly" || d === "train") add("over_explainer", 1);
  }
  for (const v of a.voice_goal ?? []) {
    if (v === "interesting" || v === "convincing") add("monotone", 1);
    if (v === "calm" || v === "relaxed") add("rusher", 1);
    if (v === "strong" || v === "confident") add("quiet_expert", 1);
    if (v === "clear") add("mumbler", 1);
  }
  return ORDERED.reduce((best, k) => (s[k] > s[best] ? k : best), ORDERED[0]);
}

const WEAK_VOICE = new Set(["quiet", "fast", "flat", "soft", "nervous"]);
const QUIET_SIGNS: Record<string, number> = { "1-3": 1, "4-10": 2, lots: 3 };

/** "You showed n of 28 signs we look for": one per answer that points at a habit to train. */
export function signals(a: Answers): number {
  const n =
    (a.difficulties?.length ?? 0) +
    (a.q_write_vs_talk === "me" ? 1 : 0) +
    (a.q_repeat === "yes" ? 1 : 0) +
    (a.q_fillers === "yes" ? 1 : 0) +
    (["stop", "give", "louder"].includes(a.talked_over ?? "") ? 1 : 0) +
    (a.voice_now ?? []).filter((v) => WEAK_VOICE.has(v)).length +
    (QUIET_SIGNS[a.quiet_count ?? ""] ?? 0) +
    (a.group_style === "listen" ? 1 : 0) +
    (a.l_replay === "Often" ? 1 : 0);
  return Math.min(SIGNS_MAX, n);
}

/** A stable 4-digit plan number for this visitor ("Plan #UM-4821"). */
export function planNumber(sessionId: string): number {
  let h = 0;
  for (let i = 0; i < sessionId.length; i++) h = (h * 31 + sessionId.charCodeAt(i)) >>> 0;
  return 1000 + (h % 9000);
}

/* ---------- Answers ---------- */

/** Multi-select toggle; with a max, the oldest pick drops. */
export function toggle(opts: Option[], cur: string[], v: string, max?: number): string[] {
  if (cur.includes(v)) return cur.filter((x) => x !== v);
  if (!opts.some((o) => o.v === v)) return cur;
  const arr = cur.slice();
  if (max && arr.length >= max) arr.shift();
  arr.push(v);
  return arr;
}

/** A screen's options for this visitor: screen 3 adds the dating option for the chosen gender. */
export function optionsFor(id: ScreenId, a: Answers): Option[] {
  const opts = SCREEN[id].opts ?? [];
  if (id !== "situation" || !a.gender) return opts;
  const at = a.gender === "man" ? opts.findIndex((o) => o.v === "interview") + 1 : opts.length - 1;
  return [...opts.slice(0, at), DATING_OPTION[a.gender], ...opts.slice(at)];
}

const QUOTE_BY_SITUATION: Record<string, string> = {
  work: "meetings",
  presentation: "presentations",
  interview: "interview",
  new_people: "small_talk",
  casual: "small_talk",
  english: "pronunciation",
  dating: "dating",
};
const QUOTE_BY_DIFFICULTY = ["words", "fast", "pronunciation"];

/** Screen 5's quote: by the situation; for other, by the first matching difficulty; else the HBR line. */
export function scienceQuote(a: Answers): { quote: string; source: string } {
  const key =
    QUOTE_BY_SITUATION[a.situation ?? ""] ??
    (a.difficulties ?? []).find((d) => QUOTE_BY_DIFFICULTY.includes(d)) ??
    "interview";
  return SCIENCE_QUOTES[key];
}

const optLabel = (id: ScreenId, v: string | undefined) =>
  SCREEN[id].opts?.find((o) => o.v === v)?.t;

/** One cell of the plan's "What you told us" card, with a corner visual: an object, an illustration or an icon. */
export interface PlanFact {
  label: string;
  value: string;
  img?: string;
  art?: string;
  icon?: "stutter" | "trendUp" | "clock";
}

/** What the visitor told us, for the plan screen's card. Only answered items, in a fixed order. */
export function planFacts(a: Answers): PlanFact[] {
  const sit =
    a.situation === "dating" && a.gender
      ? DATING_OPTION[a.gender]
      : SITUATIONS.find((o) => o.v === a.situation);
  const hardest = (a.difficulties ?? [])
    .slice(0, 2)
    .map((d) => optLabel("difficulties", d))
    .filter(Boolean)
    // No-break space before the dot, so a line never starts with "·".
    .join("\u00a0\u00b7 ");
  const personality = SCREEN.personality.opts?.find((o) => o.v === a.personality);
  const goal = (a.voice_goal ?? [])
    .map((g) => VOICE_GOAL.find((o) => o.v === g)?.t)
    .filter(Boolean)
    .join(" & ");
  const facts: (PlanFact | false)[] = [
    !!sit && {
      label: "Situation",
      value: sit.t,
      ...(sit.img && { img: `/img/objects/${sit.img}.webp` }),
    },
    !!hardest && { label: "Hardest part", value: hardest, icon: "stutter" },
    !!personality && {
      label: "Personality",
      value: personality.t,
      ...(personality.art && { art: personality.art }),
    },
    !!goal && { label: "Goal voice", value: goal, icon: "trendUp" },
    !!a.minutes_per_day && {
      label: "Daily practice",
      value: `${a.minutes_per_day} min a day`,
      icon: "clock",
    },
  ];
  return facts.filter((f): f is PlanFact => !!f);
}
