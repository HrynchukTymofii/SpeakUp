"use client";

import { PLAN } from "@/content/screens";
import { addDays, fmt, planEnd, today } from "@/lib/quiz/logic";
import type { Answers } from "@/lib/quiz/types";
import { cx, fill, ui } from "../ui/ui";
import x from "./NowGoal.module.css";

/** Navy "Now → Goal" card: dotted cobalt curve from an ink dot (now) to the goal with real dates (R2 + paywall). */
export function NowGoal({
  answers,
  now,
  goal,
  compact,
  className,
}: {
  answers: Answers;
  now: string;
  goal: string;
  compact?: boolean;
  className?: string;
}) {
  const t = today();
  const end = planEnd(answers);
  const span = Math.round((end.getTime() - t.getTime()) / 864e5);
  const d1 = addDays(t, Math.round(span / 3));
  const d2 = addDays(t, Math.round((2 * span) / 3));
  const curve = compact
    ? "M14 80 C 110 80, 170 62, 210 40 S 280 16, 298 14"
    : "M14 100 C 110 100, 170 78, 210 52 S 280 20, 298 18";
  return (
    <section
      aria-label="Now and goal"
      className={cx(ui.navy, x.nowGoal, compact && x.compact, className)}
    >
      {!compact && <span aria-hidden="true" className={x.greenLight} />}
      <div className={x.ngRow}>
        <div className={x.ngCol}>
          <span className={x.ngKey}>{PLAN.now}</span>
          <span className={x.ngVal}>{now}</span>
        </div>
        <div className={cx(x.ngCol, x.right)}>
          <span className={cx(x.ngKey, x.green)}>{PLAN.goal}</span>
          <span className={x.ngVal}>{goal}</span>
        </div>
      </div>
      <svg
        viewBox={compact ? "0 0 314 96" : "0 0 314 120"}
        width="100%"
        height={compact ? 96 : 120}
        role="img"
        aria-label={fill(PLAN.path, { date: fmt(end) })}
        className={x.curve}
      >
        {!compact && (
          <>
            <defs>
              <mask id="reveal">
                <path
                  className={x.curveMask}
                  pathLength={1}
                  d={curve}
                  fill="none"
                  stroke="#FFFFFF"
                  strokeWidth="10"
                  strokeLinecap="round"
                />
              </mask>
            </defs>
            <g stroke="rgba(255,255,255,0.08)" strokeWidth="1">
              <path d="M14 0V120M108 0V120M202 0V120M298 0V120" />
            </g>
          </>
        )}
        <path
          mask={compact ? undefined : "url(#reveal)"}
          d={curve}
          fill="none"
          stroke="var(--navy-icon)"
          strokeWidth={compact ? 2.5 : 3}
          strokeLinecap="round"
          strokeDasharray={compact ? "1 7" : "1 8"}
        />
        <circle
          cx="14"
          cy={compact ? 80 : 100}
          r="7"
          fill="var(--navy)"
          stroke="var(--navy-muted)"
          strokeWidth="3"
        />
        {compact ? (
          <circle cx="298" cy="14" r="8" fill="#4ADE80" />
        ) : (
          <>
            <circle cx="108" cy="94" r="4" fill="var(--navy-icon)" />
            <circle cx="202" cy="57" r="4" fill="var(--navy-icon)" />
            <g className={x.goalPop}>
              <circle cx="298" cy="18" r="17" fill="rgba(74,222,128,0.18)" />
              <image href="/img/objects/target.webp" x="280" y="0" width="36" height="36" />
            </g>
          </>
        )}
      </svg>
      {compact ? (
        <div className={x.ends}>
          <span>{fill(PLAN.todayDate, { date: fmt(t) })}</span>
          <span>{fmt(end)}</span>
        </div>
      ) : (
        <div className={x.axis}>
          <span>{PLAN.today}</span>
          <span className={x.center}>{fmt(d1)}</span>
          <span className={x.center}>{fmt(d2)}</span>
          <span className={x.goalDate}>{fmt(end)}</span>
        </div>
      )}
    </section>
  );
}
