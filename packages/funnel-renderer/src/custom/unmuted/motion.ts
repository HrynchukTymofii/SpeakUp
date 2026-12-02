import { useEffect, useState, useSyncExternalStore } from "react";

const QUERY = "(prefers-reduced-motion: reduce)";

function subscribe(onChange: () => void): () => void {
  if (typeof matchMedia !== "function") return () => {};
  const list = matchMedia(QUERY);
  list.addEventListener("change", onChange);
  return () => list.removeEventListener("change", onChange);
}

/** Whether the visitor asked for less motion (false on the server and where it can't be read). */
export function usePrefersReducedMotion(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => typeof matchMedia === "function" && matchMedia(QUERY).matches,
    () => false,
  );
}

/**
 * A number counting up from 0 to `to` over `ms` after `delay` (eased out); `to` at once with
 * reduced motion. Ported from apps/funnel screens/shared/parts.tsx.
 */
export function useCountUp(to: number, ms = 700, delay = 0): number {
  const [n, setN] = useState(0);
  const reduced = usePrefersReducedMotion();
  useEffect(() => {
    if (reduced) return;
    let raf = 0;
    let start = 0;
    const tick = (t: number) => {
      if (!start) start = t + delay;
      const p = Math.min(1, Math.max(0, (t - start) / ms));
      setN(Math.round(to * (1 - Math.pow(1 - p, 3))));
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    // rAF pauses in background webviews and is throttled in Low Power Mode: always land on `to`.
    const done = setTimeout(() => setN(to), delay + ms + 80);
    return () => {
      cancelAnimationFrame(raf);
      clearTimeout(done);
    };
  }, [to, ms, delay, reduced]);
  return reduced ? to : n;
}
