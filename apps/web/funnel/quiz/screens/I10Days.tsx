"use client";

import { Rich, cx, fill, ui } from "@/funnel/quiz/components/ui/ui";
import { EVENT } from "@/funnel/quiz/content/quiz";
import { I10 } from "@/funnel/quiz/content/screens";
import {
  MONTHS_LONG,
  addDays,
  daysUntil,
  eventDate,
  eventKind,
  fmt,
  today,
} from "@/funnel/quiz/lib/quiz/logic";
import { Frame, type ScreenProps } from "./shared/Frame";
import { Continue } from "./shared/parts";
import sh from "./shared/shared.module.css";
import x from "./I10Days.module.css";

type Kind = "past" | "today" | "session" | "event" | "after";
interface Cell {
  key: string;
  n: number;
  kind: Kind;
  delay: number;
}

/** Calendar from Monday of this week to Sunday of the event's week, or a 28-day strip without an event. */
function calendar(
  e: Date | null,
  d: number | null,
): { cells: Cell[]; month: string; range: string } {
  const t = today();
  if (e && d) {
    const cells: Cell[] = [];
    const start = addDays(t, -((t.getDay() + 6) % 7));
    const end = addDays(e, 6 - ((e.getDay() + 6) % 7));
    for (let c = start; c <= end; c = addDays(c, 1)) {
      const diff = Math.round((c.getTime() - t.getTime()) / 864e5);
      const kind: Kind =
        diff < 0
          ? "past"
          : diff === 0
            ? "today"
            : diff < d
              ? "session"
              : diff === d
                ? "event"
                : "after";
      cells.push({
        key: c.toISOString(),
        n: c.getDate(),
        kind,
        delay: Math.max(0, diff) * Math.min(50, 800 / d),
      });
    }
    const month =
      t.getMonth() === e.getMonth()
        ? MONTHS_LONG[t.getMonth()]!
        : `${MONTHS_LONG[t.getMonth()]} – ${MONTHS_LONG[e.getMonth()]}`;
    return { cells, month, range: fill(I10.rangeEvent, { date: fmt(e) }) };
  }
  const cells = Array.from({ length: 28 }, (_, i): Cell => ({
    key: String(i + 1),
    n: i + 1,
    kind: i === 0 ? "today" : i === 27 ? "event" : "session",
    delay: (i + 1) * 28,
  }));
  return { cells, month: I10.noEventMonth, range: I10.noEventRange };
}

/** I10 · Days to go: sessions tick in day by day up to the event (green). */
export function I10Days({ st, next }: ScreenProps) {
  const e = eventDate(st.answers);
  const k = eventKind(st.answers);
  const d = daysUntil(st.answers);
  const { cells, month, range } = calendar(e, d);
  const has = !!(e && d && k);
  const event = k ? EVENT[k] : "";
  return (
    <Frame st={st}>
      <figure
        className={x.cal}
        role="img"
        aria-label={
          has ? fill(I10.figureEvent, { days: d!, event, date: fmt(e!) }) : I10.figureNone
        }
      >
        <div className={x.calHead}>
          <span className={x.month}>{month}</span>
          <span className={x.range}>{range}</span>
        </div>
        <div className={cx(x.calGrid, cells.length > 28 && x.calDense)} aria-hidden="true">
          {I10.weekdays.map((w, i) => (
            <span key={i} className={x.wd}>
              {w}
            </span>
          ))}
          {cells.map((c) => (
            <span
              key={c.key}
              className={cx(
                x.cell,
                c.kind === "today" && x.cellToday,
                c.kind === "session" && x.cellSession,
                c.kind === "event" && x.cellEvent,
              )}
            >
              {c.n}
              {c.kind === "today" && <i className={x.dotToday} />}
              {c.kind === "session" && (
                <i
                  className={cx(x.tick, x.dotSession)}
                  style={{ animationDelay: `${c.delay}ms` }}
                />
              )}
              {c.kind === "event" && <i className={cx(x.evGlow, x.dotEvent)} />}
            </span>
          ))}
        </div>
        <div className={x.legend}>
          <span>
            <i className={x.dotSession} />
            {I10.session}
          </span>
          <span>
            <i className={x.dotEventLegend} />
            {k ? fill(I10.yourEvent, { event }) : I10.goal}
          </span>
        </div>
      </figure>
      <h1 className={cx(ui.title, ui.balance, sh.titleAfterCard)}>
        {has ? fill(I10.title, { days: d!, daysWord: d === 1 ? "day" : "days" }) : I10.titleNone}
      </h1>
      <p className={cx(ui.body, sh.lead)}>
        <Rich
          text={
            has
              ? fill(I10.body, { days: d!, practices: d === 1 ? "practice" : "practices", event })
              : I10.bodyNone
          }
        />
      </p>
      <Continue next={next} />
    </Frame>
  );
}
