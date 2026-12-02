"use client";

import { useEffect, useRef, useState, type ComponentType } from "react";
import { PRICE_SETS } from "@/config/funnel";
import { prefersReducedMotion } from "@/lib/device";
import type { PricePlan } from "@/services/types";
import { PlansProvider } from "../v1/plans";
import { stepOf, visible } from "./engine";
import { v3Theme } from "./keys";
import { Email, Hold, Info, Loader, Name } from "./screens/Beats";
import { Paywall } from "./screens/Paywall";
import type { V3Props } from "./screens/parts";
import { Multi, Rapid, Single, Slider, Statement } from "./screens/Questions";
import { Result } from "./screens/Result";
import { DEFS, advance, bindV3Store, listenV3History, navDirection, trackV3, useV3 } from "./state";
import type { Step, V3Funnel } from "./types";
import s from "./screens/v3.module.css";

/** One component per kind of step: a new funnel is a new list of steps, not new screens. */
const BY_KIND: { [K in Step["kind"]]: ComponentType<V3Props<Extract<Step, { kind: K }>>> } = {
  single: Single,
  multi: Multi,
  chips: Multi,
  statement: Statement,
  slider: Slider,
  rapid: Rapid,
  hold: Hold,
  info: Info,
  name: Name,
  loader: Loader,
  email: Email,
  result: Result,
  paywall: Paywall,
};

/** How long the current screen takes to leave before the next one comes in. */
const LEAVE_MS = 160;

/** A v3 funnel: one screen at a time from its own store, no route changes. */
export function V3App({ funnel, plans }: { funnel: V3Funnel; plans?: PricePlan[] }) {
  bindV3Store(funnel);
  const def = DEFS[funnel];
  const st = useV3();
  const step = stepOf(def, st.cur);
  const shownAt = useRef(0);

  useEffect(() => listenV3History(), []);

  // The look. The page also sets it before paint; this covers client-side hops between funnels.
  useEffect(() => {
    const cls = v3Theme(funnel);
    document.documentElement.classList.add(cls);
    return () => document.documentElement.classList.remove(cls);
  }, [funnel]);

  // One screen view per screen: the drop-off report per step comes from these.
  useEffect(() => {
    const now = performance.now();
    trackV3("v3_screen_viewed", {
      screen_id: st.cur,
      kind: step.kind,
      act: step.act,
      step: visible(def, st.answers).findIndex((x) => x.id === st.cur) + 1,
      ms_on_previous: shownAt.current ? Math.round(now - shownAt.current) : null,
    });
    shownAt.current = now;
    // Answers change on the same screen (multi-select); only a new screen is a view.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [st.cur]);

  // Forward: play the short exit, then advance. Reduced motion goes straight to the next screen.
  const [leaving, setLeaving] = useState(false);
  useEffect(() => {
    if (!leaving) return;
    const t = setTimeout(() => {
      advance();
      setLeaving(false);
    }, LEAVE_MS);
    return () => clearTimeout(t);
  }, [leaving]);
  const next = () => {
    if (leaving) return;
    if (prefersReducedMotion()) advance();
    else setLeaving(true);
  };

  const Screen = BY_KIND[step.kind] as ComponentType<V3Props>;
  const enter = navDirection() === "back" ? s.enterBack : st.hist.length ? s.enterFwd : undefined;
  return (
    <PlansProvider plans={plans ?? PRICE_SETS.control}>
      <div id="funnel-root">
        <div key={st.cur} className={leaving ? s.leaving : enter}>
          <Screen st={st} def={def} step={step} c={{ a: st.answers, name: st.name }} next={next} />
        </div>
      </div>
    </PlansProvider>
  );
}
