import type { ProgressBlock } from "@speakup/shared";
import { useEffect, useRef, useState } from "react";
import s from "./blocks.module.css";
import { boxProps, cx, useBlocks } from "./context";
import { LineIcon } from "./icons";

/**
 * A timed bar or ring that ticks off its items ("Reading your answers…") over `durationMs`, and
 * with `advanceWhenDone` leaves the screen when it's full. The time is the content (it paces the
 * screen), so reduced motion keeps it and only drops the smooth fill.
 */

const TICK_MS = 100;

export function ProgressView({ block }: { block: ProgressBlock }) {
  const { fill, submit } = useBlocks();
  const [elapsed, setElapsed] = useState(0);
  const left = useRef(false);
  const done = elapsed >= block.durationMs;

  useEffect(() => {
    if (done) return;
    const timer = setInterval(() => setElapsed((ms) => ms + TICK_MS), TICK_MS);
    return () => clearInterval(timer);
  }, [done]);

  useEffect(() => {
    if (!done || !block.advanceWhenDone || left.current) return;
    left.current = true;
    submit();
  }, [done, block.advanceWhenDone, submit]);

  const share = Math.min(1, elapsed / block.durationMs);
  const percent = Math.round(share * 100);
  const items = block.items.length;
  const ring = block.style === "ring";
  return (
    <div className={s.progress} {...boxProps(block)}>
      <div
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={percent}
        aria-label={fill(block.items[0] ?? "")}
        className={ring ? s.ring : s.bar}
      >
        {ring ? (
          <>
            <svg viewBox="0 0 120 120" aria-hidden="true">
              <circle cx="60" cy="60" r="52" className={s.ringTrack} />
              <circle
                cx="60"
                cy="60"
                r="52"
                pathLength={1}
                className={s.ringFill}
                style={{ strokeDashoffset: 1 - share }}
              />
            </svg>
            <span className={s.ringValue}>{percent}%</span>
          </>
        ) : (
          <span className={s.barFill} style={{ transform: `scaleX(${share})` }} />
        )}
      </div>
      <ul className={s.progressItems}>
        {block.items.map((item, i) => {
          const ticked = share >= (i + 1) / items;
          const current = !ticked && share >= i / items;
          return (
            <li
              key={i}
              className={cx(
                s.progressItem,
                ticked && s.progressItemDone,
                current && s.progressItemNow,
              )}
            >
              <span className={s.progressMark} aria-hidden="true">
                {ticked && <LineIcon name="check" size={14} />}
              </span>
              {fill(item)}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
