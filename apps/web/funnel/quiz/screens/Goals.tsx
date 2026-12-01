"use client";

import { useEffect, useState } from "react";
import { PrimaryButton, cx, fill } from "@/funnel/quiz/components/ui/ui";
import { GOALS } from "@/funnel/quiz/content/screens";
import { sequenceLines } from "@/funnel/quiz/lib/quiz/logic";
import { Frame, visited, type ScreenProps } from "./shared/Frame";
import x from "./Goals.module.css";

/** I11 · Two dated goals appear one by one (tap to skip); the button comes after the last line. */
export function Goals({ st, next }: ScreenProps) {
  const lines = sequenceLines(st.answers, visited(st));
  const [skip, setSkip] = useState(false);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setReady(true), 3200);
    return () => clearTimeout(t);
  }, []);
  return (
    <Frame st={st} className={x.frame}>
      <ol className={cx(x.seq, skip && x.skipped)} aria-live="polite" onClick={() => setSkip(true)}>
        {lines.map((l, i) => (
          <li key={i}>
            <span>{fill(GOALS.line, { date: l.date })}</span> {l.goal}.
          </li>
        ))}
      </ol>
      {ready || skip ? (
        <PrimaryButton className={x.seqCta} onClick={next}>
          {GOALS.cta}
        </PrimaryButton>
      ) : (
        <div className={x.ctaSpace} aria-hidden="true" />
      )}
    </Frame>
  );
}
