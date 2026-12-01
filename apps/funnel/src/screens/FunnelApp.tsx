"use client";

import { useRouter } from "next/navigation";
import { createElement, useEffect, useRef } from "react";
import { DebugPanel } from "@/components/funnel/DebugPanel";
import { ui } from "@/components/ui/ui";
import { imagesFor } from "@/content/images";
import { SCREENS } from "@/content/quiz";
import { advance, listenHistory, navDirection } from "@/lib/nav";
import { nextId } from "@/lib/quiz/logic";
import { getState, useFunnel, useHydrated } from "@/lib/store";
import { services } from "@/services";
import { screenFor } from "./registry";

const prefetched = new Set<string>();
function prefetchImages(urls: string[]) {
  for (const u of urls) {
    if (prefetched.has(u)) continue;
    prefetched.add(u);
    const img = new Image();
    img.decoding = "async";
    img.src = u;
  }
}

function whenIdle(fn: () => void): () => void {
  const w = window as unknown as {
    requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number;
    cancelIdleCallback?: (h: number) => void;
  };
  if (w.requestIdleCallback) {
    const h = w.requestIdleCallback(fn, { timeout: 1200 });
    return () => w.cancelIdleCallback?.(h);
  }
  const t = setTimeout(fn, 300);
  return () => clearTimeout(t);
}

/** The quiz: one screen at a time from the store, no route changes. Attribution, tracking and consent boot in <Boot>. */
export function FunnelApp() {
  const st = useFunnel();
  const hydrated = useHydrated();
  const router = useRouter();
  const shownAt = useRef(0);

  useEffect(() => {
    if (getState().purchase) router.replace("/success");
    document.documentElement.removeAttribute("data-resume");
    return listenHistory();
  }, [router]);

  // One analytics "screen" per screen shown: the funnel report (drop-off per question) is built from these.
  useEffect(() => {
    if (!hydrated) return;
    const now = performance.now();
    const s = getState();
    services.tracking.screen(s.cur, {
      step: s.hist.length + 1,
      stage: SCREENS[s.cur].stage,
      direction: navDirection(),
      ms_on_previous: shownAt.current ? Math.round(now - shownAt.current) : null,
    });
    shownAt.current = now;
  }, [st.cur, hydrated]);

  // Prefetch the next two screens' pictures when the browser is idle; prefetch the paywall near the end.
  useEffect(() => {
    if (!hydrated) return;
    return whenIdle(() => {
      const s = getState();
      const n1 = nextId(s.cur, s.answers);
      const n2 = n1 && nextId(n1, s.answers);
      prefetchImages([
        ...(n1 ? imagesFor(n1, s.answers) : []),
        ...(n2 ? imagesFor(n2, s.answers) : []),
      ]);
      if (s.cur === "LOAD" || s.cur === "RESULT") router.prefetch("/plan");
      services.leads.saveProgress(s.sessionId, s.cur, s.answers);
    });
  }, [st.cur, st.answers, hydrated, router]);

  const next = () => {
    if (!advance()) router.push("/plan");
  };

  const dir = hydrated ? navDirection() : null;
  return (
    <div id="funnel-root">
      <div
        key={st.cur}
        className={dir === "back" ? ui.back : dir === "fwd" && st.hist.length ? ui.fwd : undefined}
      >
        {createElement(screenFor(st.cur), { st, next })}
      </div>
      <DebugPanel />
    </div>
  );
}
