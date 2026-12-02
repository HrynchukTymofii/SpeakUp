import { z } from "zod";
import { PROGRESS_KEY_PREFIX } from "@/config/funnel";
import { TIMER_MS } from "./logic";

/**
 * The paywall's discount deadline, set on the first paywall view of a session and kept across reloads (v1 kept it
 * in its state as timerEndsAt). It sits under PROGRESS_KEY_PREFIX so "start over" clears it with the answers, and
 * names its session so a new session starts a new timer.
 */
export const TIMER_KEY = `${PROGRESS_KEY_PREFIX}paywall-timer`;

/** Local storage is a boundary: read it with Zod. */
const Stored = z.object({ sessionId: z.string(), endsAt: z.number().int().positive() });

type Store = Pick<Storage, "getItem" | "setItem">;

function read(st: Store): z.infer<typeof Stored> | undefined {
  try {
    const parsed = Stored.safeParse(JSON.parse(st.getItem(TIMER_KEY) ?? "null"));
    return parsed.success ? parsed.data : undefined;
  } catch {
    return undefined;
  }
}

/** The session's deadline: the stored one, else a new one from `now` (saved). */
export function startTimer(st: Store, sessionId: string, now = Date.now()): number {
  const saved = read(st);
  if (saved?.sessionId === sessionId) return saved.endsAt;
  const endsAt = now + TIMER_MS;
  try {
    st.setItem(TIMER_KEY, JSON.stringify({ sessionId, endsAt }));
  } catch {
    /* quota / private mode: the timer still runs for this view */
  }
  return endsAt;
}

/** localStorage, or none (blocked storage in some webviews: the timer then lasts one view). */
export function timerStore(): Store | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}
