"use client";

import { Icon } from "@/funnel/quiz/components/ui/Icon";
import { Img, PrimaryButton, Rich, cx, fill, jit, obj, ui } from "@/funnel/quiz/components/ui/ui";
import { youPortrait } from "@/funnel/quiz/content/images";
import { PROFILES } from "@/funnel/quiz/content/quiz";
import { RESULT } from "@/funnel/quiz/content/screens";
import { SIGNALS_MAX, gap, ranking, topHabitChips } from "@/funnel/quiz/lib/quiz/logic";
import { Frame, visited, type ScreenProps } from "./shared/Frame";
import { useCountUp } from "./shared/parts";
import sh from "./shared/shared.module.css";
import x from "./Result.module.css";

const BAR_HEIGHTS = Array.from({ length: SIGNALS_MAX }, (_, i) =>
  Math.round(12 + 32 * jit(i, 2, 0.55)),
);

/** RESULT · Profile, Sound Gap meter, what people hear vs what's true, top habits. Scrolls; sticky CTA. */
export function Result({ st, next }: ScreenProps) {
  const path = visited(st);
  const { primary, secondary } = ranking(st.answers, path);
  const P = PROFILES[primary];
  const g = gap(st.answers, path);
  const habits = topHabitChips(st.answers, path);
  const count = useCountUp(g.signals, 700, 350);
  return (
    <Frame st={st}>
      <span className={cx(ui.label, x.label)}>{RESULT.label}</span>
      <section className={cx(ui.navy, x.hero)}>
        <span className={x.glow} aria-hidden="true" />
        <Img src={youPortrait(st.answers)} className={x.portrait} priority />
        <Img src={obj("book-sound")} className={x.book} />
        <div className={x.heroText}>
          <span className={x.youre}>{RESULT.youre}</span>
          <h1 className={x.heroName}>{P.name}</h1>
          <p className={x.tag}>{P.tag}</p>
          {secondary && (
            <p className={x.secondary}>
              <Rich text={fill(RESULT.withABit, { name: PROFILES[secondary].name })} />
            </p>
          )}
        </div>
      </section>

      <section className={cx(ui.card, x.gapCard)} aria-label="Sound Gap">
        <p className={x.showed}>
          <span aria-hidden="true">
            <Rich text={fill(RESULT.showed, { n: count, max: SIGNALS_MAX })} />
          </span>
          <span className="sr-only">
            {fill(RESULT.showed, { n: g.signals, max: SIGNALS_MAX }).replace(/\*/g, "")}
          </span>
        </p>
        <div className={x.gapBars} aria-hidden="true">
          {BAR_HEIGHTS.map((h, i) => {
            const on = i < g.signals;
            return (
              <span
                key={i}
                className={cx(
                  on && x.gapBarLit,
                  on ? (i < 7 ? x.barLight : x.barCobalt) : x.barOff,
                )}
                style={{ height: h, animationDelay: `${350 + i * 50}ms` }}
              />
            );
          })}
        </div>
        <div
          className={x.gapMeter}
          role="img"
          aria-label={fill(RESULT.gapAria, { level: g.level })}
        >
          {RESULT.levels.map((l) => (
            <span key={l} className={l === g.level ? x.gapOn : undefined}>
              {l}
            </span>
          ))}
        </div>
      </section>

      <div className={x.truthGrid}>
        <div className={cx(ui.card, x.truth)}>
          <span className={x.truthHead}>
            <Icon name="ear" size={14} stroke={2.4} />
            {RESULT.hear}
          </span>
          <p className={x.truthText}>{P.hear}</p>
        </div>
        <div className={cx(ui.card, x.truth, x.trueCard)}>
          <span className={x.truthHead}>
            <Icon name="check" size={14} stroke={2.8} />
            {RESULT.truth}
          </span>
          <p className={x.truthText}>{P.truth}</p>
        </div>
      </div>

      {habits.length > 0 && (
        <>
          <h2 className={x.habitsTitle}>{RESULT.habits}</h2>
          <div className={x.habits}>
            {habits.map((h, i) => (
              <span key={h} className={cx(sh.habitChip, x.habit)}>
                <span className={x.habitNum}>{i + 1}</span>
                {h}
              </span>
            ))}
          </div>
        </>
      )}

      {st.answers.Q10 === "me" && (
        <blockquote className={x.gapQuote}>
          <Rich text={RESULT.writeGap} />
        </blockquote>
      )}
      <p className={cx(ui.small, sh.lead)}>{RESULT.footnote}</p>

      <div className={cx(ui.sticky, x.bar)}>
        <PrimaryButton onClick={next}>{RESULT.cta}</PrimaryButton>
      </div>
    </Frame>
  );
}
