import type { CustomBlockProps } from "../index";
import { COPY, fill } from "./content";
import s from "./custom.module.css";
import { GrowthChart } from "./GrowthChart";
import { planEnd, planWeeks, readAnswers, shortDate } from "./logic";

/**
 * "We predict you'll…" (after the minutes question): the date they'll get there, worked out from
 * the minutes answered under `minutesKey`, the curve to it, and what it's based on.
 */
export function PredictSummary({ answers, props }: CustomBlockProps<"predict_summary">) {
  const P = COPY.predict;
  const a = readAnswers(answers, { minutes: props.minutesKey });
  return (
    <div>
      <p className={s.predictSub}>{fill(P.sub, { date: shortDate(planEnd(a)) })}</p>
      <GrowthChart
        tone="predict"
        start={P.start}
        end={P.end}
        axis={[P.today, fill(P.weeks, { n: planWeeks(a) })]}
      />
      <p className={s.predictNote}>{fill(P.caption, { min: a.minutes ?? "10" })}</p>
    </div>
  );
}
