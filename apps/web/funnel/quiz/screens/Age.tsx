"use client";

import { CheckBadge, cx, ui } from "@/funnel/quiz/components/ui/ui";
import { SCREENS, optsOf } from "@/funnel/quiz/content/quiz";
import { setAnswer } from "@/funnel/quiz/lib/store";
import { Frame, type ScreenProps } from "./shared/Frame";
import { Title, usePick } from "./shared/parts";
import x from "./Age.module.css";

/** Q2 · Age: six text-only rows. */
export function Age({ st, next }: ScreenProps) {
  const pick = usePick(next);
  return (
    <Frame st={st}>
      <Title id="Q2" />
      <div className={cx(ui.list, x.list)} role="radiogroup" aria-label={SCREENS.Q2.title}>
        {optsOf("Q2", st.answers).map((o, i) => {
          const on = st.answers.Q2 === o.v;
          return (
            <button
              key={o.v}
              type="button"
              role="radio"
              aria-checked={on}
              className={cx(ui.row, x.ageRow, on && ui.rowOn)}
              style={{ animationDelay: `${i * 40}ms` }}
              onClick={() => pick(() => setAnswer("Q2", o.v))}
            >
              <span className={ui.rowLabel}>{o.t}</span>
              {on && <CheckBadge />}
            </button>
          );
        })}
      </div>
    </Frame>
  );
}
