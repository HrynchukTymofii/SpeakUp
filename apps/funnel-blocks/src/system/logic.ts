/**
 * What the loader and the paywall work out from the visitor's answers. Ported from
 * apps/funnel/src/funnels/v1/logic.ts and page.ts, reading the block definition's answer keys
 * (kebab-case: question keys must match /^[a-z0-9-]+$/) instead of v1's state. Pure: no React, no DOM.
 */
import type { FunnelSessionAnswers } from "@speakup/shared";
import { fill } from "@/components/ui/Rich";
import type { PricePlan } from "@/services/types";
import { GOAL_PHRASE, LOADER_COPY, MOMENT_PHRASE, VOICE_GOAL, type Archetype } from "./copy";

/** The answer keys these screens read. The Unmuted v1 block definition asks its questions under them. */
export const KEYS = {
  situation: "situation",
  bigMoment: "big-moment",
  momentDate: "moment-date",
  minutes: "minutes-per-day",
  voiceNow: "voice-now",
  voiceGoal: "voice-goal",
  fillers: "q-fillers",
  repeat: "q-repeat",
  writeVsTalk: "q-write-vs-talk",
  groupStyle: "group-style",
  talkedOver: "talked-over",
  quietCount: "quiet-count",
  difficulties: "difficulties",
} as const;

type Answers = FunnelSessionAnswers;

/** One answer as text (a single choice); undefined for none or another shape. */
export const one = (a: Answers, key: string): string | undefined => {
  const v = a[key];
  return typeof v === "string" ? v : undefined;
};

/** One answer as a list (a multi choice); empty for none. */
const many = (a: Answers, key: string): string[] => {
  const v = a[key];
  return Array.isArray(v) ? v : typeof v === "string" ? [v] : [];
};

/* ---------- Dates (same as v1 and the quiz: noon, so DST never moves a day) ---------- */

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function today(now = new Date()): Date {
  const d = new Date(now);
  d.setHours(12, 0, 0, 0);
  return d;
}

function parseIso(s: string): Date {
  const [y, m, d] = s.split("-").map(Number);
  return new Date(y, m - 1, d, 12);
}

export const fmt = (d: Date): string => `${MONTHS[d.getMonth()]} ${d.getDate()}`;

/** The big moment's date, or null without one (or when it's already passed). */
export function momentDate(a: Answers, now = new Date()): Date | null {
  const moment = one(a, KEYS.bigMoment);
  const date = one(a, KEYS.momentDate);
  if (!moment || moment === "none" || !date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
  const d = parseIso(date);
  return d > today(now) ? d : null;
}

/* ---------- Loader ---------- */

/** The loader's three checklist lines for these answers. */
export function loaderSteps(a: Answers, now = new Date()): string[] {
  const L = LOADER_COPY;
  const md = momentDate(a, now);
  return [
    L.steps[0],
    fill(L.steps[1], { goal: GOAL_PHRASE[one(a, KEYS.situation) ?? ""] ?? "you" }),
    md
      ? fill(L.steps[2], {
          moment: MOMENT_PHRASE[one(a, KEYS.bigMoment) ?? ""] ?? "moment",
          date: fmt(md),
        })
      : L.stepNoMoment,
  ];
}

/* ---------- Profile ---------- */

const ORDERED: Archetype[] = ["rusher", "quiet_expert", "over_explainer", "mumbler", "monotone"];

/** The plan's archetype: points from the answers that point at each habit. Ties go to the earlier one. */
export function archetype(a: Answers): Archetype {
  const s: Record<Archetype, number> = {
    rusher: 0,
    quiet_expert: 0,
    over_explainer: 0,
    mumbler: 0,
    monotone: 0,
  };
  const add = (k: Archetype, n: number) => (s[k] += n);
  for (const v of many(a, KEYS.voiceNow)) {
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
  if (one(a, KEYS.fillers) === "yes") {
    add("rusher", 1);
    add("over_explainer", 1);
  }
  if (one(a, KEYS.repeat) === "yes") add("mumbler", 2);
  const writeVsTalk = one(a, KEYS.writeVsTalk);
  if (writeVsTalk === "me") {
    add("quiet_expert", 1);
    add("over_explainer", 1);
  }
  if (writeVsTalk === "sometimes") add("over_explainer", 1);
  const group = one(a, KEYS.groupStyle);
  if (group === "talk") {
    add("over_explainer", 2);
    add("rusher", 1);
  }
  if (group === "listen") add("quiet_expert", 2);
  const talkedOver = one(a, KEYS.talkedOver);
  if (talkedOver === "stop" || talkedOver === "give") add("quiet_expert", 2);
  if (talkedOver === "louder") add("rusher", 1);
  const quiet = one(a, KEYS.quietCount);
  if (quiet === "4-10") add("quiet_expert", 1);
  if (quiet === "lots") add("quiet_expert", 2);
  if (one(a, KEYS.situation) === "english") add("mumbler", 1);
  for (const d of many(a, KEYS.difficulties)) {
    if (d === "fast") add("rusher", 1);
    if (d === "nervous") add("quiet_expert", 1);
    if (d === "pronunciation" || d === "fluent") add("mumbler", 1);
    if (d === "clearly" || d === "train") add("over_explainer", 1);
  }
  for (const v of many(a, KEYS.voiceGoal)) {
    if (v === "interesting" || v === "convincing") add("monotone", 1);
    if (v === "calm" || v === "relaxed") add("rusher", 1);
    if (v === "strong" || v === "confident") add("quiet_expert", 1);
    if (v === "clear") add("mumbler", 1);
  }
  return ORDERED.reduce((best, k) => (s[k] > s[best] ? k : best), ORDERED[0]);
}

/** The voice goals as one line ("Calm & Confident"); "Clear" without any. */
export function focusLabel(a: Answers): string {
  const goals = many(a, KEYS.voiceGoal);
  return goals.length ? goals.map((g) => VOICE_GOAL[g] ?? g).join(" & ") : "Clear";
}

/* ---------- Paywall ---------- */

/** The paywall's discount timer. */
export const TIMER_MS = 10 * 60 * 1000;

/** Discount prices until the timer ends; then the real full price (spec: "This must be real, not fake"). */
export function priced(plans: PricePlan[], expired: boolean): PricePlan[] {
  return expired
    ? plans.map((x) =>
        x.strikeAmount
          ? {
              ...x,
              introAmount: x.strikeAmount,
              perDay: Math.round((x.perDay * x.strikeAmount) / x.introAmount),
              strikeAmount: null,
            }
          : x,
      )
    : plans;
}

export const mmss = (ms: number): string => {
  const s = Math.ceil(ms / 1000);
  return `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
};

/** Scroll (px) after which the paywall timer slides in: a few px of rubber-band bounce don't count. */
const TIMER_AFTER = 12;

/** The paywall timer stays out of the way at the top and appears once the visitor starts scrolling. */
export function timerShown(scrollY: number): boolean {
  return scrollY > TIMER_AFTER;
}
