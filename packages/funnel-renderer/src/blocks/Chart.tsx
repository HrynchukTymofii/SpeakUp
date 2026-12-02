import type { ChartBlock } from "@speakup/shared";
import s from "./blocks.module.css";
import { boxProps, cx, useBlocks } from "./context";

/**
 * A small growth chart: one rising curve (`growth`), or the curve with practice against a flat
 * one without (`compare`). The drawing is decoration; the chart is one image named by its start
 * and end labels, and the caption is read as text.
 */

const RISE = "M8 112 C 90 108, 150 80, 200 52 S 280 14, 312 10";
const FLAT = "M8 112 C 100 110, 200 106, 312 100";

export function ChartView({ block }: { block: ChartBlock }) {
  const { fill } = useBlocks();
  const start = fill(block.startLabel);
  const end = fill(block.endLabel);
  return (
    <figure className={s.chart} {...boxProps(block)}>
      <div role="img" aria-label={`${start} to ${end}`} className={s.chartArea}>
        <svg viewBox="0 0 320 120" preserveAspectRatio="none" aria-hidden="true">
          <line x1="8" y1="116" x2="312" y2="116" className={s.chartAxis} />
          {block.kind === "compare" && <path d={FLAT} pathLength={1} className={s.chartFlat} />}
          <path d={RISE} pathLength={1} className={s.chartLine} />
          <circle cx="8" cy="112" r="5" className={s.chartDot} />
          <circle cx="312" cy="10" r="6" className={cx(s.chartDot, s.chartDotEnd)} />
        </svg>
        <span className={cx(s.chartTag, s.chartTagStart)}>{start}</span>
        <span className={cx(s.chartTag, s.chartTagEnd)}>{end}</span>
      </div>
      <div className={s.chartAxisLabels} aria-hidden="true">
        {block.axisLabels.map((label, i) => (
          <span key={i}>{fill(label)}</span>
        ))}
      </div>
      {block.caption && <figcaption className={s.chartCaption}>{fill(block.caption)}</figcaption>}
    </figure>
  );
}
