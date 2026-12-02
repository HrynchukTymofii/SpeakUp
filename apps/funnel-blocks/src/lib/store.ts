"use client";

import { useSyncExternalStore } from "react";
import {
  PROGRESS_KEY_PREFIX,
  PURCHASE_TTL_DAYS,
  RESUME_TTL_DAYS,
  STORAGE_KEY,
  type Variants,
} from "@/config/funnel";
import type { PlanId } from "@/services/types";
import { readCtx } from "./attribution";
import { assignVariants } from "./experiments";

/**
 * Who the visitor is, persisted across reloads: id, ad attribution, experiments, consent, email and purchase.
 * A funnel's answers and path are not here: the block player keeps them under its own storage key (see
 * PROGRESS_KEY_PREFIX), so one visitor can move between funnels and keep the same id and consent.
 *
 * MOCK TO BE REPLACED (partly) — persistence is browser-only. Meta's in-app browsers can drop storage when the
 * user closes the webview, so answers are also sent to the backend at the email step (services.leads.saveLead).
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

/** Ad context from ?ctx= (see lib/attribution.ts readCtx). */
export type Ctx = NonNullable<ReturnType<typeof readCtx>>;

export interface VisitorState {
  version: 1;
  /** Anonymous id for this visitor: Pixel/CAPI external_id, lead id before email, experiment bucketing. */
  sessionId: string;
  startedAt: number;
  /** Last change; drives expiry of stale visits. */
  updatedAt: number;
  ctx: Ctx | null;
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
  /** The funnel-start event was sent this visit (it goes once, however often the opener is answered). */
  funnelStarted: boolean;
}

const DAY = 864e5;

function uid(): string {
  try {
    return crypto.randomUUID();
  } catch {
    return Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
  }
}

export function emptyState(): VisitorState {
  return {
    version: 1,
    sessionId: "",
    startedAt: 0,
    updatedAt: 0,
    ctx: null,
    email: null,
    leadId: null,
    marketing: null,
    planId: null,
    purchase: null,
    attribution: { fbclid: null, fbc: null, fbp: null, utm: {}, landingUrl: null, referrer: null },
    variants: {},
    consent: null,
    funnelStarted: false,
  };
}

/** A fresh visit that keeps who the visitor is: id, ad click, experiments and consent. */
export function restart(s: VisitorState, now: number): VisitorState {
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
 * Applied on every load: an unfinished visit untouched for RESUME_TTL_DAYS starts over; a purchase older than
 * PURCHASE_TTL_DAYS is forgotten.
 */
export function freshen(s: VisitorState, now = Date.now()): VisitorState {
  const age = (now - (s.updatedAt || s.startedAt || now)) / DAY;
  if (s.purchase) return age > PURCHASE_TTL_DAYS ? restart(s, now) : s;
  return age > RESUME_TTL_DAYS ? restart(s, now) : s;
}

/**
 * freshen, and when the visit starts over, every funnel run it saved goes too (the player would
 * otherwise resume answers of a visit that no longer exists).
 */
export function freshenVisit(
  s: VisitorState,
  now: number,
  st: Pick<Storage, "length" | "key" | "removeItem"> | null | undefined,
): VisitorState {
  const next = freshen(s, now);
  if (next !== s && st) clearProgress(st);
  return next;
}

/** Removes every funnel's saved answers and path (keys under PROGRESS_KEY_PREFIX). */
export function clearProgress(st: Pick<Storage, "length" | "key" | "removeItem">) {
  const keys: string[] = [];
  for (let i = 0; i < st.length; i++) {
    const k = st.key(i);
    if (k?.startsWith(PROGRESS_KEY_PREFIX)) keys.push(k);
  }
  keys.forEach((k) => st.removeItem(k));
}

const SERVER_STATE = emptyState();
let state: VisitorState = SERVER_STATE;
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

function load(): VisitorState {
  if (loaded) return state;
  loaded = true;
  store = storage();
  try {
    const raw = store?.getItem(STORAGE_KEY);
    const parsed = raw ? (JSON.parse(raw) as Partial<VisitorState>) : null;
    if (parsed?.version === 1) state = { ...emptyState(), ...parsed };
  } catch {
    /* corrupted: start fresh */
  }
  const now = Date.now();
  if (!state.sessionId) state = { ...state, sessionId: uid(), startedAt: now, updatedAt: now };
  state = freshenVisit(state, now, store);
  // Ad context and forced variants from the URL win (a new ad click).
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
  // Coalesce writes: state can change on every tap; JSON + storage writes are cheap but not free on low-end phones.
  if (writeTimer) return;
  writeTimer = setTimeout(flush, 60);
}
export function flush() {
  if (writeTimer) clearTimeout(writeTimer);
  writeTimer = null;
  try {
    store?.setItem(STORAGE_KEY, JSON.stringify(state));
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

export function getState(): VisitorState {
  return typeof window === "undefined" ? SERVER_STATE : load();
}

export function update(fn: (s: VisitorState) => VisitorState) {
  state = { ...fn(getState()), updatedAt: Date.now() };
  persist();
  listeners.forEach((l) => l());
}

/** Clears every funnel's progress and the visit; keeps visitor id, attribution, experiments and consent. */
export function resetFunnel() {
  update((s) => restart(s, Date.now()));
  flush();
  if (store) clearProgress(store);
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useFunnel(): VisitorState {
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
