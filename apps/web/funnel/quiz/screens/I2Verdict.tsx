"use client";

import { Bars, Img, Rich, cx, obj, speechWave, ui } from "@/funnel/quiz/components/ui/ui";
import { I2 } from "@/funnel/quiz/content/screens";
import { Frame, type ScreenProps } from "./shared/Frame";
import { Continue } from "./shared/parts";
import sh from "./shared/shared.module.css";
import x from "./I2Verdict.module.css";

const WAVE = speechWave(20, 62, 5);

/** I2 · Same words, different result: "Read it" vs "Heard it" bars; the heard card wins and glows. */
export function I2Verdict({ st, next }: ScreenProps) {
  return (
    <Frame st={st}>
      <figure className={x.versus} role="img" aria-label={I2.figure}>
        <div className={x.vsCard}>
          <span className={x.vsHead}>
            <span className={x.vsIcon}>
              <Img src={obj("cue-cards")} className={x.grey} />
            </span>
            {I2.read}
          </span>
          <div className={x.lines}>
            {[100, 86, 94, 58].map((w) => (
              <span key={w} style={{ width: `${w}%` }} />
            ))}
          </div>
          <div className={x.meter}>
            {I2.meter}
            <span className={x.meterTrack}>
              <span className={cx(x.meterFill, x.fillRead)} />
            </span>
          </div>
        </div>
        <div className={cx(x.vsCard, x.vsWin)}>
          <span className={cx(x.vsHead, x.cobalt)}>
            <span className={cx(x.vsIcon, x.vsIconWin)}>
              <Img src={obj("mouth-waves")} />
            </span>
            {I2.heard}
          </span>
          <div className={x.wave}>
            <Bars heights={WAVE} colors="#1F4FD8" />
          </div>
          <div className={cx(x.meter, x.cobalt)}>
            {I2.meter}
            <span className={cx(x.meterTrack, x.trackWin)}>
              <span className={cx(x.meterFill, x.fillHeard)} />
            </span>
          </div>
        </div>
      </figure>
      <h1 className={cx(ui.title, x.title)}>{I2.title}</h1>
      <p className={cx(ui.body, sh.lead)}>
        <Rich text={I2.body} />
        {st.answers.Q5 === "job" && I2.jobSeeker}
      </p>
      <p className={cx(ui.kicker, x.kicker)}>{I2.kicker}</p>
      <p className={cx(ui.small, x.source)}>{I2.source}</p>
      <Continue next={next} />
    </Frame>
  );
}
