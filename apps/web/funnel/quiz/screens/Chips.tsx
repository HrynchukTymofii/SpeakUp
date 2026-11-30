"use client";

import { Icon } from "@/funnel/quiz/components/ui/Icon";
import { Img, PrimaryButton, Rich, cx, fill, ui } from "@/funnel/quiz/components/ui/ui";
import { SCREENS, optsOf } from "@/funnel/quiz/content/quiz";
import { COMMON, FRIEND } from "@/funnel/quiz/content/screens";
import { getState, setAnswer } from "@/funnel/quiz/lib/store";
import { Frame, type ScreenProps } from "./shared/Frame";
import { toggle } from "./shared/parts";
import x from "./Chips.module.css";

/** Q13 (friend portrait + live quote) and Q21: chips, pick up to 2. */
export function Chips({ st, next }: ScreenProps) {
  const id = st.cur as "Q13" | "Q21";
  const opts = optsOf(id, st.answers);
  const cur = st.answers[id] ?? [];
  const words = cur.map((v) => opts.find((o) => o.v === v)?.t.toLowerCase()).join(" and ");
  return (
    <Frame st={st}>
      {id === "Q13" && (
        <div className={x.friend}>
          <span className={x.friendPic}>
            <Img src={FRIEND.portrait} alt={FRIEND.alt} width={104} height={130} />
          </span>
          <span className={x.friendSays}>
            <Rich text={fill(FRIEND.says, { words: words || FRIEND.empty })} />
          </span>
        </div>
      )}
      <div className={cx(ui.head, id === "Q13" && x.headAfterFriend)}>
        <h1 className={ui.title}>{SCREENS[id].title}</h1>
        <p className={ui.sub}>{SCREENS[id].sub}</p>
      </div>
      <div className={cx(ui.chips, x.chips)} role="group" aria-label={SCREENS[id].title}>
        {opts.map((o, i) => {
          const on = cur.includes(o.v);
          return (
            <button
              key={o.v}
              type="button"
              role="checkbox"
              aria-checked={on}
              className={cx(ui.chip, on && ui.chipOn)}
              style={{ animationDelay: `${i * 30}ms` }}
              onClick={() =>
                setAnswer(id, toggle(opts, getState().answers[id] ?? [], o.v, SCREENS[id].max))
              }
            >
              {on && <Icon name="check" size={16} stroke={3} />}
              {o.t}
            </button>
          );
        })}
      </div>
      <div className={ui.cta}>
        <PrimaryButton disabled={!cur.length} onClick={next}>
          {COMMON.continue}
        </PrimaryButton>
      </div>
    </Frame>
  );
}
