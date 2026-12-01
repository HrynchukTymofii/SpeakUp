"use client";

import type { ReactNode } from "react";
import { Header, cx, ui } from "@/components/ui/ui";
import { SCREENS, STAGES } from "@/content/quiz";
import { goBack } from "@/lib/nav";
import { showsWordmark, stageFill } from "@/lib/quiz/logic";
import type { ScreenId } from "@/lib/quiz/types";
import type { FunnelState } from "@/lib/store";

export interface ScreenProps {
  st: FunnelState;
  /** Go to the next visible screen (or the paywall after I11). */
  next: () => void;
}

/** Screens with no back button / no progress bar (from the design sources). */
const NO_BACK = new Set<ScreenId>(["Q1", "LOAD", "CONSENT", "RESULT"]);
const NO_PROGRESS = new Set<ScreenId>(["EMAIL", "CONSENT", "RESULT", "PLAN", "I11"]);

export function Frame({
  st,
  children,
  className,
}: {
  st: FunnelState;
  children: ReactNode;
  className?: string;
}) {
  const id = st.cur;
  const stage = SCREENS[id].stage;
  return (
    <div className={cx(ui.screen, className)}>
      <Header
        onBack={NO_BACK.has(id) || !st.hist.length ? null : goBack}
        stage={NO_PROGRESS.has(id) ? null : { n: stage, label: STAGES[stage] }}
        fill={stageFill(id, st.answers)}
        wordmark={showsWordmark(id)}
      />
      {children}
    </div>
  );
}

/** Visited path for scoring: screens before this one + this one. */
export const visited = (st: FunnelState) => [...st.hist, st.cur];
