import { useId } from "react";
import s from "./custom.module.css";

/**
 * A rising "confidence" curve from a start dot to an end dot, tags over both and labels under the
 * axis (ported from apps/funnel v1 GrowthChart). Tone "predict" runs primary → success; "plan"
 * draws hollow dots and dark tags. The tags sit over the SVG at the dots' positions, so they stay
 * crisp text.
 */
export function GrowthChart({
  tone,
  start,
  end,
  axis,
  caption,
}: {
  tone: "predict" | "plan";
  start: string;
  end: string;
  axis: string[];
  caption?: string;
}) {
  const id = useId();
  const first = tone === "predict" ? "var(--fb-color-primary)" : "var(--fb-color-mutedText)";
  const last = "var(--fb-color-success)";
  return (
    <figure className={`${s.chart} ${tone === "plan" ? s.planTone : ""}`}>
      {caption && <figcaption className={s.chartCaption}>{caption}</figcaption>}
      <div className={s.plot}>
        <svg viewBox="0 0 320 180" width="100%" aria-hidden="true">
          <defs>
            <linearGradient id={`${id}line`} x1="0" x2="1" y1="0" y2="0">
              <stop offset="0" stopColor={first} />
              <stop offset="1" stopColor={last} />
            </linearGradient>
            <linearGradient id={`${id}band`} x1="0" x2="0" y1="0" y2="1">
              <stop offset="0" stopColor={last} stopOpacity="0.18" />
              <stop offset="1" stopColor={last} stopOpacity="0" />
            </linearGradient>
          </defs>
          {[30, 68, 106, 144].map((y) => (
            <line key={y} className={s.grid} x1="0" x2="320" y1={y} y2={y} />
          ))}
          <line className={s.stem} x1="24" x2="24" y1="140" y2="168" />
          <line className={`${s.stem} ${s.stemEnd}`} x1="296" x2="296" y1="36" y2="168" />
          <path
            className={s.band}
            d="M24 140 C 90 140, 110 64, 170 70 S 240 70, 296 36 L 296 168 L 24 168 Z"
            fill={`url(#${id}band)`}
          />
          <path
            className={s.line}
            d="M24 140 C 90 140, 110 64, 170 70 S 240 70, 296 36"
            stroke={`url(#${id}line)`}
            pathLength={1}
          />
          <circle className={`${s.dot} ${s.dotStart}`} cx="24" cy="140" r="9" />
          <circle className={`${s.dot} ${s.dotEnd}`} cx="296" cy="36" r="10" />
        </svg>
        <span className={`${s.tag} ${s.tagStart}`}>{start}</span>
        <span className={`${s.tag} ${s.tagEnd}`}>{end}</span>
      </div>
      <div className={s.axis}>
        {axis.map((a) => (
          <span key={a}>{a}</span>
        ))}
      </div>
    </figure>
  );
}
