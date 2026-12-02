"use client";

import { useSyncExternalStore } from "react";
import { services } from "@/services";
import type { PlanId } from "@/services/types";
import { firstId, nextId } from "./engine";
import { GAP } from "./gap/flow";
import { V3_STORAGE_KEYS } from "./keys";
import { MOMENT } from "./moment/flow";
import type { Answer, Answers, FunnelDef, V3Funnel } from "./types";

/**
 * v3 funnel state, the same way v1 keeps its own (v1/state.ts): one saved run per funnel in localStorage, resumed
 * on reload and dropped after RESUME_TTL_DAYS; one browser-history entry per screen so the phone's Back works; the
 * loader is replaced, not pushed, so Back skips it.
 */

export const DEFS: Record<V3Funnel, FunnelDef> = { "v3-moment": MOMENT, "v3-gap": GAP };

const RESUME_TTL_DAYS = 7;

export interface V3State {
  version: 1;
  sessionId: string;
  updatedAt: number;
  answers: Answers;
  /** First name; empty when skipped or not asked. */
  name: string;
  hist: string[];
  cur: string;
  email: string | null;
  planId: PlanId | null;
  /** When the paywall's intro price runs out (set on the first paywall view). */
  timerEndsAt: number | null;
}

function uid(): string {
  try {
    return crypto.randomUUID();
  } catch {
    return Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
  }
}

let funnel: V3Funnel = "v3-moment";
const fresh = (): V3State => ({
  version: 1,
  sessionId: uid(),
  updatedAt: Date.now(),
  answers: {},
  name: "",
  hist: [],
  cur: firstId(DEFS[funnel]),
  email: null,
  planId: null,
  timerEndsAt: null,
});

let server: V3State = fresh();
let state: V3State = server;
let loaded = false;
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

/** A saved run is resumed only if every screen in it still exists and it isn't stale. */
export function restorable(def: FunnelDef, s: unknown, now = Date.now()): s is V3State {
  const x = s as Partial<V3State> | null;
  if (!x || x.version !== 1 || typeof x.cur !== "string" || !Array.isArray(x.hist)) return false;
  if (typeof x.updatedAt !== "number" || now - x.updatedAt >= RESUME_TTL_DAYS * 864e5) return false;
  const ids = new Set(def.steps.map((st) => st.id));
  return [x.cur, ...x.hist].every((id) => ids.has(id));
}

function load(): V3State {
  if (loaded) return state;
  loaded = true;
  let s: V3State | null = null;
  try {
    const raw = storage()?.getItem(V3_STORAGE_KEYS[funnel]);
    const parsed: unknown = raw ? JSON.parse(raw) : null;
    if (restorable(DEFS[funnel], parsed)) s = parsed;
  } catch {
    /* corrupted: start fresh */
  }
  state = s ?? fresh();
  persist();
  return state;
}

function persist() {
  try {
    storage()?.setItem(V3_STORAGE_KEYS[funnel], JSON.stringify(state));
  } catch {
    /* quota / private mode */
  }
}

/** Which funnel's run the store holds; the page calls it before reading the store. */
export function bindV3Store(f: V3Funnel) {
  if (f === funnel) return;
  funnel = f;
  loaded = false;
  server = fresh();
  state = server;
}

export const boundV3 = (): V3Funnel => funnel;
export const boundDef = (): FunnelDef => DEFS[funnel];

/** Analytics event tagged with the funnel, so v3 runs can be compared with v1 / v2 on the same reports. */
export function trackV3(name: string, props: Record<string, unknown> = {}) {
  services.tracking.event(name, { ...props, funnel });
}

export function getV3(): V3State {
  return typeof window === "undefined" ? server : load();
}

export function updateV3(fn: (s: V3State) => V3State) {
  state = { ...fn(getV3()), updatedAt: Date.now() };
  persist();
  listeners.forEach((l) => l());
}

export function setAnswer(key: string, value: Answer) {
  updateV3((s) => ({ ...s, answers: { ...s.answers, [key]: value } }));
}

export function useV3(): V3State {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    getV3,
    () => server,
  );
}

/* ---------- Navigation ---------- */

const STAMP = "__v3";
let direction: "fwd" | "back" = "fwd";
let pushed = 0;

export const navDirection = () => direction;

const stamped = (n: number) => ({ ...(window.history.state ?? {}), [STAMP]: n });
const isLoader = (id: string) => DEFS[funnel].steps.find((s) => s.id === id)?.kind === "loader";

export function go(id: string) {
  direction = "fwd";
  if (isLoader(getV3().cur)) {
    updateV3((x) => ({ ...x, cur: id }));
    window.history.replaceState(stamped(getV3().hist.length), "");
  } else {
    updateV3((x) => ({ ...x, hist: [...x.hist, x.cur], cur: id }));
    window.history.pushState(stamped(getV3().hist.length), "");
    pushed++;
  }
  window.scrollTo(0, 0);
}

/** Next visible screen; false at the end. */
export function advance(): boolean {
  const s = getV3();
  const n = nextId(DEFS[funnel], s.cur, s.answers);
  if (!n) return false;
  go(n);
  return true;
}

function stepBack(n: number) {
  const s = getV3();
  if (!s.hist.length) return;
  const k = Math.min(n, s.hist.length);
  direction = "back";
  updateV3((x) => ({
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
    window.history.replaceState(stamped(getV3().hist.length), "");
  }
}

/** Mount once on a v3 page. */
export function listenV3History(): () => void {
  window.history.replaceState(stamped(getV3().hist.length), "");
  const onPop = (e: PopStateEvent) => {
    const here = getV3().hist.length;
    const to = typeof e.state?.[STAMP] === "number" ? (e.state[STAMP] as number) : here - 1;
    if (to > here) {
      // Forward after Back: answers aren't replayed, so undo the browser's move.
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
