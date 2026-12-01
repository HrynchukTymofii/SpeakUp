"use client";

import { Bars, Img, cx, obj, speechWave, ui } from "@/funnel/quiz/components/ui/ui";
import { I6 } from "@/funnel/quiz/content/screens";
import { Frame, type ScreenProps } from "./shared/Frame";
import { Continue } from "./shared/parts";
import sh from "./shared/shared.module.css";
import x from "./I6OwnVoice.module.css";

const INNER = Array.from({ length: 10 }, (_, i) =>
  Math.round(14 + 22 * Math.pow(Math.sin(Math.PI * (0.08 + (0.84 * i) / 9)), 1.4)),
);
const OUTER = speechWave(16, 44, 4, 4, 0.6, 0.4);

/** I6 · You've never heard your own voice: inside your head (warm) vs through the air (cobalt). */
export function I6OwnVoice({ st, next }: ScreenProps) {
  return (
    <Frame st={st}>
      <figure className={x.hearGrid} role="img" aria-label={I6.figure}>
        <div className={cx(x.hearCard, x.hearInner)}>
          <span className={cx(x.hearPill, x.pillInner)}>
            <i />
            {I6.inner.pill}
          </span>
          <Img src={obj("larynx")} className={x.larynx} />
          <span className={cx(x.hearCap, x.capInner)}>{I6.inner.cap}</span>
          <div className={x.waveSlot}>
            <Bars
              heights={INNER}
              colors="#E0A526"
              width={6}
              gap={4}
              delay={200}
              step={40}
              className={x.innerWave}
            />
          </div>
          <span className={cx(x.hearFoot, x.footInner)}>{I6.inner.foot}</span>
        </div>
        <div className={cx(x.hearCard, x.hearOuter)}>
          <span className={cx(x.hearPill, x.pillOuter)}>
            <i />
            {I6.outer.pill}
          </span>
          <Img src={obj("mouth-waves")} className={x.mouth} />
          <span className={x.travelSlot} aria-hidden="true">
            <span className={x.travel} />
          </span>
          <Img src={obj("ear-waves")} className={x.ear} />
          <span className={cx(x.hearCap, x.capOuter)}>{I6.outer.cap}</span>
          <div className={x.waveSlot}>
            <Bars heights={OUTER} colors="#1F4FD8" delay={300} />
          </div>
          <span className={cx(x.hearFoot, x.cobalt)}>{I6.outer.foot}</span>
        </div>
      </figure>
      <h1 className={cx(ui.title, sh.titleAfterFigure)}>{I6.title}</h1>
      <p className={cx(ui.body, sh.lead)}>{I6.body}</p>
      <p className={cx(ui.kicker, ui.cobalt, sh.lead)}>{I6.kicker}</p>
      <Continue next={next} />
    </Frame>
  );
}
