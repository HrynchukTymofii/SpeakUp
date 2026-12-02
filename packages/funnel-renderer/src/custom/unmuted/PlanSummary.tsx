import type { CustomBlockProps } from "../index";
import { COPY, PORTRAIT, fill } from "./content";
import s from "./custom.module.css";
import { GrowthChart } from "./GrowthChart";
import { LineIcon } from "./icons";
import { planAxisWeeks, planFacts, planWeeks, profileOf, readAnswers } from "./logic";

/**
 * The plan recap (v1 screen 28): the confidence chart over the plan's weeks, the speaking
 * profile, and one card of what the visitor told us with the habits to change first as its last
 * row. The goal voice is read from `goalKey`; the other answers from the definition's keys
 * (UNMUTED_KEYS).
 */
export function PlanSummary({ answers, props }: CustomBlockProps<"plan_summary">) {
  const P = COPY.plan;
  const a = readAnswers(answers, { voiceGoal: props.goalKey });
  const profile = profileOf(a);
  const weeks = planWeeks(a);
  const facts = planFacts(a);
  return (
    <div>
      <GrowthChart
        tone="plan"
        caption={P.chartCaption}
        start={P.now}
        end={fill(P.after, { n: weeks })}
        axis={planAxisWeeks(weeks).map((n) => fill(P.week, { n }))}
      />

      <h2 className={s.planH2}>{P.profileTitle}</h2>
      <section className={s.profile}>
        <img src={PORTRAIT[a.gender === "man" ? "man" : "woman"]} alt="" className={s.portrait} />
        <div className={s.profileText}>
          <span className={s.youre}>{P.youre}</span>
          <span className={s.profileName}>{profile.name}</span>
          <p className={s.profileTag}>{profile.tag}</p>
        </div>
      </section>

      <h2 className={s.planH2}>{P.factsTitle}</h2>
      <section className={s.factsCard} aria-label={P.factsTitle}>
        <dl className={s.facts}>
          {facts.map((f) => (
            <div key={f.label} className={s.fact}>
              <span className={s.factVisual} aria-hidden="true">
                {f.art ? (
                  <img src={f.art} alt="" className={s.factArt} />
                ) : f.photo ? (
                  <img src={f.photo} alt="" className={s.factPhoto} />
                ) : f.img ? (
                  <img src={f.img} alt="" className={s.factImg} />
                ) : f.icon ? (
                  <LineIcon name={f.icon} size={26} />
                ) : null}
              </span>
              <span className={s.factText}>
                <dt>{f.label}</dt>
                <dd>{f.value}</dd>
              </span>
            </div>
          ))}
        </dl>
        <div className={s.factHabits}>
          <span className={s.factHabitsLabel}>{P.habits}</span>
          <ol className={s.habits}>
            {profile.habits.map((h, i) => (
              <li key={h} className={s.habit}>
                <span className={s.habitNum} aria-hidden="true">
                  {i + 1}
                </span>
                {h}
              </li>
            ))}
          </ol>
        </div>
      </section>
    </div>
  );
}
