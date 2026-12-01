"use client";

import { useEffect, useId, useState } from "react";
import { Icon } from "@/components/ui/Icon";
import { Bars, Img, PrimaryButton, Rich, cx, fill, obj, speechWave, ui } from "@/components/ui/ui";
import { prefersReducedMotion } from "@/lib/device";
import { MONTHS_LONG, addDays, fmt, today } from "@/lib/quiz/logic";
import { useCountUp } from "@/screens/shared/parts";
import { COPY, LEADERS, MOMENT_PHRASE } from "../content";
import { commitDates, daysLeft, momentDate, planDays, quietPerYear, scienceQuote } from "../logic";
import { Continue, Frame, type V1Props } from "./parts";
import sh from "@/screens/shared/shared.module.css";
import cal from "@/screens/I10Days.module.css";
import own from "@/screens/I6OwnVoice.module.css";
import v from "./v1.module.css";

/** 5 · Science reflection (dark): short clip, then a line picked from screen 3 with the research it's based on. */
export function Science({ st, next }: V1Props) {
  const S = COPY.science;
  const q = scienceQuote(st.answers);
  return (
    <Frame st={st} dark>
      {S.video ? (
        <video
          className={v.sciVideo}
          src={S.video}
          autoPlay
          muted
          loop
          playsInline
          preload="metadata"
          aria-hidden="true"
        />
      ) : (
        <div className={cx(v.sciVideo, v.sciVideoEmpty)} data-video="placeholder">
          <span className={v.sciPlay}>
            <Icon name="play" size={22} stroke={2.2} />
          </span>
          {S.videoPlaceholder}
        </div>
      )}
      <h1 className={v.sciQuote}>{q.quote}</h1>
      <p className={v.sciSource}>
        {S.basedOn} {q.source}
      </p>

      <div className={cx(ui.sticky, v.sciSticky)}>
        <PrimaryButton onClick={next} onNavy>
          {COPY.continue}
        </PrimaryButton>
      </div>
    </Frame>
  );
}

/** Reflection after the personality question: a silent looping video, then a title and line tailored to the answer. */
export function PersonalityFit({ st, next }: V1Props) {
  const F = COPY.personalityFit[st.answers.personality ?? "both"];
  return (
    <Frame st={st} dark>
      <video
        className={v.fitVideo}
        src={COPY.personalityFit.video}
        autoPlay
        muted
        loop
        playsInline
        preload="auto"
        aria-hidden="true"
      />
      <h1 className={cx(v.darkTitle, sh.titleAfterFigure)}>{F.title}</h1>
      <p className={cx(v.darkSub, sh.lead)}>{F.body}</p>
      <Continue next={next} onNavy />
    </Frame>
  );
}

/**
 * Two-line confidence chart (with Unmuted daily vs doing nothing), drawn for the navy reflection style. Off screen 5
 * for now; the owner wants it back right before the paywall.
 */
export function ConfidenceChart() {
  const C = COPY.science.chart;
  const g = useId();
  return (
    <figure className={cx(ui.card, v.sciChart)} role="img" aria-label={C.aria}>
      <div className={v.sciPlot}>
        <svg viewBox="0 0 320 172" width="100%" aria-hidden="true">
          <defs>
            <linearGradient id={`${g}up`} x1="0" x2="1" y1="0" y2="0">
              <stop offset="0" stopColor="var(--navy-icon)" />
              <stop offset="1" stopColor="var(--good-on-stage)" />
            </linearGradient>
            <linearGradient id={`${g}down`} x1="0" x2="1" y1="0" y2="0">
              <stop offset="0" stopColor="var(--navy-icon)" />
              <stop offset="1" stopColor="var(--navy-muted)" />
            </linearGradient>
            <linearGradient id={`${g}fill`} x1="0" x2="0" y1="0" y2="1">
              <stop offset="0" stopColor="var(--good-on-stage)" stopOpacity="0.22" />
              <stop offset="1" stopColor="var(--good-on-stage)" stopOpacity="0" />
            </linearGradient>
          </defs>
          {[30, 64, 98, 132].map((y) => (
            <line key={y} className={v.sciGrid} x1="0" x2="320" y1={y} y2={y} />
          ))}
          <line className={v.sciBase} x1="0" x2="320" y1="166" y2="166" />
          <line className={v.sciStem} x1="28" x2="28" y1="120" y2="166" />
          <line className={cx(v.sciStem, v.sciStemEnd)} x1="288" x2="288" y1="40" y2="166" />
          <path
            className={v.sciArea}
            d="M28 120 C 72 118, 92 80, 150 84 S 236 76, 288 40 L 288 166 L 28 166 Z"
            fill={`url(#${g}fill)`}
          />
          <path
            className={v.sciLine}
            d="M28 120 C 90 122, 140 146, 206 148"
            stroke={`url(#${g}down)`}
            pathLength={1}
          />
          <path
            className={cx(v.sciLine, v.sciLineUp)}
            d="M28 120 C 72 118, 92 80, 150 84 S 236 76, 288 40"
            stroke={`url(#${g}up)`}
            pathLength={1}
          />
          <circle className={v.sciStart} cx="28" cy="120" r="8" />
          <circle className={cx(v.sciEnd, v.sciEndDown)} cx="206" cy="148" r="7" />
          <circle className={cx(v.sciEnd, v.sciEndUp)} cx="288" cy="40" r="9" />
        </svg>
        <span className={cx(v.sciTag, v.sciTagUp)}>{C.with}</span>
        <span className={cx(v.sciTag, v.sciTagDown)}>{C.without}</span>
      </div>
      <div className={v.sciAxis}>
        <span>{C.today}</span>
        <span>{C.month}</span>
      </div>
    </figure>
  );
}

const PULSE = speechWave(26, 46, 2, 5);

/** 8 · A line about the first leader picked, with a speaking silhouette and a pulsing wave. */
export function LeaderLine({ st, next }: V1Props) {
  const first = LEADERS.find((l) => l.v === st.answers.role_models?.[0]);
  return (
    <Frame st={st} dark>
      <figure className={v.speaker} aria-hidden="true">
        <span className={cx(ui.navyLight, v.speakerLight)} />
        <Img src={obj("profile-speaking")} className={v.speakerImg} />
        <Bars heights={PULSE} colors="#9DB8FF" className={v.pulse} />
      </figure>
      <h1 className={cx(v.darkTitle, sh.titleAfterFigure)}>
        {first?.line ?? COPY.leaderLine.fallback}
      </h1>
      <p className={cx(v.darkSub, sh.lead)}>{COPY.leaderLine.sub}</p>
      <Continue next={next} onNavy />
    </Frame>
  );
}

const INNER = Array.from({ length: 10 }, (_, i) =>
  Math.round(14 + 22 * Math.pow(Math.sin(Math.PI * (0.08 + (0.84 * i) / 9)), 1.4)),
);
const OUTER = speechWave(16, 44, 4, 4, 0.6, 0.4);

/** 12 · You've never really heard your own voice: inside your head vs through the air. Two lines of text. */
export function OwnVoice({ st, next }: V1Props) {
  const O = COPY.ownVoice;
  return (
    <Frame st={st}>
      <figure className={own.hearGrid} role="img" aria-label={O.figure}>
        <div className={cx(own.hearCard, own.hearInner)}>
          <span className={cx(own.hearPill, own.pillInner)}>
            <i />
            {O.inner.pill}
          </span>
          <Img src={obj("larynx")} className={own.larynx} />
          <span className={cx(own.hearCap, own.capInner)}>{O.inner.cap}</span>
          <div className={own.waveSlot}>
            <Bars
              heights={INNER}
              colors="#E0A526"
              width={6}
              gap={4}
              delay={200}
              step={40}
              className={own.innerWave}
            />
          </div>
          <span className={cx(own.hearFoot, own.footInner)}>{O.inner.foot}</span>
        </div>
        <div className={cx(own.hearCard, own.hearOuter)}>
          <span className={cx(own.hearPill, own.pillOuter)}>
            <i />
            {O.outer.pill}
          </span>
          <Img src={obj("mouth-waves")} className={own.mouth} />
          <span className={own.travelSlot} aria-hidden="true">
            <span className={own.travel} />
          </span>
          <Img src={obj("ear-waves")} className={own.ear} />
          <span className={cx(own.hearCap, own.capOuter)}>{O.outer.cap}</span>
          <div className={own.waveSlot}>
            <Bars heights={OUTER} colors="#1F4FD8" delay={300} />
          </div>
          <span className={cx(own.hearFoot, own.cobalt)}>{O.outer.foot}</span>
        </div>
      </figure>
      <h1 className={cx(ui.title, sh.titleAfterFigure)}>{O.title}</h1>
      <p className={cx(ui.kicker, ui.cobalt, sh.lead)}>{O.body}</p>
      <Continue next={next} />
    </Frame>
  );
}

const LOOP = speechWave(40, 70, 9, 6);
const STEP_MS = 1600;

/**
 * 16 and 29 · One dark screen whose headline changes every ~1.5 s (VocalImage 18, Woofz 24–27).
 * The CTA appears after the last line; with reduced motion every line shows at once.
 */
function ChangingText({
  st,
  next,
  lines,
  cta,
}: V1Props & {
  lines: string[];
  cta: string;
}) {
  const reduced = prefersReducedMotion();
  const [i, setI] = useState(reduced ? lines.length - 1 : 0);
  useEffect(() => {
    if (i >= lines.length - 1) return;
    const t = setTimeout(() => setI((n) => n + 1), STEP_MS);
    return () => clearTimeout(t);
  }, [i, lines.length]);
  const done = i >= lines.length - 1;
  return (
    <Frame st={st} dark>
      <div className={v.loopWave} aria-hidden="true">
        <Bars heights={LOOP} colors="#9DB8FF" width={4} gap={4} className={v.loopBars} />
      </div>
      <div className={v.changing} aria-live="polite">
        {reduced ? (
          lines.map((l) => (
            <p key={l} className={v.changingLine}>
              {l}
            </p>
          ))
        ) : (
          <p key={i} className={cx(v.changingLine, v.changingIn)}>
            {lines[i]}
          </p>
        )}
      </div>
      <div className={v.dots} aria-hidden="true">
        {lines.map((l, n) => (
          <span key={l} className={cx(v.dot, n <= i && v.dotOn)} />
        ))}
      </div>
      <div className={cx(ui.cta, v.lateCta, done && v.lateCtaOn)}>
        <PrimaryButton onNavy onClick={next} disabled={!done} tabIndex={done ? 0 : -1}>
          {cta}
        </PrimaryButton>
      </div>
    </Frame>
  );
}

export function Wins(p: V1Props) {
  return <ChangingText {...p} lines={COPY.wins} cta={COPY.continue} />;
}

export function Commit(p: V1Props) {
  const { early, end } = commitDates(p.st.answers);
  const lines = COPY.commit.lines.map((l) => fill(l, { early: fmt(early), date: fmt(end) }));
  return <ChangingText {...p} lines={lines} cta={COPY.commit.cta} />;
}

/** 18 · Cost of staying quiet: dark full screen, a number counting up and a grid of dots filling in. */
export function QuietCost({ st, next }: V1Props) {
  const total = quietPerYear(st.answers);
  const n = useCountUp(total, 1200, 200);
  const dots = Math.min(total, 144);
  return (
    <Frame st={st} dark>
      <div className={v.costTop}>
        <span className={v.costNum} aria-hidden="true">
          {n}
        </span>
        <h1 className={v.darkTitle}>
          <span className="sr-only">{total} </span>
          {COPY.quietCost.title}
        </h1>
      </div>
      <div className={v.dotGrid} aria-hidden="true">
        {Array.from({ length: dots }, (_, i) => (
          <i key={i} style={{ animationDelay: `${200 + (i * 1000) / dots}ms` }} />
        ))}
      </div>
      <p className={cx(v.darkSub, sh.lead)}>{COPY.quietCost.sub}</p>
      <Continue next={next} onNavy />
    </Frame>
  );
}

type Kind = "today" | "session" | "event" | "past" | "after";

/** Calendar from Monday of this week to the moment (≤ 6 weeks shown), or a 28-day strip without one. */
function calendar(end: Date | null, days: number) {
  const t = today();
  if (end) {
    const start = addDays(t, -((t.getDay() + 6) % 7));
    const shownEnd = days > 41 ? addDays(start, 41) : addDays(end, 6 - ((end.getDay() + 6) % 7));
    const cells: { key: string; n: number; kind: Kind; delay: number }[] = [];
    for (let c = start; c <= shownEnd; c = addDays(c, 1)) {
      const diff = Math.round((c.getTime() - t.getTime()) / 864e5);
      const kind: Kind =
        diff < 0
          ? "past"
          : diff === 0
            ? "today"
            : diff < days
              ? "session"
              : diff === days
                ? "event"
                : "after";
      cells.push({
        key: c.toISOString(),
        n: c.getDate(),
        kind,
        delay: Math.max(0, diff) * Math.min(50, 800 / days),
      });
    }
    const month =
      t.getMonth() === end.getMonth()
        ? MONTHS_LONG[t.getMonth()]
        : `${MONTHS_LONG[t.getMonth()]} – ${MONTHS_LONG[end.getMonth()]}`;
    return { cells, month };
  }
  const cells = Array.from({ length: 28 }, (_, i) => ({
    key: String(i),
    n: i + 1,
    kind: (i === 0 ? "today" : i === 27 ? "event" : "session") as Kind,
    delay: (i + 1) * 28,
  }));
  return { cells, month: "Your first 4 weeks" };
}

/** 21 · Enough time: calendar with a practice on each day, then three skills rising to the moment. */
export function EnoughTime({ st, next }: V1Props) {
  const E = COPY.enoughTime;
  const end = momentDate(st.answers);
  const days = daysLeft(st.answers);
  const total = planDays(st.answers);
  const { cells, month } = calendar(end, total);
  const moment = MOMENT_PHRASE[st.answers.big_moment ?? ""] ?? "";
  return (
    <Frame st={st}>
      <figure className={cal.cal} aria-hidden="true">
        <div className={cal.calHead}>
          <span className={cal.month}>{month}</span>
          <span className={cal.range}>{end ? fmt(end) : ""}</span>
        </div>
        <div className={cx(cal.calGrid, cells.length > 28 && cal.calDense)}>
          {["M", "T", "W", "T", "F", "S", "S"].map((w, i) => (
            <span key={i} className={cal.wd}>
              {w}
            </span>
          ))}
          {cells.map((c) => (
            <span
              key={c.key}
              className={cx(
                cal.cell,
                c.kind === "today" && cal.cellToday,
                c.kind === "session" && cal.cellSession,
                c.kind === "event" && cal.cellEvent,
              )}
            >
              {c.n}
              {c.kind === "today" && <i className={cal.dotToday} />}
              {c.kind === "session" && (
                <i
                  className={cx(cal.tick, cal.dotSession)}
                  style={{ animationDelay: `${c.delay}ms` }}
                />
              )}
              {c.kind === "event" && <i className={cx(cal.evGlow, cal.dotEvent)} />}
            </span>
          ))}
        </div>
      </figure>
      <h1 className={cx(ui.title, ui.balance, sh.titleAfterCard)}>
        {days ? <Rich text={fill(E.title, { days })} /> : E.titleNone}
      </h1>
      <p className={cx(ui.body, sh.lead)}>{days ? fill(E.sub, { days, moment }) : E.subNone}</p>
      <div className={cx(ui.card, v.skills)}>
        <svg viewBox="0 0 300 110" width="100%" height="110" role="img" aria-label={E.learnable}>
          {[
            ["M8 96 C 90 92, 170 60, 252 22", "#1F4FD8"],
            ["M8 100 C 90 98, 170 74, 252 46", "#16A34A"],
            ["M8 104 C 90 102, 170 88, 252 70", "#E0A526"],
          ].map(([d, c], i) => (
            <path
              key={i}
              className={v.skillLine}
              d={d}
              stroke={c}
              pathLength={1}
              style={{ animationDelay: `${200 + i * 180}ms` }}
            />
          ))}
        </svg>
        <span className={v.skillTags}>
          {E.lines.map((l, i) => (
            <span key={l} className={v[`tag${i}`]}>
              {l}
            </span>
          ))}
        </span>
        <span className={v.upAxis}>
          <span>{E.day0}</span>
          <span>{end ? fmt(end) : fmt(addDays(today(), 28))}</span>
        </span>
      </div>
      <p className={cx(ui.small, v.source)}>
        <Icon name="check" size={14} stroke={2.6} style={{ display: "inline", marginRight: 6 }} />
        {E.learnable}
      </p>
      <Continue next={next} />
    </Frame>
  );
}
