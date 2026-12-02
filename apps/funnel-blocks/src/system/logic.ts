/**
 * What the loader and the paywall work out from the visitor's answers. Ported from
 * apps/funnel/src/funnels/v1/logic.ts and page.ts, reading the block definition's answer keys
 * (UNMUTED_KEYS) instead of v1's state. Pure: no React, no DOM.
 */
import {
  archetype as unmutedArchetype,
  readAnswers,
  UNMUTED_KEYS,
} from "@speakup/funnel-renderer/custom";
import type { FunnelSessionAnswers } from "@speakup/shared";
import { fill } from "@/components/ui/Rich";
import type { PricePlan } from "@/services/types";
import { GOAL_PHRASE, LOADER_COPY, MOMENT_PHRASE, VOICE_GOAL, type Archetype } from "./copy";

/**
 * The answer keys these screens read: the renderer's UNMUTED_KEYS, the same keys its custom blocks
 * read and the Unmuted v1 block definition asks its questions under (one source of truth).
 */
export const KEYS = UNMUTED_KEYS;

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

/** The plan's archetype: the renderer's scoring (the plan screen names the same one). */
export function archetype(a: Answers): Archetype {
  return unmutedArchetype(readAnswers(a));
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
