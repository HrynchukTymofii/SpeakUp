"use client";

import { Bars, Rich, cx, fill, speechWave, ui } from "@/funnel/quiz/components/ui/ui";
import { I3 } from "@/funnel/quiz/content/screens";
import { Frame, type ScreenProps } from "./shared/Frame";
import { Continue } from "./shared/parts";
import sh from "./shared/shared.module.css";
import x from "./I3SameMind.module.css";

const WAVE = speechWave(15, 56, 4, 4);

/** I3 · Same you, smaller voice: first-language bubble full, English bubble grows to match. Non-native only. */
export function I3SameMind({ st, next }: ScreenProps) {
  return (
    <Frame st={st}>
      <section className={cx(ui.navy, sh.navyCard)}>
        <span className={cx(ui.navyLight, x.light)} aria-hidden="true" />
        <div className={x.bubbles} aria-hidden="true">
          <div className={x.bubbleCol}>
            <span className={cx(x.bubble, x.mine)}>
              <Bars heights={WAVE} colors="#FFFFFF" step={35} />
            </span>
            <span className={x.bubbleCap}>{st.answers.Q6a || I3.yourLanguageCap}</span>
          </div>
          <div className={x.bubbleCol}>
            <span className={cx(x.bubble, x.english, x.grow)}>
              <Bars heights={WAVE} colors="#FFFFFF" animate={false} />
            </span>
            <span className={x.bubbleCap}>{I3.english}</span>
          </div>
        </div>
        <div className={x.text}>
          <h1 className={ui.title}>{I3.title}</h1>
          <p className={sh.navyBody}>
            <Rich text={fill(I3.body, { lang: st.answers.Q6a || I3.yourLanguage })} />
          </p>
        </div>
      </section>
      <Continue next={next} />
    </Frame>
  );
}
