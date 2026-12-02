"use client";

import type { CSSProperties, ReactNode } from "react";
import { Img, cx, obj } from "@/components/ui/ui";
import { videos } from "@/lib/preload";
import { sceneAhead, scenePath, scenes } from "../art";
import { lastNext } from "../plan";
import { fmtDate, planDate } from "../shared";
import type { Answers, Art } from "../types";
import s from "./v3.module.css";

/** Bar heights (30–100 %) that look like speech and are the same on every render. */
const wave = (n: number, seed = 0) =>
  Array.from({ length: n }, (_, i) => 30 + (((i + seed) * 53 + ((i + seed) % 4) * 19) % 70));

/** An illustration on a soft tile. `dim` greys it a little: the moment that went wrong. */
export function Scene({ name, dim, small }: { name: string; dim?: boolean; small?: boolean }) {
  return (
    <div className={cx(s.scene, dim && s.sceneDim, small && s.sceneSmall)}>
      <Img src={scenePath(name)} priority />
    </div>
  );
}

/**
 * Two waveforms, one under the other. "missing": the second loses some of its bars (what you mean / what they
 * hear). "thin": the second is the same shape, smaller (the voice in your head / the one in the room).
 */
export function Voices({
  labels,
  mode = "thin",
}: {
  labels: [string, string];
  mode?: "missing" | "thin";
}) {
  const bars = wave(28);
  return (
    <div className={s.meter} aria-hidden="true">
      {labels.map((label, row) => (
        <div key={label} className={s.meterRow}>
          <span>{label}</span>
          <div
            className={cx(
              s.meterBars,
              row === 1 && (mode === "missing" ? s.meterHeard : s.meterThin),
            )}
          >
            {bars.map((h, i) => (
              <i key={i} style={{ height: `${h}%`, "--i": i } as CSSProperties} />
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

const MONTHS = ["J", "F", "M", "A", "M", "J", "J", "A", "S", "O", "N", "D"];

/** A year as twelve columns: one dot for each time something went unsaid that month. */
export function YearDots({ perMonth }: { perMonth: number }) {
  const n = Math.max(1, Math.min(20, perMonth));
  return (
    <div className={s.year} aria-hidden="true">
      {MONTHS.map((m, col) => (
        <div key={col} className={s.yearCol}>
          <div className={s.yearDots}>
            {Array.from({ length: n }, (_, row) => (
              <i key={row} style={{ "--d": `${col * 45 + row * 22}ms` } as CSSProperties} />
            ))}
          </div>
          <span>{m}</span>
        </div>
      ))}
    </div>
  );
}

/**
 * The practice loop as the app shows it: a take being recorded on the Stage and what you get back after it.
 * The numbers are an example and the card says so.
 */
export function Demo() {
  const bars = wave(34, 3);
  return (
    <figure className={s.demo} aria-label="Example of one practice take in the app">
      <div className={s.demoTop}>
        <span className={s.demoRec} aria-hidden="true" />
        <b>Take 2</b>
        <span>0:42</span>
      </div>
      <div className={s.demoWave} aria-hidden="true">
        {bars.map((h, i) => (
          <i key={i} style={{ height: `${h}%`, "--i": i } as CSSProperties} />
        ))}
      </div>
      <ul className={s.demoStats}>
        <li>
          <b>148</b>
          <span>words a minute</span>
        </li>
        <li>
          <b>3</b>
          <span>filler words</span>
        </li>
        <li>
          <b>6</b>
          <span>pauses</span>
        </li>
      </ul>
      <figcaption>An example take</figcaption>
    </figure>
  );
}

/** Any picture a step can ask for. */
export function ArtView({ art }: { art: Art }) {
  switch (art.kind) {
    case "scene":
      return <Scene name={art.name} />;
    case "object":
      return (
        <div className={s.object}>
          <Img src={obj(art.name)} priority />
        </div>
      );
    case "video":
      return (
        <video
          className={s.clip}
          src={videos.src(art.src)}
          autoPlay
          muted
          loop
          playsInline
          preload="metadata"
          aria-hidden="true"
        />
      );
    case "year":
      return <YearDots perMonth={art.perMonth} />;
    case "demo":
      return <Demo />;
    case "voices":
      return <Voices labels={art.labels} />;
  }
}

/** Gauge geometry: a 270° arc, open at the bottom. */
const R = 84;
const ARC = 2 * Math.PI * R * 0.75;
const FULL = 2 * Math.PI * R;

/** A gauge from 0 to 100. With a target, a lighter arc runs on to where the plan aims. */
export function Ring({
  value,
  target,
  children,
}: {
  value: number;
  target?: number;
  children: ReactNode;
}) {
  const dash = (v: number) => `${(ARC * Math.max(0, Math.min(100, v))) / 100} ${FULL}`;
  return (
    <div className={s.ring}>
      <svg viewBox="0 0 200 200" aria-hidden="true">
        <g transform="rotate(135 100 100)">
          <circle cx="100" cy="100" r={R} className={s.ringTrack} strokeDasharray={dash(100)} />
          {target != null && (
            <circle
              cx="100"
              cy="100"
              r={R}
              className={s.ringTarget}
              strokeDasharray={dash(target)}
            />
          )}
          <circle cx="100" cy="100" r={R} className={s.ringFill} strokeDasharray={dash(value)} />
        </g>
      </svg>
      <div className={s.ringIn}>{children}</div>
    </div>
  );
}

/** The Moment's before / after: the scene as it went and as it can go, each with the visitor's own words. */
export function BeforeAfter({ a }: { a: Answers }) {
  const pair = lastNext(a);
  return (
    <div className={s.ba}>
      <figure className={s.baCard}>
        <Scene name={scenes(a).neg} dim small />
        <figcaption>
          <b>Last time</b>
          <span>{pair.last}</span>
        </figcaption>
      </figure>
      <figure className={cx(s.baCard, s.baNext)}>
        <Scene name={sceneAhead(a)} small />
        <figcaption>
          <b>By {fmtDate(planDate(a))}</b>
          <span>{pair.next}</span>
        </figcaption>
      </figure>
    </div>
  );
}
