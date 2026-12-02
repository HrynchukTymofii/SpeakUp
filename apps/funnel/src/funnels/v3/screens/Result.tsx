"use client";

import { cap } from "../engine";
import { READINGS, readings, score, target } from "../gap/score";
import { lastNext } from "../plan";
import { fmtDate, minutes, nextYour, planDate, soundGoal } from "../shared";
import type { Answers, ResultStep } from "../types";
import { ReadingBar, useCountUp } from "./Beats";
import { Cta, Shell, type V3Props } from "./parts";
import s from "./v3.module.css";

/** The Moment's before / after pair, in the visitor's own terms (also heads its paywall). */
export function LastNext({ a }: { a: Answers }) {
  const pair = lastNext(a);
  return (
    <dl className={s.pair}>
      <div>
        <dt>Last time</dt>
        <dd>{pair.last}</dd>
      </div>
      <div className={s.pairNext}>
        <dt>By {fmtDate(planDate(a))}</dt>
        <dd>
          <span>{pair.next}</span>
        </dd>
      </div>
    </dl>
  );
}

/** The Gap's headline figure: the score now and the target, counted up once. */
export function ScoreNow({ a }: { a: Answers }) {
  const now = useCountUp(score(a), 1200);
  const goal = useCountUp(target(a), 1200, 700);
  return (
    <div className={s.scores}>
      <div>
        <p className={s.scoreNum}>{now}</p>
        <p className={s.scoreLabel}>Heard today</p>
      </div>
      <svg className={s.scoreArrow} viewBox="0 0 48 24" aria-hidden="true">
        <path d="M2 12h40M34 4l9 8-9 8" />
      </svg>
      <div className={s.scoreGoal}>
        <p className={s.scoreNum}>{goal}</p>
        <p className={s.scoreLabel}>Target by {fmtDate(planDate(a))}</p>
      </div>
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
      <LastNext a={a} />
      <dl className={s.facts}>
        <div>
          <dt>Every day</dt>
          <dd>{minutes(a)} minutes</dd>
        </div>
        <div>
          <dt>Your voice</dt>
          <dd>{cap(soundGoal(a))}</dd>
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
