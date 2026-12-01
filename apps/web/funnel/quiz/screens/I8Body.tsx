"use client";

import { Img, cx, obj, ui } from "@/funnel/quiz/components/ui/ui";
import { I8_VARIANTS, i8Kind } from "@/funnel/quiz/content/images";
import { I8 } from "@/funnel/quiz/content/screens";
import { Frame, type ScreenProps } from "./shared/Frame";
import { Continue, Scene } from "./shared/parts";
import sh from "./shared/shared.module.css";
import x from "./I8Body.module.css";

type Kind = "nervous" | "excited" | "calm";

/** Pulse line: jagged heartbeat calming into a wave (nervous), lively (excited) or already gentle (calm). */
function heartLine(k: Kind): string {
  const mid = 18;
  let d = `M2 ${mid}`;
  for (let px = 4; px <= 198; px += 3) {
    const t = px / 198;
    let y: number;
    if (k === "nervous") {
      const amp = 15 * Math.pow(1 - t, 1.6) + 5;
      const spike = px % 27 < 3 && t < 0.55 ? -1 : 1;
      y = mid + spike * amp * Math.abs(Math.sin(px * 0.9)) * (t < 0.55 ? 1 : Math.sin(px / 6));
    } else if (k === "excited") y = mid + (8 + 6 * Math.sin(t * 9)) * Math.sin(px / 4.5);
    else y = mid + 9 * Math.sin(px / 7);
    d += ` L${px} ${Math.round(Math.max(2, Math.min(34, y)))}`;
  }
  return d;
}

/** Line starts in the mood colour and ends cobalt. */
const LINE_FROM: Record<Kind, string> = { nervous: "#B45309", excited: "#E0A526", calm: "#9DB8FF" };

/** I8 · Speaking feeling (Q18): nervous / excited / calm. */
export function I8Body({ st, next }: ScreenProps) {
  const k = i8Kind(st.answers);
  const v = I8_VARIANTS[k];
  const c = I8[k];
  return (
    <Frame st={st}>
      <Scene
        src={v.scene}
        alt={v.alt}
        height={320}
        inset={[12, 14]}
        imgHeight={250}
        cool={k === "nervous"}
        className={sh.figure}
      >
        <div className={x.pulseBar}>
          <span className={cx(x.breathe, x[k])} aria-hidden="true">
            <Img src={obj(v.badge)} />
          </span>
          <svg
            viewBox="0 0 200 36"
            width="200"
            height="36"
            aria-hidden="true"
            className={x.line}
            preserveAspectRatio="none"
          >
            <defs>
              <linearGradient id="g8" x1="0" x2="1" y1="0" y2="0">
                <stop offset="0" stopColor={LINE_FROM[k]} />
                <stop offset="1" stopColor="#1F4FD8" />
              </linearGradient>
            </defs>
            <path
              className={x.drawLine}
              pathLength={1}
              d={heartLine(k)}
              fill="none"
              stroke="url(#g8)"
              strokeWidth="3"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
          <span className={x.tag}>{c.tag}</span>
        </div>
      </Scene>
      <h1 className={cx(ui.title, ui.balance, sh.titleAfterCard)}>{c.title}</h1>
      <p className={cx(ui.body, sh.lead)}>{c.body}</p>
      <Continue next={next} />
    </Frame>
  );
}
