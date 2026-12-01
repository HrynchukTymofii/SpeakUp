"use client";

import { Img, cx, obj, ui } from "@/funnel/quiz/components/ui/ui";
import { I4_VARIANTS } from "@/funnel/quiz/content/images";
import { I4 } from "@/funnel/quiz/content/screens";
import { Frame, type ScreenProps } from "./shared/Frame";
import { Continue, Scene } from "./shared/parts";
import sh from "./shared/shared.module.css";

/** I4 · Reframe by group style (Q7): listen / talk / depends. */
export function I4Reframe({ st, next }: ScreenProps) {
  const k = (st.answers.Q7 as keyof typeof I4) || "depends";
  const v = I4_VARIANTS[k];
  const c = I4[k];
  return (
    <Frame st={st}>
      <Scene src={v.scene} alt={v.alt} height={300} inset={[16, 14]} className={sh.figure}>
        <span className={sh.badge} aria-hidden="true">
          <Img src={obj(v.badge)} />
        </span>
      </Scene>
      <h1 className={cx(ui.title, ui.balance, sh.titleAfterCard)}>{c.title}</h1>
      {c.body.map((p) => (
        <p key={p} className={cx(ui.body, sh.lead)}>
          {p}
        </p>
      ))}
      <Continue next={next} />
    </Frame>
  );
}
