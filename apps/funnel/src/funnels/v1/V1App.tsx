"use client";

import { prefersReducedMotion } from "@/lib/device";
import { LEAVE_MS, screenClass } from "./motion";
import { PRICE_SETS } from "@/config/funnel";
import type { PricePlan } from "@/services/types";
import { PlansProvider } from "./plans";
import { createElement, useEffect, useRef, useState, type ComponentType } from "react";
import { videos } from "@/lib/preload";
import { SCREEN } from "./content";
import { advance, bindV1Store, listenV1History, navDirection, useV1, trackV1 } from "./state";
import { themeClasses, type V1Funnel } from "./keys";
import { clipsInOrder } from "./logic";
import type { ScreenId } from "./types";
import {
  Commit,
  Honest,
  LeaderLine,
  PersonalityFit,
  QuietCost,
  QuietNever,
  Science,
  VoicePerception,
} from "./screens/Reflections";
import { paywallFor } from "./screens/PaywallV2";
import type { V1Props } from "./screens/parts";
import { Age, ChipsQ, Hero, Minutes, MultiQ, SingleQ, YesNoQ } from "./screens/Questions";
import { EmailGate, Loader, PlanReady } from "./screens/Special";
import { Predict } from "./screens/Predict";

/** Screens with their own component; questions render from their kind. */
const BY_ID: Partial<Record<ScreenId, ComponentType<V1Props>>> = {
  hero: Hero,
  age: Age,
  science: Science,
  personality_fit: PersonalityFit,
  leader_line: LeaderLine,
  honest: Honest,
  voice_perception: VoicePerception,
  quiet_cost: QuietCost,
  quiet_never: QuietNever,
  minutes: Minutes,
  loader: Loader,
  email: EmailGate,
  predict: Predict,
  plan: PlanReady,
  commit: Commit,
};

const BY_KIND = { single: SingleQ, multi: MultiQ, chips: ChipsQ, yesno: YesNoQ } as const;

/** The paywall depends on the funnel (v2 variants: their board's); every other screen is the same in all of them. */
function screenFor(id: ScreenId, funnel: V1Funnel): ComponentType<V1Props> {
  if (id === "paywall") return paywallFor(funnel);
  const d = SCREEN[id];
  return BY_ID[id] ?? (d.kind === "screen" ? SingleQ : BY_KIND[d.kind]);
}

/**
 * Unmuted v1 funnel (docs/unmuted-v1-funnel.md): one screen at a time from its own store, no route changes.
 * Also renders v2 (same screens for now) with its own saved run and analytics tag.
 */
export function V1App({ plans, funnel = "v1" }: { plans?: PricePlan[]; funnel?: V1Funnel }) {
  bindV1Store(funnel);
  const st = useV1();
  const shownAt = useRef(0);

  useEffect(() => listenV1History(), []);

  // The funnel's look (v2: lime). The page also sets it before paint; this covers client-side hops.
  useEffect(() => {
    const classes = themeClasses(funnel);
    if (!classes.length) return;
    document.documentElement.classList.add(...classes);
    return () => document.documentElement.classList.remove(...classes);
  }, [funnel]);

  // Download the clips once the first screen has painted, so video screens play without buffering.
  useEffect(() => {
    const t = setTimeout(() => void videos.preload(clipsInOrder()), 1500);
    return () => clearTimeout(t);
  }, []);

  // One analytics screen view per screen: the drop-off report per screen comes from these.
  useEffect(() => {
    const now = performance.now();
    trackV1("v1_screen_viewed", {
      screen_id: st.cur,
      section: SCREEN[st.cur].section,
      step: st.hist.length + 1,
      voice_check_variant: st.flags.voiceCheck ? "B" : "A",
      ms_on_previous: shownAt.current ? Math.round(now - shownAt.current) : null,
    });
    shownAt.current = now;
  }, [st.cur, st.hist.length, st.flags.voiceCheck]);

  // Forward: play the short exit, then advance. Reduced motion skips straight to the next screen.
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
  const dir = navDirection();
  return (
    <PlansProvider plans={plans ?? PRICE_SETS.control}>
      <div id="funnel-root">
        <div key={st.cur} className={screenClass(dir, st.hist.length, leaving)}>
          {createElement(screenFor(st.cur, funnel), { st, next })}
        </div>
      </div>
    </PlansProvider>
  );
}
