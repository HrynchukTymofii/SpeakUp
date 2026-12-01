"use client";

import { Icon } from "@/funnel/quiz/components/ui/Icon";
import { Img, Rich, cx, fill, obj, ui } from "@/funnel/quiz/components/ui/ui";
import { I9 } from "@/funnel/quiz/content/screens";
import { Frame, type ScreenProps } from "./shared/Frame";
import { Continue, useCountUp } from "./shared/parts";
import sh from "./shared/shared.module.css";
import x from "./I9Moments.module.css";

/** I9 · Times stayed quiet (Q19) × 12: big number counts up, a dot per moment, last row lights up. */
export function I9Moments({ st, next }: ScreenProps) {
  const v = st.answers.Q19;
  const never = !v || v === "never";
  const n = v === "low" ? 36 : 120;
  const count = useCountUp(never ? 0 : n);
  if (never)
    return (
      <Frame st={st}>
        <div className={cx(ui.scene, x.target)} aria-hidden="true">
          <Img src={obj("target")} />
        </div>
        <h1 className={cx(ui.title, sh.titleAfterCard)}>{I9.never.title}</h1>
        <p className={cx(ui.body, sh.lead)}>
          <Rich text={I9.never.body} />
        </p>
        <Continue next={next} />
      </Frame>
    );
  return (
    <Frame st={st}>
      <section className={cx(ui.navy, sh.navyCard, x.card)}>
        <span className={cx(ui.navyLight, x.light)} aria-hidden="true" />
        <Img src={obj("bubble-dots")} className={x.bubble} />
        <div className={x.numberBlock}>
          <span className="sr-only">
            {fill(I9.label, { count: v === "high" ? I9.more : fill(I9.upTo, { n }) })}
          </span>
          <span className={x.bigNum} aria-hidden="true">
            {count}
            {v === "high" && <span className={x.plus}>+</span>}
          </span>
          <p className={x.caption}>{I9.caption}</p>
        </div>
        <div className={x.dots} aria-hidden="true">
          {Array.from({ length: n }, (_, i) => {
            const lit = i >= n - 12;
            const at = `${Math.round(i * (900 / n))}ms`;
            return (
              <span
                key={i}
                className={cx(x.dot, lit && x.dotLit)}
                style={{ animationDelay: lit ? `${at}, 1200ms` : at }}
              />
            );
          })}
        </div>
        <p className={x.change}>
          <Icon name="replay" size={18} stroke={2.4} />
          {I9.change}
        </p>
      </section>
      <p className={x.kicker}>{I9.kicker}</p>
      <p className={cx(ui.small, sh.lead)}>{I9.footnote}</p>
      <Continue next={next} />
    </Frame>
  );
}
