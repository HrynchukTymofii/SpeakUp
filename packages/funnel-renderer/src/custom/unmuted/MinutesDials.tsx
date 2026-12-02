import type { CustomBlockProps } from "../index";
import { COPY, MINUTES_LABELS, fill } from "./content";
import s from "./custom.module.css";
import { LineIcon } from "./icons";

/**
 * "How much time can you practice each day?" (v1 screen 23): a 2×2 grid of dials, each filled to
 * its share of the most minutes offered. Picking one saves its minutes (as digits, "10") under the
 * question's key; the screen's Continue button moves on.
 */
export function MinutesDials({ answers, setAnswer, props }: CustomBlockProps<"minutes_dials">) {
  const key = props.question.key;
  const raw = Object.hasOwn(answers, key) ? answers[key] : undefined;
  const current = raw === undefined || Array.isArray(raw) ? undefined : String(raw);
  const most = Math.max(...props.minutes);
  return (
    <div className={s.timeGrid} role="radiogroup" aria-label={COPY.minutes.group}>
      {props.minutes.map((min, i) => {
        const on = current === String(min);
        const label = MINUTES_LABELS[min];
        const share = (min / most) * 100;
        return (
          <button
            key={min}
            type="button"
            role="radio"
            aria-checked={on}
            aria-label={
              label ? fill(COPY.minutes.aria, { min, label }) : fill(COPY.minutes.ariaBare, { min })
            }
            className={`${s.timeTile} ${on ? s.timeOn : ""}`}
            style={{ animationDelay: `${i * 50}ms` }}
            onClick={() => setAnswer(key, String(min))}
          >
            <span className={s.timeMedia}>
              <span className={s.ring}>
                <svg viewBox="0 0 104 104" width="104" height="104" aria-hidden="true">
                  <circle className={s.track} cx="52" cy="52" r="42" fill="none" strokeWidth="10" />
                  <circle
                    className={s.ringArc}
                    cx="52"
                    cy="52"
                    r="42"
                    fill="none"
                    strokeWidth="10"
                    strokeLinecap="round"
                    pathLength={100}
                    strokeDasharray={`${share >= 100 ? 100 : share - 3} 100`}
                  />
                </svg>
                <span className={s.ringNum} aria-hidden="true">
                  <b>{min}</b>
                  <span>{COPY.minutes.min}</span>
                </span>
              </span>
            </span>
            <span className={s.timeLabel} aria-hidden="true">
              <b>{label ?? ""}</b>
              {on ? (
                <span className={s.checkBadge}>
                  <LineIcon name="check" size={14} stroke={3} />
                </span>
              ) : (
                <LineIcon name="arrow" size={18} stroke={2.2} />
              )}
            </span>
          </button>
        );
      })}
    </div>
  );
}
