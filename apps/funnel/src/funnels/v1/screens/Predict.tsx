"use client";

import { cx, fill, ui } from "@/components/ui/ui";
import { fmt } from "@/lib/quiz/logic";
import { COPY } from "../content";
import { planEnd, planWeeks } from "../logic";
import { GrowthChart } from "./GrowthChart";
import { Continue, Frame, type V1Props } from "./parts";
import v from "./v1.module.css";

/** After "How much time…": the date they'll get there, from the minutes they chose (VocalImage "We predict you'll"). */
export function Predict({ st, next }: V1Props) {
  const P = COPY.predict;
  const a = st.answers;
  const weeks = planWeeks(a);
  return (
    <Frame st={st}>
      <h1 className={cx(ui.title, v.predictTitle)}>{P.title}</h1>
      <p className={v.predictSub}>{fill(P.sub, { date: fmt(planEnd(a)) })}</p>
      <div className={v.predictChart}>
        <GrowthChart
          tone="predict"
          start={P.start}
          end={P.end}
          axis={[P.today, fill(P.weeks, { n: weeks })]}
        />
      </div>
      <p className={cx(ui.small, v.predictNote)}>
        {fill(P.caption, { min: a.minutes_per_day ?? "10" })}
      </p>
      <Continue next={next} />
    </Frame>
  );
}
