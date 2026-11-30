"use client";

import { cx, ui } from "@/funnel/quiz/components/ui/ui";
import { SCREENS } from "@/funnel/quiz/content/quiz";
import { Q7_SCENE } from "@/funnel/quiz/content/screens";
import { setAnswer } from "@/funnel/quiz/lib/store";
import { Frame, type ScreenProps } from "./shared/Frame";
import { OptionRows, Scene, usePick } from "./shared/parts";
import sh from "./shared/shared.module.css";

/** Q7 · Group talk: scene header + big rows with chevrons. */
export function Group({ st, next }: ScreenProps) {
  const pick = usePick(next);
  return (
    <Frame st={st}>
      <Scene
        src={Q7_SCENE.src}
        alt={Q7_SCENE.alt}
        height={236}
        inset={[12, 20]}
        className={sh.figure}
      />
      <h1 className={cx(ui.title, ui.balance, sh.titleAfterFigure)}>{SCREENS.Q7.title}</h1>
      <div className={sh.optionsTight}>
        <OptionRows
          id="Q7"
          st={st}
          variant="big"
          onPick={(o) => pick(() => setAnswer("Q7", o.v))}
        />
      </div>
    </Frame>
  );
}
