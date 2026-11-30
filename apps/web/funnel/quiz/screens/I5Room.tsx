"use client";

import { Bars, Img, cx, jit, obj, ui } from "@/funnel/quiz/components/ui/ui";
import { I5 } from "@/funnel/quiz/content/screens";
import { Frame, type ScreenProps } from "./shared/Frame";
import { Continue } from "./shared/parts";
import sh from "./shared/shared.module.css";
import x from "./I5Room.module.css";

const BARS = Array.from({ length: 14 }, (_, i) =>
  Math.max(
    5,
    Math.round(6 + 26 * jit(i, 3) * Math.pow(Math.sin(Math.PI * (0.06 + (0.88 * i) / 13)), 0.6)),
  ),
);

/** I5 · Talked over (Q12): your bubble is pushed under, then rises back on top and glows. */
export function I5Room({ st, next }: ScreenProps) {
  const q = st.answers.Q12;
  const kind = q === "stop" || q === "give" ? "stop" : q === "louder" ? "louder" : "hold";
  const c = I5[kind];
  return (
    <Frame st={st}>
      <section className={cx(ui.navy, sh.navyCard, x.card)}>
        <span className={cx(ui.navyLight, x.light)} aria-hidden="true" />
        <span className={x.navyBadge} aria-hidden="true">
          <Img src={obj(c.badge)} />
        </span>
        <div className={x.room} aria-hidden="true">
          <span className={cx(x.roomBubble, x.them1)}>
            <i />
            <i />
          </span>
          <span className={cx(x.roomBubble, x.them2)}>
            <i />
            <i />
          </span>
          <span className={cx(x.you, kind === "hold" ? x.youPulse : x.youRise)}>
            {I5.you}
            <Bars heights={BARS} colors="#FFFFFF" animate={false} />
          </span>
        </div>
        <div className={x.text}>
          <h1 className={cx(ui.title, ui.balance)}>{c.title}</h1>
          <p className={sh.navyBody}>{c.body}</p>
          {c.strong && <p className={cx(sh.navyBody, x.strong)}>{c.strong}</p>}
        </div>
      </section>
      <Continue next={next} />
    </Frame>
  );
}
