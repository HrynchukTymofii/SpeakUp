"use client";

import { useId } from "react";
import { cx } from "@/components/ui/ui";
import g from "./GrowthChart.module.css";

/**
 * Ported from apps/funnel v1 (screens/GrowthChart.tsx), so app-drawn screens can show v1's plan chart.
 * A rising "confidence" curve from a start dot to an end dot, with tags above both and labels under the axis.
 * tone "predict": blue → gold (VocalImage "We predict you'll"); tone "plan": amber → green (RiseGuide plan, but
 * starting amber: the design system never puts red on the user's own voice).
 * Tags sit over the SVG at the dots' positions (% of the 320×180 viewBox), so they stay crisp text.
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
  const stops =
    tone === "predict"
      ? ["var(--cobalt)", "var(--chart-gold)"]
      : ["var(--chart-amber)", "var(--good)"];
  return (
    <figure className={cx(g.chart, tone === "plan" && g.plan)}>
      {caption && <figcaption className={g.caption}>{caption}</figcaption>}
      <div className={g.plot}>
        <svg viewBox="0 0 320 180" width="100%" aria-hidden="true">
          <defs>
            <linearGradient id={`${id}line`} x1="0" x2="1" y1="0" y2="0">
              {stops.map((c, i) => (
                <stop key={c} offset={i / (stops.length - 1)} stopColor={c} />
              ))}
            </linearGradient>
            <linearGradient id={`${id}band`} x1="0" x2="0" y1="0" y2="1">
              <stop offset="0" stopColor={stops[stops.length - 1]} stopOpacity="0.18" />
              <stop offset="1" stopColor={stops[stops.length - 1]} stopOpacity="0" />
            </linearGradient>
          </defs>
          {[30, 68, 106, 144].map((y) => (
            <line key={y} className={g.grid} x1="0" x2="320" y1={y} y2={y} />
          ))}
          <line className={g.stem} x1="24" x2="24" y1="140" y2="168" />
          <line className={cx(g.stem, g.stemEnd)} x1="296" x2="296" y1="36" y2="168" />
          <path
            className={g.band}
            d="M24 140 C 90 140, 110 64, 170 70 S 240 70, 296 36 L 296 168 L 24 168 Z"
            fill={`url(#${id}band)`}
          />
          <path
            className={g.line}
            d="M24 140 C 90 140, 110 64, 170 70 S 240 70, 296 36"
            stroke={`url(#${id}line)`}
            pathLength={1}
          />
          <circle className={cx(g.dot, g.dotStart)} cx="24" cy="140" r="9" />
          <circle className={cx(g.dot, g.dotEnd)} cx="296" cy="36" r="10" />
        </svg>
        <span className={cx(g.tag, g.tagStart)}>{start}</span>
        <span className={cx(g.tag, g.tagEnd)}>{end}</span>
      </div>
      <div className={g.axis}>
        {axis.map((a) => (
          <span key={a}>{a}</span>
        ))}
      </div>
    </figure>
  );
}
