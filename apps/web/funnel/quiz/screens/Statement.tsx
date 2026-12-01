"use client";

import { QuoteMarks } from "@/funnel/quiz/components/ui/Icon";
import { CheckBadge, cx, ui } from "@/funnel/quiz/components/ui/ui";
import { SCREENS, optsOf } from "@/funnel/quiz/content/quiz";
import { STATEMENT } from "@/funnel/quiz/content/screens";
import { setAnswer } from "@/funnel/quiz/lib/store";
import { Frame, type ScreenProps } from "./shared/Frame";
import { answerOf, usePick } from "./shared/parts";
import sh from "./shared/shared.module.css";
import x from "./Statement.module.css";

/** Q8 / Q10 · "Is this you?" statement card + three answers. */
export function Statement({ st, next }: ScreenProps) {
  const id = st.cur as "Q8" | "Q10";
  const pick = usePick(next);
  const overheard = STATEMENT.overheard[id];
  return (
    <Frame st={st}>
      <span className={x.isYou}>{STATEMENT.label}</span>
      <div className={x.quoteWrap}>
        <blockquote className={x.quote}>
          <QuoteMarks />
          <p>{SCREENS[id].title}</p>
        </blockquote>
        {overheard && (
          <span className={x.overheard} aria-hidden="true">
            {overheard}
          </span>
        )}
      </div>
      <div className={cx(ui.list, sh.options)} role="radiogroup" aria-label={STATEMENT.label}>
        {optsOf(id, st.answers).map((o, i) => {
          const on = answerOf(st.answers, id) === o.v;
          return (
            <button
              key={o.v}
              type="button"
              role="radio"
              aria-checked={on}
              className={cx(ui.row, ui.rowPlain, on && ui.rowOn)}
              style={{ animationDelay: `${i * 40}ms` }}
              onClick={() => pick(() => setAnswer(id, o.v))}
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
