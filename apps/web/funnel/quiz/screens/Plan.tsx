"use client";

import { NowGoal } from "@/funnel/quiz/components/funnel/NowGoal";
import { Icon } from "@/funnel/quiz/components/ui/Icon";
import { PrimaryButton, Rich, cx, fill, ui } from "@/funnel/quiz/components/ui/ui";
import { EVENT } from "@/funnel/quiz/content/quiz";
import { PLAN } from "@/funnel/quiz/content/screens";
import {
  eventKind,
  focusLabel,
  goalLabel,
  nowLabel,
  planBlocks,
  planHeadlineParts,
  planType,
  tones,
} from "@/funnel/quiz/lib/quiz/logic";
import { Frame, visited, type ScreenProps } from "./shared/Frame";
import x from "./Plan.module.css";

/** PLAN · Headline with the ready-by date, Now → Goal curve, week/day blocks. Scrolls; sticky CTA. */
export function Plan({ st, next }: ScreenProps) {
  const a = st.answers;
  const path = visited(st);
  const [lead, by] = planHeadlineParts(a);
  const blocks = planBlocks(a, path);
  const t = tones(a);
  const focus = focusLabel(a);
  const k = eventKind(a);
  return (
    <Frame st={st}>
      <h1 className={x.planTitle}>
        <span className={x.lead}>{lead}</span> {by && <span>{by}</span>}
      </h1>
      <div className={x.infoChips}>
        <span className={x.infoChip}>{fill(PLAN.minutes, { min: a.Q22 ?? "10" })}</span>
        {t.length > 0 && (
          <span className={x.infoChip}>{fill(PLAN.sound, { tones: t.join(" and ") })}</span>
        )}
        {focus && (
          <span className={cx(x.infoChip, x.infoChipFocus)}>{fill(PLAN.focus, { focus })}</span>
        )}
      </div>

      <NowGoal answers={a} now={nowLabel(a, path)} goal={goalLabel(a, path)} />

      <section className={cx(ui.card, x.blocks)} aria-label="Plan">
        <ol>
          {blocks.map((b, i) => (
            <li key={i} className={cx(x.block, i === 0 && x.blockFirst)}>
              <span className={x.blockNum}>{i + 1}</span>
              <span className={x.blockText}>
                <span className={x.blockTitle}>{b.focus}</span>
                <span className={x.blockWhen}>
                  {b.when}
                  {i === 0 && PLAN.startsToday}
                </span>
              </span>
            </li>
          ))}
        </ol>
      </section>

      {a.L_warm === "Yes" && (
        <p className={x.includes}>
          <span>
            <Icon name="clock" size={16} stroke={2.2} />
          </span>
          <span>
            <Rich text={PLAN.includes} />
          </span>
        </p>
      )}
      {planType(a) === "sprint" && a.Q22 === "5" && k && (
        <p className={x.note}>{fill(PLAN.sprintNote, { event: EVENT[k] })}</p>
      )}

      <div className={cx(ui.sticky, x.bar)}>
        <PrimaryButton onClick={next}>{PLAN.cta}</PrimaryButton>
      </div>
    </Frame>
  );
}
