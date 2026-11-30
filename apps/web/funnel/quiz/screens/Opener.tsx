"use client";

import { Icon } from "@/funnel/quiz/components/ui/Icon";
import { Img, cx } from "@/funnel/quiz/components/ui/ui";
import { PORTRAIT } from "@/funnel/quiz/content/images";
import { HOOK } from "@/funnel/quiz/content/quiz";
import { COMMON, OPENER } from "@/funnel/quiz/content/screens";
import { setAnswer } from "@/funnel/quiz/lib/store";
import { services } from "@/funnel/quiz/services";
import { Frame, type ScreenProps } from "./shared/Frame";
import { usePick } from "./shared/parts";
import sh from "./shared/shared.module.css";
import x from "./Opener.module.css";

/** Q1 · Opener: ad hook + two portrait tiles. Statically prerendered (first paint without JavaScript). */
export function Opener({ st, next }: ScreenProps) {
  const pick = usePick(next);
  const hook = HOOK[st.ctx ?? "none"];
  return (
    <Frame st={st}>
      <div className={x.top}>
        <span className={x.quizChip}>
          <Icon name="clock" size={14} stroke={2.4} color="#1F4FD8" />
          {OPENER.chip}
        </span>
        {/* The inline script in app/page.tsx swaps the hook for ?ctx= before first paint. */}
        <h1 className={x.hook} id="hook" suppressHydrationWarning>
          {hook[0]}
          <span suppressHydrationWarning>{hook[1]}</span>
        </h1>
      </div>
      <div className={x.portraits} role="radiogroup" aria-label="Gender">
        {(["man", "woman"] as const).map((v, i) => (
          <button
            key={v}
            type="button"
            role="radio"
            aria-checked={st.answers.Q1 === v}
            className={cx(x.portraitTile, st.answers.Q1 === v && x.portraitOn)}
            style={{ animationDelay: `${i * 60}ms` }}
            onClick={() =>
              pick(() => {
                if (!st.answers.Q1)
                  services.tracking.track("QuizStart", { content_name: "quiz", gender: v });
                setAnswer("Q1", v);
              })
            }
          >
            <span className={x.portraitMedia}>
              <Img src={PORTRAIT[v]} alt={OPENER.tiles[v].alt} priority width={206} height={258} />
            </span>
            <span className={x.portraitLabel}>
              {OPENER.tiles[v].label}
              <Icon name="arrow" size={20} stroke={2.2} color="#1F4FD8" />
            </span>
          </button>
        ))}
      </div>
      <p className={sh.legal}>
        {OPENER.ageNotice} <a href="/terms">{COMMON.terms}</a> ·{" "}
        <a href="/privacy">{COMMON.privacy}</a>
      </p>
    </Frame>
  );
}
