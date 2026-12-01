"use client";

import { Bars, cx, jit, ui } from "@/funnel/quiz/components/ui/ui";
import { i1Scene } from "@/funnel/quiz/content/images";
import { I1 } from "@/funnel/quiz/content/screens";
import { Frame, type ScreenProps } from "./shared/Frame";
import { Continue, Scene } from "./shared/parts";
import sh from "./shared/shared.module.css";

const BARS = Array.from({ length: 9 }, (_, i) =>
  Math.max(4, Math.round(4 + 20 * Math.pow(i / 8, 0.8) * jit(i, 2, 0.5))),
);
const COLORS = BARS.map((_, i) => (i / 8 < 0.25 ? "#A1A1AA" : "#1F4FD8"));

/** I1 · "This is where it counts": scene by goal + gender, waveform bubble opens once. */
export function I1Start({ st, next }: ScreenProps) {
  const [src, alt] = i1Scene(st.answers);
  return (
    <Frame st={st}>
      <Scene src={src} alt={alt} height={320} inset={[14, 10]} className={sh.figure}>
        <span className={sh.waveBubble} aria-hidden="true">
          <Bars heights={BARS} colors={COLORS} delay={300} step={50} />
        </span>
      </Scene>
      <h1 className={cx(ui.title, sh.titleAfterCard)}>{I1.title}</h1>
      <p className={cx(ui.body, sh.lead)}>{I1.body[st.answers.Q3 ?? "work"]}</p>
      <Continue next={next} />
    </Frame>
  );
}
