"use client";

import { Icon, type IconName } from "@/funnel/quiz/components/ui/Icon";
import { Img, PrimaryButton, TextLink, cx, fill, obj, ui } from "@/funnel/quiz/components/ui/ui";
import { SCREENS, optsOf } from "@/funnel/quiz/content/quiz";
import { COMMON, MULTI } from "@/funnel/quiz/content/screens";
import { getState, setAnswer, update } from "@/funnel/quiz/lib/store";
import { Frame, type ScreenProps } from "./shared/Frame";
import { Title, toggle } from "./shared/parts";
import sh from "./shared/shared.module.css";
import x from "./Multi.module.css";

/** Multi choice: Q4 (object tiles), Q15 (plain quotes, one exclusive), Q16 (line icons, scrolls, sticky CTA). */
export function Multi({ st, next }: ScreenProps) {
  const id = st.cur as "Q4" | "Q15" | "Q16";
  const opts = optsOf(id, st.answers);
  const cur = st.answers[id] ?? [];
  const isQ16 = id === "Q16";
  // Read the live store, not this render's copy: two taps in one frame must both count.
  const set = (v: string) => setAnswer(id, toggle(opts, getState().answers[id] ?? [], v));
  const cta = (
    <PrimaryButton disabled={!cur.length} onClick={next}>
      {cur.length ? fill(COMMON.continueCount, { n: cur.length }) : COMMON.continue}
    </PrimaryButton>
  );
  return (
    <Frame st={st}>
      <Title id={id} />
      <div
        className={cx(ui.list, isQ16 ? sh.optionsTight : sh.options)}
        role="group"
        aria-label={SCREENS[id].title}
      >
        {opts.map((o, i) => {
          const on = cur.includes(o.v);
          return (
            <button
              key={o.v}
              type="button"
              role="checkbox"
              aria-checked={on}
              className={cx(
                ui.row,
                isQ16 && ui.rowIcon,
                id === "Q15" && ui.rowPlain,
                id === "Q4" && x.rowObject,
                on && ui.rowOn,
              )}
              style={{ animationDelay: `${i * 40}ms` }}
              onClick={() => set(o.v)}
            >
              {id === "Q4" && o.img && (
                <span className={ui.tile} aria-hidden="true">
                  <Img src={obj(o.img)} />
                </span>
              )}
              {isQ16 && o.img && (
                <span className={ui.iconTile}>
                  <Icon name={o.img as IconName} size={20} />
                </span>
              )}
              <span className={cx(ui.rowLabel, isQ16 && x.labelLoose)}>{o.t}</span>
              <span className={cx(ui.box, on && ui.boxOn)}>
                {on && <Icon name="check" size={14} stroke={3.2} />}
              </span>
            </button>
          );
        })}
      </div>
      {isQ16 ? (
        <>
          <div className={x.or}>{MULTI.or}</div>
          <button
            type="button"
            className={cx(ui.row, ui.rowIcon, x.stutter)}
            onClick={() => {
              // Design-only row: recorded for the app (and support), not scored. Continues like "None of these" + flag.
              update((s) => ({ ...s, answers: { ...s.answers, Q16_stutter: true } }));
              next();
            }}
          >
            <span className={cx(ui.iconTile, x.stutterTile)}>
              <Icon name="stutter" size={20} />
            </span>
            <span className={ui.rowLabel}>{MULTI.stutter}</span>
            <Icon name="chevron" size={18} color="#A1A1AA" />
          </button>
          <div className={cx(ui.sticky, x.bar)}>
            {cta}
            <TextLink
              onClick={() => {
                setAnswer("Q16", []);
                next();
              }}
            >
              {MULTI.none}
            </TextLink>
          </div>
        </>
      ) : (
        <div className={ui.cta}>{cta}</div>
      )}
    </Frame>
  );
}
