import type { CustomBlockProps } from "../index";
import { COPY, fill } from "./content";
import s from "./custom.module.css";
import { quietPerYear, readAnswers } from "./logic";
import { useCountUp } from "./motion";

/** At most this many dots: "too many to count" is 144 a year. */
const MAX_DOTS = 144;

/**
 * What staying quiet costs (v1 screen 18, drawn on a dark screen): the monthly answer under
 * `answer` as a yearly count that counts up, and a grid with a dot for each time. Screen readers
 * get the number once, as a sentence.
 */
export function QuietCostCounter({ answers, props }: CustomBlockProps<"quiet_cost_counter">) {
  const total = quietPerYear(readAnswers(answers, { quietCount: props.answer }));
  const n = useCountUp(total, 1200, 200);
  const dots = Math.min(total, MAX_DOTS);
  return (
    <div>
      <p className={s.srOnly}>{fill(COPY.quietCost.label, { n: total })}</p>
      <p className={s.costNum} aria-hidden="true" data-testid="quiet-count">
        {n}
      </p>
      <div className={s.dotGrid} aria-hidden="true">
        {Array.from({ length: dots }, (_, i) => (
          <i key={i} style={{ animationDelay: `${200 + (i * 1000) / dots}ms` }} />
        ))}
      </div>
    </div>
  );
}
