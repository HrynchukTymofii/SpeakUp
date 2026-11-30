"use client";

import { nextId } from "./quiz/logic";
import type { ScreenId } from "./quiz/types";
import { getState, update } from "./store";

/**
 * Quiz navigation without route changes (instant screens, no network), mirrored into browser history so the
 * Android back button, the iOS edge swipe and the in-app browser's own back all step back through the quiz.
 *
 * Every history entry we create is stamped with its step (`__fs` = length of `hist` on that screen). On popstate the
 * stamp tells Back from Forward, and how many steps were jumped (long-press on Back lists several entries).
 * Transient screens (the loader) replace instead of push and are not kept in `hist`, so Back from the email step lands
 * on the last question. After a reload the stack below the page is gone, so one guard entry is added while there is
 * still somewhere to go back to.
 */

const TRANSIENT: ScreenId[] = ["LOAD"];
const STAMP = "__fs";
let pushed = 0;
let direction: "fwd" | "back" = "fwd";

export function navDirection() {
  return direction;
}

function stamped(step: number) {
  return { ...(window.history.state ?? {}), [STAMP]: step };
}

function scrollTop() {
  try {
    window.scrollTo(0, 0);
  } catch {
    /* ignore */
  }
}

export function go(id: ScreenId) {
  const s = getState();
  direction = "fwd";
  if (TRANSIENT.includes(s.cur)) {
    update((x) => ({ ...x, cur: id }));
    window.history.replaceState(stamped(getState().hist.length), "");
  } else {
    update((x) => ({ ...x, hist: [...x.hist, x.cur], cur: id }));
    window.history.pushState(stamped(getState().hist.length), "");
    pushed++;
  }
  scrollTop();
}

/** Advance to the next visible screen. Returns false at the end of the quiz (caller opens the paywall). */
export function advance(): boolean {
  const s = getState();
  const n = nextId(s.cur, s.answers);
  if (!n) return false;
  go(n);
  return true;
}

function stepBack(steps = 1) {
  const s = getState();
  if (!s.hist.length) return;
  const n = Math.min(steps, s.hist.length);
  const hist = s.hist.slice(0, s.hist.length - n);
  const prev = s.hist[s.hist.length - n];
  direction = "back";
  update((x) => ({ ...x, hist, cur: prev }));
  scrollTop();
}

/** The current screen has an answer (or needs none), so Forward may re-advance past it. */
function canLeave(s: ReturnType<typeof getState>): boolean {
  const a = (s.answers as Record<string, unknown>)[s.cur];
  if (s.cur.startsWith("I")) return true;
  return a != null && (!Array.isArray(a) || a.length > 0);
}

/** Header back button. */
export function goBack() {
  if (pushed > 0) window.history.back();
  else {
    stepBack();
    ensureGuard();
  }
}

/** Keep one of our entries below the current one, so Back stays inside the quiz after a reload. */
function ensureGuard() {
  const len = getState().hist.length;
  if (pushed === 0 && len) {
    window.history.replaceState(stamped(len - 1), "");
    window.history.pushState(stamped(len), "");
    pushed = 1;
  } else {
    window.history.replaceState(stamped(len), "");
  }
}

/** Mount once on the quiz page. */
export function listenHistory(): () => void {
  ensureGuard();
  const onPop = (e: PopStateEvent) => {
    const s = getState();
    const here = s.hist.length;
    const to = typeof e.state?.[STAMP] === "number" ? (e.state[STAMP] as number) : here - 1;
    if (to > here) {
      // Forward: step on only if this screen is answered; otherwise undo the browser's move (net zero entries).
      if (canLeave(s) && !TRANSIENT.includes(s.cur)) {
        const n = nextId(s.cur, s.answers);
        if (n) {
          pushed++;
          direction = "fwd";
          update((x) => ({ ...x, hist: [...x.hist, x.cur], cur: n }));
          window.history.replaceState(stamped(here + 1), "");
          return;
        }
      }
      window.history.back();
      return;
    }
    if (to === here) return;
    pushed = Math.max(0, pushed - (here - to));
    stepBack(here - to);
    ensureGuard();
  };
  window.addEventListener("popstate", onPop);
  return () => window.removeEventListener("popstate", onPop);
}
