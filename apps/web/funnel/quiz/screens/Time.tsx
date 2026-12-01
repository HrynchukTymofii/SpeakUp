"use client";

import { Icon } from "@/funnel/quiz/components/ui/Icon";
import { CheckBadge, cx, fill } from "@/funnel/quiz/components/ui/ui";
import { SCREENS, optsOf } from "@/funnel/quiz/content/quiz";
import { TIME } from "@/funnel/quiz/content/screens";
import { setAnswer } from "@/funnel/quiz/lib/store";
import { Frame, type ScreenProps } from "./shared/Frame";
import { Title, usePick } from "./shared/parts";
import x from "./Time.module.css";

/** Q22 · Minutes a day: 2×2 tiles, each ring filled to its share of 20 minutes. */
export function Time({ st, next }: ScreenProps) {
  const pick = usePick(next);
  return (
    <Frame st={st}>
      <Title id="Q22" />
      <div className={x.timeGrid} role="radiogroup" aria-label={SCREENS.Q22.title}>
        {optsOf("Q22", st.answers).map((o, i) => {
          const on = st.answers.Q22 === o.v;
          const p = (Number(o.v) / 20) * 100;
          return (
            <button
              key={o.v}
              type="button"
              role="radio"
              aria-checked={on}
              aria-label={fill(TIME.aria, { min: o.v, label: o.t })}
              className={cx(x.timeTile, on && x.timeOn)}
              style={{ animationDelay: `${i * 40}ms` }}
              onClick={() => pick(() => setAnswer("Q22", o.v))}
            >
              <span className={x.timeMedia}>
                <span className={x.ring}>
                  <svg viewBox="0 0 104 104" width="104" height="104" aria-hidden="true">
                    <circle
                      className={x.track}
                      cx="52"
                      cy="52"
                      r="42"
                      fill="none"
                      strokeWidth="10"
                    />
                    <circle
                      className={x.ringArc}
                      cx="52"
                      cy="52"
                      r="42"
                      fill="none"
                      strokeWidth="10"
                      strokeLinecap="round"
                      pathLength={100}
                      strokeDasharray={`${p >= 100 ? 100 : p - 3} 100`}
                    />
                  </svg>
                  <span className={x.ringNum}>
                    <b>{o.v}</b>
                    <span>{TIME.min}</span>
                  </span>
                </span>
              </span>
              <span className={x.timeLabel}>
                {o.t}
                {on ? <CheckBadge /> : <Icon name="arrow" size={18} stroke={2.2} color="#1F4FD8" />}
              </span>
            </button>
          );
        })}
      </div>
    </Frame>
  );
}
