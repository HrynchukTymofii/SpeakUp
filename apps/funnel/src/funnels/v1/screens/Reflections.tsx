"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Icon } from "@/components/ui/Icon";
import { Img, PrimaryButton, cx, fill, obj, ui } from "@/components/ui/ui";
import { MONTHS_LONG } from "@/lib/quiz/logic";
import { useCountUp } from "@/screens/shared/parts";
import { videos } from "@/lib/preload";
import { COPY } from "../content";
import { commitDates, quietPerYear, scienceQuote } from "../logic";
import type { Answers } from "../types";
import { Continue, Frame, type V1Props } from "./parts";
import sh from "@/screens/shared/shared.module.css";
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
          src={videos.src(S.video)}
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
        src={videos.src(COPY.personalityFit.video)}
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

/** 22b · Learn from the best (RiseGuide), navy: great speakers aren't born, a short clip, then what the plan teaches. */
export function LeaderLine({ st, next }: V1Props) {
  const L = COPY.leaderLine;
  return (
    <Frame st={st} dark>
      <h1 className={cx(v.darkTitle, v.bestTitle)}>{L.title}</h1>
      {L.video ? (
        <video
          className={v.bestVideo}
          src={videos.src(L.video)}
          autoPlay
          muted
          loop
          playsInline
          preload="metadata"
          aria-hidden="true"
        />
      ) : (
        <div className={cx(v.bestVideo, v.payVideoEmpty)} data-video="placeholder">
          <span className={v.sciPlay}>
            <Icon name="play" size={22} stroke={2.2} />
          </span>
          {L.videoPlaceholder}
        </div>
      )}
      <p className={cx(v.darkSub, v.bestBody)}>{L.body}</p>
      <Continue next={next} onNavy />
    </Frame>
  );
}

/** 12d · Thanks for being honest (navy), after the three agree / disagree statements. */
export function Honest({ st, next }: V1Props) {
  const H = COPY.honest;
  return (
    <Frame st={st} dark>
      <div className={v.perceiveArt}>
        <Img src={obj(H.art)} className={v.perceiveImg} priority />
      </div>
      <div className={v.perceiveText}>
        <h1 className={v.darkTitle}>{H.title}</h1>
        <p className={v.darkSub}>{H.body}</p>
      </div>
      <Continue next={next} onNavy />
    </Frame>
  );
}

/**
 * 16 · "You don't hear your own voice" (dark; owner's ref: VocalImage's voice-confrontation screen): a picture, the
 * stat, why it happens, and the research it's based on.
 */
export function VoicePerception({ st, next }: V1Props) {
  const P = COPY.voicePerception;
  return (
    <Frame st={st} dark>
      <div className={cx(v.perceiveArt, v.perceiveClip)} data-art="voice">
        <video
          className={v.perceiveVideo}
          src={videos.src(P.video)}
          autoPlay
          muted
          loop
          playsInline
          preload="auto"
          aria-hidden="true"
        />
      </div>
      <div className={v.perceiveText}>
        <h1 className={v.darkTitle}>{P.title}</h1>
        <p className={v.darkSub}>{P.body}</p>
        <p className={v.sciSource}>{P.source}</p>
      </div>
      <Continue next={next} onNavy />
    </Frame>
  );
}

/** Screen 29's slides with the visitor's dates ("By January 17"). */
export function commitSlides(a: Answers, now = new Date()) {
  const { early, end } = commitDates(a, now);
  const long = (d: Date) => `${MONTHS_LONG[d.getMonth()]} ${d.getDate()}`;
  return COPY.commit.slides.map((s) => ({
    ...s,
    lead: fill(s.lead, { early: long(early), date: long(end) }),
  }));
}

/** Blank first; each slide lands (big + clear → normal), holds, then grows and fades out fast. */
export const COMMIT_TIMING = { blank: 500, land: 700, hold: 1500, leave: 350, last: 1000 };

/**
 * 29 · Commitment (owner's spec): a blank navy screen, then three slides that land from "in front of" the viewer:
 * each starts big and transparent and shrinks into place, holds, then grows and fades out fast before the next.
 * One second after "Let's go!" the paywall opens on its own. No button, no dots.
 */
export function Commit({ st, next }: V1Props) {
  const slides = commitSlides(st.answers);
  const T = COMMIT_TIMING;
  // -1 = blank screen; then the index of the slide on screen.
  const [i, setI] = useState(-1);
  const [leaving, setLeaving] = useState(false);
  const nextRef = useRef(next);
  useEffect(() => {
    nextRef.current = next;
  });
  useEffect(() => {
    const last = i === slides.length - 1;
    let t: ReturnType<typeof setTimeout>;
    if (i < 0) t = setTimeout(() => setI(0), T.blank);
    else if (last) t = setTimeout(() => nextRef.current(), T.land + T.last);
    else if (!leaving) t = setTimeout(() => setLeaving(true), T.land + T.hold);
    else
      t = setTimeout(() => {
        setLeaving(false);
        setI((n) => n + 1);
      }, T.leave);
    return () => clearTimeout(t);
  }, [i, leaving, slides.length, T]);
  const s = slides[i];
  return (
    <Frame st={st} dark>
      <div className={v.landing} aria-live="polite">
        {s && (
          <p key={i} className={cx(v.landLine, leaving ? v.landOut : v.landIn)}>
            {s.lead && <span className={v.landLead}>{s.lead}</span>}
            <span className={v.landMain}>{s.main}</span>
            {s.accent && <span className={v.landAccent}>{s.accent}</span>}
          </p>
        )}
      </div>
    </Frame>
  );
}

/** 18 · Cost of staying quiet: dark full screen, a number counting up and a grid of dots filling in. */
export function QuietCost({ st, next }: V1Props) {
  const total = quietPerYear(st.answers);
  const n = useCountUp(total, 1200, 200);
  const dots = Math.min(total, 144);
  return (
    <Frame st={st} dark>
      <Img src={COPY.quietCost.art} className={v.costArt} priority />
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

/** 18b · After "Never" stays quiet, in place of the cost screen: the owner's picture and a word of praise. */
export function QuietNever({ st, next }: V1Props) {
  const N = COPY.quietNever;
  return (
    <Frame st={st} dark>
      <Img src={N.art} className={v.costArt} priority />
      <div className={v.perceiveText}>
        <h1 className={v.darkTitle}>{N.title}</h1>
        <p className={v.darkSub}>{N.sub}</p>
      </div>
      <Continue next={next} onNavy />
    </Frame>
  );
}
