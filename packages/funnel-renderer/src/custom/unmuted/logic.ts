import type { FunnelSessionAnswers } from "@speakup/shared";
import {
  ARCHETYPES,
  DATING_OPTION,
  DIFFICULTIES,
  LEADERS,
  PERSONALITIES,
  SCIENCE_QUOTES,
  SITUATIONS,
  VOICE_GOAL,
  type Archetype,
} from "./content";

/**
 * What Unmuted's custom blocks work out from the answers: the science line, the quiet count, the
 * plan's dates, the speaking profile and the recap. Ported from the v1 funnel
 * (apps/funnel/src/funnels/v1/logic.ts and lib/quiz/logic.ts) so both count the same way. Pure:
 * no React, no DOM.
 */

/** The answers the Unmuted blocks read, in v1's meaning. */
export interface UnmutedAnswers {
  gender?: string;
  /** The last time speaking didn't go well. */
  situation?: string;
  /** What was hard then. */
  difficulties?: string[];
  personality?: string;
  /** The leader picked (the first one, when stored as a list). */
  roleModel?: string;
  writeVsTalk?: string;
  repeat?: string;
  fillers?: string;
  groupStyle?: string;
  talkedOver?: string;
  /** How many times last month they stayed quiet. */
  quietCount?: string;
  voiceNow?: string[];
  voiceGoal?: string[];
  /** Minutes of practice a day, as digits ("10"). */
  minutes?: string;
  /** The big moment and its date (YYYY-MM-DD): read by the app's loader; no v1 screen asks them now. */
  bigMoment?: string;
  momentDate?: string;
  /** The loader's own questions (asked by the app's loader screen). */
  replay?: string;
  warmup?: string;
  practice?: string;
}
export type UnmutedField = keyof UnmutedAnswers;
export type UnmutedKeys = Record<UnmutedField, string>;

/**
 * The question key each answer is stored under in the Unmuted block definition: v2's keys
 * (funnel-unmuted.ts) where it asks the same question, else v1's name in kebab case. A block whose
 * props name a key (`from`, `answer`, `minutesKey`, `goalKey`) reads that key instead. The one
 * source of truth for these keys: the app's system screens (loader, paywall) and the Unmuted block
 * definition import them from here, so a key can't differ between what asks and what reads.
 */
export const UNMUTED_KEYS: UnmutedKeys = {
  gender: "gender",
  situation: "situation",
  difficulties: "difficulties",
  personality: "personality",
  roleModel: "role-model",
  writeVsTalk: "write-vs-talk",
  repeat: "repeat",
  fillers: "fillers",
  groupStyle: "group-talk",
  talkedOver: "talked-over",
  quietCount: "quiet-count",
  voiceNow: "voice-now",
  voiceGoal: "voice-goal",
  minutes: "minutes",
  bigMoment: "big-moment",
  momentDate: "moment-date",
  replay: "l-replay",
  warmup: "l-warmup",
  practice: "l-practice",
};

const LIST_FIELDS = new Set<UnmutedField>(["difficulties", "voiceNow", "voiceGoal"]);

/** The session's answers in v1's meaning; `keys` overrides where a field is read from. */
export function readAnswers(
  answers: FunnelSessionAnswers,
  keys: Partial<UnmutedKeys> = {},
): UnmutedAnswers {
  const out: Record<string, string | string[]> = {};
  for (const field of Object.keys(UNMUTED_KEYS) as UnmutedField[]) {
    const key = keys[field] ?? UNMUTED_KEYS[field];
    const raw = Object.hasOwn(answers, key) ? answers[key] : undefined;
    if (raw === undefined) continue;
    const list = Array.isArray(raw) ? raw : [String(raw)];
    if (LIST_FIELDS.has(field)) out[field] = list;
    else if (list[0] !== undefined) out[field] = list[0];
  }
  return out as UnmutedAnswers;
}

/* ---------- Science quote ---------- */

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
const FALLBACK_QUOTE = { quote: "", source: "" };

/** By the situation; for "other", by the first matching difficulty; else the interview line. */
export function scienceQuote(a: UnmutedAnswers): { quote: string; source: string } {
  const key =
    QUOTE_BY_SITUATION[a.situation ?? ""] ??
    (a.difficulties ?? []).find((d) => QUOTE_BY_DIFFICULTY.includes(d)) ??
    "interview";
  return SCIENCE_QUOTES[key] ?? SCIENCE_QUOTES.interview ?? FALLBACK_QUOTE;
}

/* ---------- What it costs ---------- */

const QUIET_PER_MONTH: Record<string, number> = { never: 0, "1-3": 2, "4-10": 7, lots: 12 };

export function quietPerYear(a: UnmutedAnswers): number {
  return (QUIET_PER_MONTH[a.quietCount ?? ""] ?? 0) * 12;
}

/* ---------- Dates ---------- */

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const MONTHS_LONG = [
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

/** Noon today, so adding days never crosses a DST edge. */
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

/** "Jan 26" (the prediction). */
export const shortDate = (d: Date) => `${MONTHS[d.getMonth()]} ${d.getDate()}`;
/** "January 26" (the commit slides). */
export const longDate = (d: Date) => `${MONTHS_LONG[d.getMonth()]} ${d.getDate()}`;

/** Plan length by daily practice: more minutes a day, sooner there. No answer reads as 10. */
const WEEKS_BY_MINUTES: Record<string, number> = { "5": 12, "10": 8, "15": 6, "20": 4 };
export function planWeeks(a: UnmutedAnswers): number {
  return WEEKS_BY_MINUTES[a.minutes ?? ""] ?? 8;
}

/**
 * The plan ends planWeeks from today. (v1 can end it on a "big moment" date, but none of its
 * screens asks for one, so the blocks leave that out.)
 */
export function planEnd(a: UnmutedAnswers, now = new Date()): Date {
  return addDays(today(now), planWeeks(a) * 7);
}

/** The commitment dates: early is 9 days before the end, or halfway on short plans. */
export function commitDates(a: UnmutedAnswers, now = new Date()): { early: Date; end: Date } {
  const end = planEnd(a, now);
  const days = planWeeks(a) * 7;
  const early = days > 10 ? addDays(end, -9) : addDays(today(now), Math.floor(days / 2));
  return { early, end };
}

/**
 * The date each commit slide's `{{date}}` reads (undefined for slides without one): the first
 * dated slide gets the early date, the last the plan end, any between are spread evenly; a single
 * dated slide gets the end.
 */
export function datedSlides(
  slides: readonly string[],
  a: UnmutedAnswers,
  now = new Date(),
): (string | undefined)[] {
  const { early, end } = commitDates(a, now);
  const dated = slides.flatMap((s, i) => (s.includes("{{date}}") ? [i] : []));
  const span = Math.round((end.getTime() - early.getTime()) / 864e5);
  return slides.map((_, i) => {
    const at = dated.indexOf(i);
    if (at < 0) return undefined;
    if (dated.length === 1) return longDate(end);
    return longDate(addDays(early, Math.round((span * at) / (dated.length - 1))));
  });
}

/* ---------- Profile ---------- */

const ORDERED: Archetype[] = ["rusher", "quiet_expert", "over_explainer", "mumbler", "monotone"];

/** Points from the answers that point at each habit. Ties go to the earlier archetype. */
export function archetype(a: UnmutedAnswers): Archetype {
  const s: Record<Archetype, number> = {
    rusher: 0,
    quiet_expert: 0,
    over_explainer: 0,
    mumbler: 0,
    monotone: 0,
  };
  const add = (k: Archetype, n: number) => (s[k] += n);
  for (const v of a.voiceNow ?? []) {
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
  if (a.fillers === "yes") {
    add("rusher", 1);
    add("over_explainer", 1);
  }
  if (a.repeat === "yes") add("mumbler", 2);
  if (a.writeVsTalk === "me") {
    add("quiet_expert", 1);
    add("over_explainer", 1);
  }
  if (a.writeVsTalk === "sometimes") add("over_explainer", 1);
  if (a.groupStyle === "talk") {
    add("over_explainer", 2);
    add("rusher", 1);
  }
  if (a.groupStyle === "listen") add("quiet_expert", 2);
  if (a.talkedOver === "stop" || a.talkedOver === "give") add("quiet_expert", 2);
  if (a.talkedOver === "louder") add("rusher", 1);
  if (a.quietCount === "4-10") add("quiet_expert", 1);
  if (a.quietCount === "lots") add("quiet_expert", 2);
  if (a.situation === "english") add("mumbler", 1);
  for (const d of a.difficulties ?? []) {
    if (d === "fast") add("rusher", 1);
    if (d === "nervous") add("quiet_expert", 1);
    if (d === "pronunciation" || d === "fluent") add("mumbler", 1);
    if (d === "clearly" || d === "train") add("over_explainer", 1);
  }
  for (const v of a.voiceGoal ?? []) {
    if (v === "interesting" || v === "convincing") add("monotone", 1);
    if (v === "calm" || v === "relaxed") add("rusher", 1);
    if (v === "strong" || v === "confident") add("quiet_expert", 1);
    if (v === "clear") add("mumbler", 1);
  }
  return ORDERED.reduce((best, k) => (s[k] > s[best] ? k : best), "rusher");
}

export const profileOf = (a: UnmutedAnswers) => ARCHETYPES[archetype(a)];

/* ---------- Plan recap ---------- */

/** One cell of the plan's "What you told us" card, with a corner visual. */
export interface PlanFact {
  label: string;
  value: string;
  img?: string;
  art?: string;
  photo?: string;
  icon?: "stutter" | "trendUp" | "clock";
}

const isGender = (g: string | undefined): g is "man" | "woman" => g === "man" || g === "woman";

/** What the visitor told us: only answered items, in a fixed order. */
export function planFacts(a: UnmutedAnswers): PlanFact[] {
  const sit =
    a.situation === "dating" && isGender(a.gender)
      ? DATING_OPTION[a.gender]
      : SITUATIONS.find((o) => o.v === a.situation);
  const hardest = (a.difficulties ?? [])
    .slice(0, 2)
    .map((d) => DIFFICULTIES.find((o) => o.v === d)?.t)
    .filter(Boolean)
    // No-break space before the dot, so a line never starts with "·".
    .join(" · ");
  const leader = LEADERS.find((l) => l.v === a.roleModel);
  const personality = PERSONALITIES.find((o) => o.v === a.personality);
  const goal = (a.voiceGoal ?? [])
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
    !!leader && { label: "Inspired by", value: leader.name, photo: leader.img },
    !!goal && { label: "Goal voice", value: goal, icon: "trendUp" },
    !!a.minutes && { label: "Daily practice", value: `${a.minutes} min a day`, icon: "clock" },
  ];
  return facts.filter((f): f is PlanFact => !!f);
}

/** The plan chart's axis: Week 1, a third, two thirds, the last week (no repeats). */
export function planAxisWeeks(weeks: number): number[] {
  return [...new Set([1, Math.round(weeks / 3), Math.round((2 * weeks) / 3), weeks])].filter(
    (n) => n >= 1,
  );
}
