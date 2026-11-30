"use client";

import { useSyncExternalStore } from "react";
import {
  PURCHASE_TTL_DAYS,
  RESUME_TTL_DAYS,
  STORAGE_KEY,
  type Variants,
} from "@/funnel/quiz/config/funnel";
import type { PlanId } from "@/funnel/quiz/services/types";
import { readCtx } from "./attribution";
import { assignVariants } from "./experiments";
import { ORDER } from "@/funnel/quiz/content/quiz";
import { iso, today } from "./quiz/logic";
import type { Answers, Ctx, ScreenId } from "./quiz/types";

/**
 * Funnel state, persisted so a reload resumes on the same screen.
 *
 * MOCK TO BE REPLACED (partly) — persistence is browser-only. Meta's in-app browsers can drop storage when the
 * user closes the webview, so answers are also sent to the backend at the email step (services.leads.saveLead)
 * and progress can be synced with services.leads.saveProgress. Keep this store as the client cache.
 */

export interface Attribution {
  /** Meta click id from the ad URL, and the derived _fbc value. */
  fbclid: string | null;
  fbc: string | null;
  /** Browser id, same format as the Pixel's _fbp cookie. */
  fbp: string | null;
  utm: Record<string, string>;
  landingUrl: string | null;
  referrer: string | null;
}

export interface Purchase {
  subscriptionId: string;
  planId: PlanId;
  amount: number;
  currency: string;
  email: string;
  at: number;
}

export type Consent = "granted" | "denied" | null;

export interface FunnelState {
  version: 2;
  /** Anonymous id for this funnel run: Pixel/CAPI external_id, lead id before email, experiment bucketing. */
  sessionId: string;
  startedAt: number;
  /** Last change; drives expiry of stale quizzes. */
  updatedAt: number;
  ctx: Ctx | null;
  answers: Answers;
  /** Screens before `cur` on the current path (back pops). */
  hist: ScreenId[];
  cur: ScreenId;
  email: string | null;
  leadId: string | null;
  marketing: boolean | null;
  /** null = not chosen yet (the paywall falls back to the default_plan experiment). */
  planId: PlanId | null;
  purchase: Purchase | null;
  attribution: Attribution;
  variants: Variants;
  /** Cookie consent for measurement (Meta + analytics). null = not asked or not answered yet. */
  consent: Consent;
}

const KEY = STORAGE_KEY;
const DAY = 864e5;

function uid(): string {
  try {
    return crypto.randomUUID();
  } catch {
    return Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
  }
}

export function emptyState(): FunnelState {
  return {
    version: 2,
    sessionId: "",
    startedAt: 0,
    updatedAt: 0,
    ctx: null,
    answers: {},
    hist: [],
    cur: "Q1",
    email: null,
    leadId: null,
    marketing: null,
    planId: null,
    purchase: null,
    attribution: { fbclid: null, fbc: null, fbp: null, utm: {}, landingUrl: null, referrer: null },
    variants: {},
    consent: null,
  };
}

/** A fresh quiz that keeps who the visitor is: id, ad click, experiments and consent. */
function restart(s: FunnelState, now: number): FunnelState {
  return {
    ...emptyState(),
    sessionId: s.sessionId,
    startedAt: now,
    updatedAt: now,
    ctx: s.ctx,
    attribution: s.attribution,
    variants: s.variants,
    consent: s.consent,
  };
}

/**
 * Applied on every load:
 *  - an unfinished quiz untouched for RESUME_TTL_DAYS starts over;
 *  - a purchase older than PURCHASE_TTL_DAYS is forgotten;
 *  - an event date that is today or past is cleared, and the user resumes on "When is it?".
 */
export function freshen(s: FunnelState, now = Date.now()): FunnelState {
  const age = (now - (s.updatedAt || s.startedAt || now)) / DAY;
  if (s.purchase) return age > PURCHASE_TTL_DAYS ? restart(s, now) : s;
  if (age > RESUME_TTL_DAYS) return restart(s, now);
  const e = s.answers.Q20a;
  if (e && e <= iso(today(new Date(now)))) {
    const answers = { ...s.answers };
    delete answers.Q20a;
    const at = s.hist.indexOf("Q20a");
    if (at >= 0) return { ...s, answers, hist: s.hist.slice(0, at), cur: "Q20a" };
    return { ...s, answers, cur: ORDER.indexOf(s.cur) > ORDER.indexOf("Q20a") ? "Q20a" : s.cur };
  }
  return s;
}

type Stored = Partial<Omit<FunnelState, "version">> & { version?: number };

function migrate(old: Stored): FunnelState {
  const base = { ...emptyState(), ...old, version: 2 as const };
  if (old.version === 1) {
    base.updatedAt = old.startedAt ?? 0;
    // v1 always stored a plan; treat its default as "not chosen" so the experiment can apply.
    if (old.planId === "w12") base.planId = null;
  }
  return base;
}

const SERVER_STATE = emptyState();
let state: FunnelState = SERVER_STATE;
let loaded = false;
const listeners = new Set<() => void>();

/** localStorage, else sessionStorage, else memory (private mode / blocked storage in some webviews). */
function storage(): Storage | null {
  for (const s of ["localStorage", "sessionStorage"] as const) {
    try {
      const st = window[s];
      st.setItem("__t", "1");
      st.removeItem("__t");
      return st;
    } catch {
      /* try next */
    }
  }
  return null;
}

let store: Storage | null | undefined;

function load(): FunnelState {
  if (loaded) return state;
  loaded = true;
  store = storage();
  try {
    const raw = store?.getItem(KEY);
    const parsed = raw ? (JSON.parse(raw) as Stored) : null;
    if (parsed && (parsed.version === 1 || parsed.version === 2)) state = migrate(parsed);
  } catch {
    /* corrupted: start fresh */
  }
  const now = Date.now();
  if (!state.sessionId) state = { ...state, sessionId: uid(), startedAt: now, updatedAt: now };
  state = freshen(state, now);
  // Ad context and forced variants from the URL win (a new ad click). Read synchronously so the first client render
  // matches what the inline boot script already put on screen.
  const ctx = readCtx();
  state = {
    ...state,
    ctx: ctx ?? state.ctx,
    variants: assignVariants(state.variants, state.sessionId, location.search),
  };
  persist();
  return state;
}

let writeTimer: ReturnType<typeof setTimeout> | null = null;
function persist() {
  // Coalesce writes: answers change on every tap; JSON + storage writes are cheap but not free on low-end phones.
  if (writeTimer) return;
  writeTimer = setTimeout(flush, 60);
}
export function flush() {
  if (writeTimer) clearTimeout(writeTimer);
  writeTimer = null;
  try {
    store?.setItem(KEY, JSON.stringify(state));
  } catch {
    /* quota / private mode */
  }
}

if (typeof window !== "undefined") {
  // Webviews get killed without warning: write on hide.
  window.addEventListener("pagehide", flush);
  document.addEventListener(
    "visibilitychange",
    () => document.visibilityState === "hidden" && flush(),
  );
}

export function getState(): FunnelState {
  return typeof window === "undefined" ? SERVER_STATE : load();
}

export function update(fn: (s: FunnelState) => FunnelState) {
  state = { ...fn(getState()), updatedAt: Date.now() };
  persist();
  listeners.forEach((l) => l());
}

export function setAnswer<K extends keyof Answers>(key: K, value: Answers[K]) {
  update((s) => ({ ...s, answers: { ...s.answers, [key]: value } }));
}

/** Clears answers and progress; keeps visitor id, attribution, experiments and consent. */
export function resetQuiz() {
  update((s) => restart(s, Date.now()));
  flush();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useFunnel(): FunnelState {
  return useSyncExternalStore(subscribe, getState, () => SERVER_STATE);
}

const noop = () => () => {};
/** false during SSR and hydration, true afterwards. */
export function useHydrated(): boolean {
  return useSyncExternalStore(
    noop,
    () => true,
    () => false,
  );
}
