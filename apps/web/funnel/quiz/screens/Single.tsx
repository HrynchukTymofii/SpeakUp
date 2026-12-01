"use client";

import { useState } from "react";
import type { Answers, Option } from "@/funnel/quiz/lib/quiz/types";
import { setAnswer } from "@/funnel/quiz/lib/store";
import { Frame, type ScreenProps } from "./shared/Frame";
import { OptionRows, OptionSheet, Title, usePick } from "./shared/parts";
import sh from "./shared/shared.module.css";

/**
 * Single choice with object tiles (Q3, Q5, Q6, Q9, Q12, Q14, Q17–Q20) or plain rows (Q11).
 * An option with a `sheet` (Q11 "Yes, more than once", Q14 "I hated it") opens it before advancing.
 */
export function Single({ st, next }: ScreenProps) {
  const id = st.cur;
  const pick = usePick(next);
  const [sheet, setSheet] = useState<Option | null>(null);
  const select = (o: Option) => () => setAnswer(id as keyof Answers, o.v as never);
  return (
    <Frame st={st}>
      <Title id={id} balance={id === "Q11"} />
      <div className={sh.options}>
        <OptionRows
          id={id}
          st={st}
          variant={id === "Q11" ? "plain" : "object"}
          muteLast={id === "Q20"}
          onPick={(o) => (o.sheet ? pick(select(o), () => setSheet(o), 200) : pick(select(o)))}
        />
      </div>
      {sheet && <OptionSheet o={sheet} onContinue={next} />}
    </Frame>
  );
}
