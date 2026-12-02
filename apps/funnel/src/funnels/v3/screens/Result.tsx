"use client";

import { cap } from "../engine";
import { READINGS, readings, score, target } from "../gap/score";
import { fmtDate, minutes, nextYour, planDate, soundGoal } from "../shared";
import type { Answers, ResultStep } from "../types";
import { ReadingBar, useCountUp } from "./Beats";
import { GrowthChart } from "../../v1/screens/GrowthChart";
import { Cta, Shell, type V3Props } from "./parts";
import { BeforeAfter, Ring } from "./Visuals";
import s from "./v3.module.css";

/** The Gap's headline figure: the score now on a gauge that runs on to the target. */
export function ScoreNow({ a }: { a: Answers }) {
  const now = useCountUp(score(a), 1200);
  const goal = useCountUp(target(a), 1200, 700);
  return (
    <div className={s.scores}>
      <Ring value={now} target={goal}>
        <p className={s.scoreNum}>{now}</p>
        <p className={s.scoreLabel}>heard today</p>
      </Ring>
      <p className={s.scoreGoal}>
        Target <b>{goal}</b> by {fmtDate(planDate(a))}
      </p>
    </div>
  );
}

function MomentResult({ st, def, step, c, next }: V3Props<ResultStep>) {
  const a = c.a;
  return (
    <Shell st={st} def={def} step={step}>
      <h1 className={s.resultTitle}>
        {c.name ? `${c.name}, your plan is ready.` : "Your plan is ready."}
      </h1>
      <BeforeAfter a={a} />
      <GrowthChart
        tone="predict"
        start="Today"
        end={cap(soundGoal(a))}
        axis={["Today", fmtDate(planDate(a))]}
      />
      <dl className={s.facts}>
        <div>
          <dt>Every day</dt>
          <dd>{minutes(a)} minutes</dd>
        </div>
        <div>
          <dt>Built for</dt>
          <dd>{cap(nextYour(a))}</dd>
        </div>
      </dl>
      <Cta onClick={next}>See my plan</Cta>
    </Shell>
  );
}

function GapResult({ st, def, step, c, next }: V3Props<ResultStep>) {
  const a = c.a;
  const r = readings(a);
  return (
    <Shell st={st} def={def} step={step}>
      <h1 className={s.resultTitle}>{score(a)} of every 100 things you mean get heard.</h1>
      <ScoreNow a={a} />
      <ul className={s.readings}>
        {READINGS.map((k, i) => (
          <ReadingBar key={k} k={k} value={r[k]} i={i} />
        ))}
      </ul>
      <p className={s.resultNote}>
        This is a reading of your answers, not a measurement of your voice. The target assumes{" "}
        {minutes(a)} minutes of practice a day; it is a goal, not a guarantee.
      </p>
      <Cta onClick={next}>See my plan</Cta>
    </Shell>
  );
}

export function Result(p: V3Props<ResultStep>) {
  return p.def.id === "v3-gap" ? <GapResult {...p} /> : <MomentResult {...p} />;
}
