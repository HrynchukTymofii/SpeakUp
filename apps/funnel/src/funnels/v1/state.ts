"use client";

import { useSyncExternalStore } from "react";
import { services } from "@/services";
import type { PlanId } from "@/services/types";
import { SCREEN } from "./content";
import { STORAGE_KEYS, type V1Funnel } from "./keys";
import { nextId } from "./logic";
import type { Answers, Flags, ScreenId } from "./types";

/**
 * v1 funnel state: its own storage key, so the two funnels never share answers. A reload resumes on the same screen;
 * an unfinished run expires after RESUME_TTL_DAYS. Navigation mirrors into browser history (one entry per screen,
 * stamped with its step) so the phone's Back works; the loader is replaced, not pushed, so Back skips it.
 */

const RESUME_TTL_DAYS = 7;
/** Screen 31's discount timer. */
export const TIMER_MS = 10 * 60 * 1000;

export interface V1State {
  version: 1;
  sessionId: string;
  updatedAt: number;
  answers: Answers;
  hist: ScreenId[];
  cur: ScreenId;
  email: string | null;
  marketing: boolean;
  planId: PlanId | null;
  /** When the paywall discount runs out (set on the first paywall view). */
  timerEndsAt: number | null;
  flags: Flags;
}

function uid(): string {
  try {
    return crypto.randomUUID();
  } catch {
    return Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
  }
}

function hash01(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0) / 0xffffffff;
}

/** Voice check A/B (spec §7, test 1): 50/50 per visitor, forced with ?voice_check=on|off. */
function voiceCheckFlag(sessionId: string, search: string): boolean {
  const forced = new URLSearchParams(search).get("voice_check");
  if (forced === "on") return true;
  if (forced === "off") return false;
  return hash01(`voice_check:${sessionId}`) < 0.5;
}

function fresh(): V1State {
  const sessionId = uid();
  return {
    version: 1,
    sessionId,
    updatedAt: Date.now(),
    answers: {},
    hist: [],
    cur: "hero",
    email: null,
    marketing: false,
    planId: null,
    timerEndsAt: null,
    flags: { voiceCheck: false },
  };
}

/** Saved progress is only resumed if every screen in it still exists (screens get removed between releases). */
export function restorable(s: { cur: string; hist: readonly string[] }): boolean {
  return [s.cur, ...s.hist].every((id) => id in SCREEN);
}

const SERVER = fresh();
let state: V1State = SERVER;
let loaded = false;
let funnel: V1Funnel = "v1";
const listeners = new Set<() => void>();

function storage(): Storage | null {
  try {
    const s = window.localStorage;
    s.setItem("__t", "1");
    s.removeItem("__t");
    return s;
  } catch {
    return null;
  }
}

function load(): V1State {
  if (loaded) return state;
  loaded = true;
  let s: V1State | null = null;
  try {
    const raw = storage()?.getItem(STORAGE_KEYS[funnel]);
    const parsed = raw ? (JSON.parse(raw) as V1State) : null;
    if (
      parsed?.version === 1 &&
      Date.now() - parsed.updatedAt < RESUME_TTL_DAYS * 864e5 &&
      restorable(parsed)
    )
      s = parsed;
  } catch {
    /* corrupted: start fresh */
  }
  s ??= fresh();
  const forced = new URLSearchParams(location.search).get("voice_check");
  if (forced || !s.updatedAt || !s.hist.length)
    s = { ...s, flags: { voiceCheck: voiceCheckFlag(s.sessionId, location.search) } };
  state = s;
  persist();
  return state;
}

function persist() {
  try {
    storage()?.setItem(STORAGE_KEYS[funnel], JSON.stringify(state));
  } catch {
    /* quota / private mode */
  }
}

/**
 * Which funnel's saved run the store holds. v1 and v2 share the screens but not the run; the page calls this before
 * reading the store. A client-side hop between the two pages keeps this module alive, so a switch reloads.
 */
export function bindV1Store(f: V1Funnel) {
  if (f === funnel) return;
  funnel = f;
  loaded = false;
  state = SERVER;
}

export const boundFunnel = (): V1Funnel => funnel;

/** Analytics event tagged with the funnel (v1/v2), so the two can be compared on the same event names. */
export function trackV1(name: string, props: Record<string, unknown> = {}) {
  services.tracking.event(name, { ...props, funnel });
}

export function getV1(): V1State {
  return typeof window === "undefined" ? SERVER : load();
}

export function updateV1(fn: (s: V1State) => V1State) {
  state = { ...fn(getV1()), updatedAt: Date.now() };
  persist();
  listeners.forEach((l) => l());
}

export function setAnswer<K extends keyof Answers>(key: K, value: Answers[K]) {
  updateV1((s) => ({ ...s, answers: { ...s.answers, [key]: value } }));
}

/** Start over, keeping the visitor id and A/B flags. */
export function restartV1() {
  updateV1((s) => ({ ...fresh(), sessionId: s.sessionId, flags: s.flags }));
}

export function useV1(): V1State {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    getV1,
    () => SERVER,
  );
}

/* ---------- Navigation ---------- */

const TRANSIENT: ScreenId[] = ["loader"];
const STAMP = "__v1";
let direction: "fwd" | "back" = "fwd";
let pushed = 0;

export const navDirection = () => direction;

const stamped = (n: number) => ({ ...(window.history.state ?? {}), [STAMP]: n });

export function go(id: ScreenId) {
  const s = getV1();
  direction = "fwd";
  if (TRANSIENT.includes(s.cur)) {
    updateV1((x) => ({ ...x, cur: id }));
    window.history.replaceState(stamped(getV1().hist.length), "");
  } else {
    updateV1((x) => ({ ...x, hist: [...x.hist, x.cur], cur: id }));
    window.history.pushState(stamped(getV1().hist.length), "");
    pushed++;
  }
  window.scrollTo(0, 0);
}

/** Next visible screen; false at the end. */
export function advance(): boolean {
  const s = getV1();
  const n = nextId(s.cur, s.answers, s.flags);
  if (!n) return false;
  go(n);
  return true;
}

function stepBack(n: number) {
  const s = getV1();
  if (!s.hist.length) return;
  const k = Math.min(n, s.hist.length);
  direction = "back";
  updateV1((x) => ({
    ...x,
    hist: x.hist.slice(0, x.hist.length - k),
    cur: x.hist[x.hist.length - k],
  }));
  window.scrollTo(0, 0);
}

export function goBack() {
  if (pushed > 0) window.history.back();
  else {
    stepBack(1);
    window.history.replaceState(stamped(getV1().hist.length), "");
  }
}

/** Mount once on the v1 page. */
export function listenV1History(): () => void {
  window.history.replaceState(stamped(getV1().hist.length), "");
  const onPop = (e: PopStateEvent) => {
    const here = getV1().hist.length;
    const to = typeof e.state?.[STAMP] === "number" ? (e.state[STAMP] as number) : here - 1;
    if (to > here) {
      // Forward after Back: we don't replay answers, so undo the browser's move.
      window.history.back();
      return;
    }
    if (to === here) return;
    pushed = Math.max(0, pushed - (here - to));
    stepBack(here - to);
  };
  window.addEventListener("popstate", onPop);
  return () => window.removeEventListener("popstate", onPop);
}
