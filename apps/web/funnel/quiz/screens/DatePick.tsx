"use client";

import { useState } from "react";
import { Icon } from "@/funnel/quiz/components/ui/Icon";
import { CheckBadge, PrimaryButton, cx, ui } from "@/funnel/quiz/components/ui/ui";
import { SCREENS } from "@/funnel/quiz/content/quiz";
import { COMMON, DATE } from "@/funnel/quiz/content/screens";
import { MONTHS, addDays, iso, today } from "@/funnel/quiz/lib/quiz/logic";
import { setAnswer } from "@/funnel/quiz/lib/store";
import { Frame, type ScreenProps } from "./shared/Frame";
import { Title, usePick } from "./shared/parts";
import x from "./DatePick.module.css";

/** Q20a · When is it? Quick picks advance at once; "Pick a date" opens the phone's date picker + Continue. */
export function DatePick({ st, next }: ScreenProps) {
  const pick = usePick(next);
  const t = today();
  const tomorrow = iso(addDays(t, 1));
  const quickIsos = DATE.quick.map(([d]) => iso(addDays(t, d)));
  const [open, setOpen] = useState(!!st.answers.Q20a && !quickIsos.includes(st.answers.Q20a));
  const value = st.answers.Q20a ?? "";
  const last = DATE.quick[DATE.quick.length - 1]![0];
  return (
    <Frame st={st}>
      <Title id="Q20a" />
      <div className={cx(ui.list, x.list)} role="radiogroup" aria-label={SCREENS.Q20a.title}>
        {DATE.quick.map(([d, label], i) => {
          const day = addDays(t, d);
          const on = !open && value === quickIsos[i];
          return (
            <button
              key={d}
              type="button"
              role="radio"
              aria-checked={on}
              className={cx(ui.row, ui.rowIcon, on && ui.rowOn)}
              style={{ animationDelay: `${i * 40}ms` }}
              onClick={() =>
                pick(() => {
                  setOpen(false);
                  setAnswer("Q20a", iso(day));
                })
              }
            >
              <span className={x.dateTile} aria-hidden="true">
                <b>{MONTHS[day.getMonth()]!.toUpperCase()}</b>
                <span>
                  {day.getDate()}
                  {d === last ? "+" : ""}
                </span>
              </span>
              <span className={ui.rowLabel}>{label}</span>
              {on && <CheckBadge />}
            </button>
          );
        })}
        {open ? (
          <div className={x.pickBox}>
            <button type="button" role="radio" aria-checked="true" className={x.pickHead}>
              <span className={x.dateTile}>
                <Icon name="calendar" size={20} />
              </span>
              {DATE.pick}
            </button>
            <label className={x.dateField}>
              <span className={x.fieldLabel}>{DATE.field}</span>
              <input
                type="date"
                min={tomorrow}
                value={value}
                onChange={(e) => setAnswer("Q20a", e.target.value || undefined)}
                autoFocus
              />
            </label>
          </div>
        ) : (
          <button
            type="button"
            role="radio"
            aria-checked="false"
            className={cx(ui.row, ui.rowIcon, x.pickRow)}
            onClick={() => {
              setOpen(true);
              setAnswer("Q20a", undefined);
            }}
          >
            <span className={x.dateTile}>
              <Icon name="calendar" size={20} />
            </span>
            <span className={ui.rowLabel}>{DATE.pick}</span>
          </button>
        )}
      </div>
      {open && (
        <div className={ui.cta}>
          <PrimaryButton disabled={!value || value < tomorrow} onClick={next}>
            {COMMON.continue}
          </PrimaryButton>
        </div>
      )}
    </Frame>
  );
}
