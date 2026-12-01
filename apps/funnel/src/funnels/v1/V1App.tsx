"use client";

import { prefersReducedMotion } from "@/lib/device";
import { LEAVE_MS, screenClass } from "./motion";
import { PRICE_SETS } from "@/config/funnel";
import type { PricePlan } from "@/services/types";
import { PlansProvider } from "./plans";
import { createElement, useEffect, useRef, useState, type ComponentType } from "react";
import { services } from "@/services";
import { SCREEN } from "./content";
import { advance, listenV1History, navDirection, useV1 } from "./state";
import type { ScreenId } from "./types";
import {
  Commit,
  EnoughTime,
  LeaderLine,
  OwnVoice,
  PersonalityFit,
  QuietCost,
  Science,
  Wins,
} from "./screens/Reflections";
import { Paywall } from "./screens/Paywall";
import type { V1Props } from "./screens/parts";
import {
  Age,
  ChipsQ,
  Hero,
  Leaders,
  Minutes,
  MultiQ,
  SingleQ,
  When,
  YesNoQ,
} from "./screens/Questions";
import { EmailGate, Loader, PlanReady, Profile, VoiceCheck } from "./screens/Special";

/** Screens with their own component; questions render from their kind. */
const BY_ID: Partial<Record<ScreenId, ComponentType<V1Props>>> = {
  hero: Hero,
  age: Age,
  science: Science,
  personality_fit: PersonalityFit,
  leaders: Leaders,
  leader_line: LeaderLine,
  own_voice: OwnVoice,
  wins: Wins,
  quiet_cost: QuietCost,
  when: When,
  enough_time: EnoughTime,
  minutes: Minutes,
  voice_check: VoiceCheck,
  loader: Loader,
  email: EmailGate,
  profile: Profile,
  plan: PlanReady,
  commit: Commit,
  paywall: Paywall,
};

const BY_KIND = { single: SingleQ, multi: MultiQ, chips: ChipsQ, yesno: YesNoQ } as const;

function screenFor(id: ScreenId): ComponentType<V1Props> {
  const d = SCREEN[id];
  return BY_ID[id] ?? (d.kind === "screen" ? SingleQ : BY_KIND[d.kind]);
}

/** Unmuted v1 funnel (unmuted_v1_funnel_spec.md): one screen at a time from its own store, no route changes. */
export function V1App({ plans }: { plans?: PricePlan[] }) {
  const st = useV1();
  const shownAt = useRef(0);

  useEffect(() => listenV1History(), []);

  // One analytics screen view per screen: the drop-off report per screen comes from these.
  useEffect(() => {
    const now = performance.now();
    services.tracking.event("v1_screen_viewed", {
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
          {createElement(screenFor(st.cur), { st, next })}
        </div>
      </div>
    </PlansProvider>
  );
}
