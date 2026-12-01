"use client";

import { useState } from "react";
import { ConsentBanner } from "@/components/funnel/ConsentBanner";
import { Icon, QuoteMarks } from "@/components/ui/Icon";
import { CheckBadge, Img, PrimaryButton, Rich, cx, fill, obj, ui } from "@/components/ui/ui";
import { COMPANY } from "@/content/legal";
import { MONTHS, addDays, iso, today } from "@/lib/quiz/logic";
import { services } from "@/services";
import { COPY, LEADERS, SCREEN, WHEN } from "../content";
import { optionsFor, toggle } from "../logic";
import { getV1, setAnswer } from "../state";
import type { Answers, Gender, Option } from "../types";
import { Drawer, Frame, Title, usePick, type V1Props } from "./parts";
import sh from "@/screens/shared/shared.module.css";
import chipsCss from "@/screens/Chips.module.css";
import dateCss from "@/screens/DatePick.module.css";
import multiCss from "@/screens/Multi.module.css";
import opener from "@/screens/Opener.module.css";
import statement from "@/screens/Statement.module.css";
import timeCss from "@/screens/Time.module.css";
import v from "./v1.module.css";

type Key = keyof Answers;
const single = (a: Answers, k: Key) => a[k] as string | undefined;
const many = (a: Answers, k: Key) => (a[k] as string[] | undefined) ?? [];

export const PORTRAIT: Record<Gender, string> = {
  man: "/img/people/p-man-mid.webp?v=2",
  woman: "/img/people/p-woman-blonde-mid.webp?v=2",
};

/** Age card people, by gender and band (the same portraits the quiz uses). */
const AGE_PEOPLE: Record<Gender, Record<string, string>> = {
  man: {
    "18-34": "/img/people/p-man-young.webp?v=2",
    "35-44": "/img/people/p-man-mid.webp?v=2",
    "45-54": "/img/people/p-man-older.webp?v=2",
    "55+": "/img/people/p-man-silver.webp?v=2",
  },
  woman: {
    "18-34": "/img/people/p-woman-blonde-young.webp?v=2",
    "35-44": "/img/people/p-woman-mid.webp?v=2",
    "45-54": "/img/people/p-woman-older.webp?v=2",
    "55+": "/img/people/p-woman-silver.webp?v=2",
  },
};

export const agePortrait = (a: Answers, band: string) => AGE_PEOPLE[a.gender ?? "woman"][band];

/** 1 · Hero + gender: one tap to start, with a face to look at. */
export function Hero({ st, next }: V1Props) {
  const pick = usePick(next);
  const H = COPY.hero;
  return (
    <Frame st={st}>
      <div className={opener.top}>
        <span className={opener.quizChip}>
          <Icon name="clock" size={14} stroke={2.4} color="#1F4FD8" />
          {H.chip}
        </span>
        <h1 className={opener.hook}>
          {H.title[0]}
          <span>{H.title[1]}</span>
        </h1>
        <p className={ui.sub}>{H.sub}</p>
      </div>
      <div className={opener.portraits} role="radiogroup" aria-label="Gender">
        {(["man", "woman"] as const).map((g, i) => (
          <button
            key={g}
            type="button"
            role="radio"
            aria-checked={st.answers.gender === g}
            className={cx(opener.portraitTile, st.answers.gender === g && opener.portraitOn)}
            style={{ animationDelay: `${i * 60}ms` }}
            onClick={() =>
              pick(() => {
                if (!st.answers.gender) services.tracking.event("v1_funnel_started", { gender: g });
                setAnswer("gender", g);
              })
            }
          >
            <span className={cx(opener.portraitMedia, v.breathe)}>
              <Img src={PORTRAIT[g]} alt={H[g].alt} priority width={206} height={258} />
            </span>
            <span className={opener.portraitLabel}>
              {H[g].label}
              <Icon name="arrow" size={20} stroke={2.2} color="#1F4FD8" />
            </span>
          </button>
        ))}
      </div>
      <ConsentBanner placement="inline" />
      <footer className={v.heroLegal}>
        <address>
          {COMPANY.address} ·{" "}
          <a href={`tel:${COMPANY.phone.replace(/[^+\d]/g, "")}`}>{COMPANY.phone}</a>
        </address>
        <p>
          {H.links.map((l, i) => (
            <span key={l.doc}>
              {i > 0 && " · "}
              <a href={`/legal/${l.doc}`}>{l.label}</a>
            </span>
          ))}
        </p>
      </footer>
    </Frame>
  );
}

/** 2 · Age: 2×2 photo cards of people that age and gender, band on a blue bar. */
export function Age({ st, next }: V1Props) {
  const pick = usePick(next);
  const d = SCREEN.age;
  return (
    <Frame st={st}>
      <Title id="age" />
      <div className={v.bottom}>
        <div className={v.ageGrid} role="radiogroup" aria-label={d.title}>
          {d.opts!.map((o, i) => {
            const on = st.answers.age_range === o.v;
            return (
              <button
                key={o.v}
                type="button"
                role="radio"
                aria-checked={on}
                className={cx(v.ageCard, on && v.ageOn)}
                style={{ animationDelay: `${i * 50}ms` }}
                onClick={() => pick(() => setAnswer("age_range", o.v))}
              >
                <span className={v.ageMedia}>
                  <Img src={agePortrait(st.answers, o.v)} alt="" />
                </span>
                <span className={v.ageBar}>
                  {o.t}
                  {on ? <CheckBadge size={22} /> : <Icon name="arrow" size={18} stroke={2.4} />}
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </Frame>
  );
}

/** Option rows with object tiles; single choice auto-advances, an answer with a drawer opens it first. */
export function SingleQ({ st, next }: V1Props) {
  const d = SCREEN[st.cur];
  const k = d.key!;
  const pick = usePick(next);
  const [drawer, setDrawer] = useState<Option | null>(null);
  const cur = single(st.answers, k);
  const opts = optionsFor(st.cur, st.answers);
  return (
    <Frame st={st}>
      <Title id={st.cur} />
      <div className={v.bottom}>
        <div
          className={cx(ui.list, sh.options, opts.some((o) => o.art) && v.artList)}
          role="radiogroup"
          aria-label={d.title}
        >
          {opts.map((o, i) => {
            const on = cur === o.v;
            return (
              <button
                key={o.v}
                type="button"
                role="radio"
                aria-checked={on}
                className={cx(ui.row, o.art && v.artRow, on && ui.rowOn)}
                style={{ animationDelay: `${i * 60}ms` }}
                onClick={() => {
                  const select = () => setAnswer(k, o.v as never);
                  if (o.drawer) pick(select, () => setDrawer(o), 200);
                  else pick(select);
                }}
              >
                {o.art ? (
                  <span className={v.art} aria-hidden="true">
                    <Img src={o.art} />
                  </span>
                ) : (
                  o.img && (
                    <span className={cx(ui.tile, v.bareTile)} aria-hidden="true">
                      <Img src={obj(o.img)} />
                    </span>
                  )
                )}
                <span className={ui.rowLabel}>{o.t}</span>
                {on && <CheckBadge />}
              </button>
            );
          })}
        </div>
      </div>
      {drawer && <Drawer o={drawer} onContinue={next} />}
    </Frame>
  );
}

/** "Is this you?" quote card + answers (spec screens 9–11). */
/** Symbol per yes/no answer: agree → check, disagree → cross, anything in between → dash. */
const YN_ICON: Record<string, "check" | "close" | "minus"> = {
  yes: "check",
  me: "check",
  no: "close",
  sometimes: "minus",
};

export function YesNoQ({ st, next }: V1Props) {
  const d = SCREEN[st.cur];
  const k = d.key!;
  const pick = usePick(next);
  const [drawer, setDrawer] = useState<Option | null>(null);
  const cur = single(st.answers, k);
  return (
    <Frame st={st}>
      <span className={statement.isYou}>Is this you?</span>
      <div className={statement.quoteWrap}>
        <blockquote className={statement.quote}>
          <QuoteMarks />
          <p>{d.title}</p>
        </blockquote>
      </div>
      <div className={v.bottom}>
        <div
          className={cx(v.yesNo, d.opts!.length === 2 && v.yesNo2, sh.options)}
          role="radiogroup"
          aria-label="Is this you?"
        >
          {d.opts!.map((o, i) => {
            const on = cur === o.v;
            return (
              <button
                key={o.v}
                type="button"
                role="radio"
                aria-checked={on}
                className={cx(
                  ui.row,
                  ui.rowPlain,
                  v.yesNoBtn,
                  v[`yn_${YN_ICON[o.v] ?? "minus"}`],
                  on && ui.rowOn,
                )}
                style={{ animationDelay: `${i * 60}ms` }}
                onClick={() => {
                  const select = () => setAnswer(k, o.v as never);
                  if (o.drawer) pick(select, () => setDrawer(o), 200);
                  else pick(select);
                }}
              >
                <span className={v.ynIcon} data-icon={YN_ICON[o.v] ?? "minus"} aria-hidden="true">
                  <Icon name={YN_ICON[o.v] ?? "minus"} size={24} stroke={2.8} />
                </span>
                <span className={ui.rowLabel}>{o.t}</span>
                {on && <CheckBadge />}
              </button>
            );
          })}
        </div>
      </div>
      {drawer && <Drawer o={drawer} onContinue={next} />}
    </Frame>
  );
}

/** Multi-select rows with a sticky Continue, disabled until something is picked (spec rule 7). */
export function MultiQ({ st, next }: V1Props) {
  const d = SCREEN[st.cur];
  const k = d.key!;
  const cur = many(st.answers, k);
  const set = (val: string) =>
    setAnswer(k, toggle(d.opts!, many(getV1().answers, k), val) as never);
  return (
    <Frame st={st}>
      <Title id={st.cur} />
      <div className={v.bottom}>
        <div className={cx(ui.list, sh.optionsTight)} role="group" aria-label={d.title}>
          {d.opts!.map((o, i) => {
            const on = cur.includes(o.v);
            return (
              <button
                key={o.v}
                type="button"
                role="checkbox"
                aria-checked={on}
                className={cx(ui.row, multiCss.rowObject, on && ui.rowOn)}
                style={{ animationDelay: `${i * 50}ms` }}
                onClick={() => set(o.v)}
              >
                {o.img && (
                  <span className={cx(ui.tile, v.bareTile)} aria-hidden="true">
                    <Img src={obj(o.img)} />
                  </span>
                )}
                <span className={ui.rowLabel}>{o.t}</span>
                <span className={cx(ui.box, on && ui.boxOn)}>
                  {on && <Icon name="check" size={14} stroke={3.2} />}
                </span>
              </button>
            );
          })}
        </div>
        <div className={ui.sticky}>
          <PrimaryButton disabled={!cur.length} onClick={next}>
            {cur.length ? fill(COPY.continueCount, { n: cur.length }) : COPY.continue}
          </PrimaryButton>
        </div>
      </div>
    </Frame>
  );
}

/** Chips, pick up to `max`. Screen 15 adds the friend's speech bubble that fills in as you pick. */
export function ChipsQ({ st, next }: V1Props) {
  const d = SCREEN[st.cur];
  const k = d.key!;
  const cur = many(st.answers, k);
  const friend = st.cur === "voice_now";
  const words = cur.map((x) => d.opts!.find((o) => o.v === x)?.t.toLowerCase()).join(" and ");
  return (
    <Frame st={st}>
      {friend && (
        <div className={chipsCss.friend}>
          <span className={chipsCss.friendPic}>
            <Img
              src="/img/people/p-woman-young.webp?v=2"
              alt={COPY.friend.alt}
              width={104}
              height={130}
            />
          </span>
          <span className={chipsCss.friendSays}>
            <Rich text={fill(COPY.friend.says, { words: words || COPY.friend.empty })} />
          </span>
        </div>
      )}
      <div className={cx(ui.head, friend && chipsCss.headAfterFriend)}>
        <h1 className={ui.title}>{d.title}</h1>
        <p className={ui.sub}>{d.sub}</p>
      </div>
      <div className={v.bottom}>
        <div className={cx(ui.chips, chipsCss.chips)} role="group" aria-label={d.title}>
          {d.opts!.map((o, i) => {
            const on = cur.includes(o.v);
            return (
              <button
                key={o.v}
                type="button"
                role="checkbox"
                aria-checked={on}
                className={cx(ui.chip, on && ui.chipOn)}
                style={{ animationDelay: `${i * 40}ms` }}
                onClick={() =>
                  setAnswer(k, toggle(d.opts!, many(getV1().answers, k), o.v, d.max) as never)
                }
              >
                {on && <Icon name="check" size={16} stroke={3} />}
                {o.t}
              </button>
            );
          })}
        </div>
        <div className={ui.cta}>
          <PrimaryButton disabled={!cur.length} onClick={next}>
            {COPY.continue}
          </PrimaryButton>
        </div>
      </div>
    </Frame>
  );
}

/** 7 · Which of these leaders inspires you most? 3×3 round black-and-white portraits, one pick, moves on. */
export function Leaders({ st, next }: V1Props) {
  const pick = usePick(next);
  const cur = st.answers.role_models?.[0];
  return (
    <Frame st={st}>
      <Title id="leaders" />
      <div className={v.bottom}>
        <div className={v.leaders} role="radiogroup" aria-label={SCREEN.leaders.title}>
          {LEADERS.map((l, i) => {
            const on = cur === l.v;
            return (
              <button
                key={l.v}
                type="button"
                role="radio"
                aria-checked={on}
                className={cx(v.leader, on && v.leaderOn)}
                style={{ animationDelay: `${i * 50}ms` }}
                // One pick: stored as a one-item list so role_models keeps its shape for screen 8.
                onClick={() => pick(() => setAnswer("role_models", [l.v]))}
              >
                <span className={v.leaderPic} aria-hidden="true">
                  {l.img ? (
                    <Img src={l.img} />
                  ) : (
                    <span className={v.leaderInitials}>{l.initials}</span>
                  )}
                  {on && (
                    <span className={v.leaderCheck}>
                      <CheckBadge size={24} />
                    </span>
                  )}
                </span>
                <span className={v.leaderName}>{l.name}</span>
              </button>
            );
          })}
        </div>
      </div>
    </Frame>
  );
}

/** 23 · Minutes a day: 2×2 cards, each dial filled to its share of 20 minutes. */
export function Minutes({ st, next }: V1Props) {
  const pick = usePick(next);
  const d = SCREEN.minutes;
  return (
    <Frame st={st}>
      <Title id="minutes" />
      <div className={v.bottom}>
        <div className={timeCss.timeGrid} role="radiogroup" aria-label={d.title}>
          {d.opts!.map((o, i) => {
            const on = st.answers.minutes_per_day === o.v;
            const p = (Number(o.v) / 20) * 100;
            return (
              <button
                key={o.v}
                type="button"
                role="radio"
                aria-checked={on}
                aria-label={fill(COPY.minutes.aria, { min: o.v, label: o.t })}
                className={cx(timeCss.timeTile, on && timeCss.timeOn)}
                style={{ animationDelay: `${i * 50}ms` }}
                onClick={() => pick(() => setAnswer("minutes_per_day", o.v))}
              >
                <span className={timeCss.timeMedia}>
                  <span className={timeCss.ring}>
                    <svg viewBox="0 0 104 104" width="104" height="104" aria-hidden="true">
                      <circle
                        className={timeCss.track}
                        cx="52"
                        cy="52"
                        r="42"
                        fill="none"
                        strokeWidth="10"
                      />
                      <circle
                        className={timeCss.ringArc}
                        cx="52"
                        cy="52"
                        r="42"
                        fill="none"
                        strokeWidth="10"
                        strokeLinecap="round"
                        pathLength={100}
                        strokeDasharray={`${p >= 100 ? 100 : p - 3} 100`}
                      />
                    </svg>
                    <span className={timeCss.ringNum}>
                      <b>{o.v}</b>
                      <span>{COPY.minutes.min}</span>
                    </span>
                  </span>
                </span>
                <span className={timeCss.timeLabel}>
                  {o.t}
                  {on ? (
                    <CheckBadge />
                  ) : (
                    <Icon name="arrow" size={18} stroke={2.2} color="#1F4FD8" />
                  )}
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </Frame>
  );
}

/** 20 · When is it? Quick picks advance at once; "Pick a date" opens the phone's date picker + Continue. */
export function When({ st, next }: V1Props) {
  const pick = usePick(next);
  const t = today();
  const tomorrow = iso(addDays(t, 1));
  const [open, setOpen] = useState(st.answers.moment_when === "date");
  const value = st.answers.moment_date ?? "";
  return (
    <Frame st={st}>
      <Title id="when" />
      <div className={v.bottom}>
        <div className={cx(ui.list, dateCss.list)} role="radiogroup" aria-label={SCREEN.when.title}>
          {WHEN.map(([key, label, days], i) => {
            const day = addDays(t, days);
            const on = !open && st.answers.moment_when === key;
            return (
              <button
                key={key}
                type="button"
                role="radio"
                aria-checked={on}
                className={cx(ui.row, ui.rowIcon, on && ui.rowOn)}
                style={{ animationDelay: `${i * 50}ms` }}
                onClick={() =>
                  pick(() => {
                    setOpen(false);
                    setAnswer("moment_when", key);
                    setAnswer("moment_date", iso(day));
                  })
                }
              >
                <span className={dateCss.dateTile} aria-hidden="true">
                  <b>{MONTHS[day.getMonth()].toUpperCase()}</b>
                  <span>
                    {day.getDate()}
                    {key === "later" ? "+" : ""}
                  </span>
                </span>
                <span className={ui.rowLabel}>{label}</span>
                {on && <CheckBadge />}
              </button>
            );
          })}
          {open ? (
            <div className={dateCss.pickBox}>
              <button type="button" role="radio" aria-checked="true" className={dateCss.pickHead}>
                <span className={dateCss.dateTile}>
                  <Icon name="calendar" size={20} />
                </span>
                {COPY.when.pick}
              </button>
              <label className={dateCss.dateField}>
                <span className={dateCss.fieldLabel}>{COPY.when.field}</span>
                <input
                  type="date"
                  min={tomorrow}
                  value={value}
                  onChange={(e) => setAnswer("moment_date", e.target.value || undefined)}
                  autoFocus
                />
              </label>
            </div>
          ) : (
            <button
              type="button"
              role="radio"
              aria-checked="false"
              className={cx(ui.row, ui.rowIcon, dateCss.pickRow)}
              onClick={() => {
                setOpen(true);
                setAnswer("moment_when", "date");
                setAnswer("moment_date", undefined);
              }}
            >
              <span className={dateCss.dateTile}>
                <Icon name="calendar" size={20} />
              </span>
              <span className={ui.rowLabel}>{COPY.when.pick}</span>
            </button>
          )}
        </div>
        {open && (
          <div className={ui.cta}>
            <PrimaryButton disabled={!value || value < tomorrow} onClick={next}>
              {COPY.continue}
            </PrimaryButton>
          </div>
        )}
      </div>
    </Frame>
  );
}
