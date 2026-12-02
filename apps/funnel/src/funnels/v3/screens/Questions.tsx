"use client";

import { useState, type CSSProperties } from "react";
import { ConsentBanner } from "@/components/funnel/ConsentBanner";
import { Img, Sheet, cx, obj } from "@/components/ui/ui";
import { list, num, optsOf, resolve, str } from "../engine";
import { setAnswer } from "../state";
import type { MultiStep, Opt, RapidStep, SingleStep, SliderStep, StatementStep } from "../types";
import { Btn, Cta, Shell, Title, usePick, type V3Props } from "./parts";
import { ArtView, Voices } from "./Visuals";
import s from "./v3.module.css";

/** An answer row. The label sits in its own span so the highlighter can sweep across the words only. */
function Row({
  o,
  on,
  i,
  check,
  onClick,
}: {
  o: Opt;
  on: boolean;
  i: number;
  check?: boolean;
  onClick: () => void;
}) {
  return (
    <li style={{ "--i": i } as CSSProperties}>
      <button
        type="button"
        className={cx(s.opt, on && s.on, check && s.check)}
        aria-pressed={on}
        onClick={onClick}
      >
        <span className={s.mk} aria-hidden="true" />
        <span className={s.optT}>
          <span>{o.t}</span>
        </span>
        {o.d && <small className={s.optD}>{o.d}</small>}
      </button>
    </li>
  );
}

/** An answer as a picture card: the object on a soft tile, the label under it. */
function Card({ o, on, i, onClick }: { o: Opt; on: boolean; i: number; onClick: () => void }) {
  return (
    <li style={{ "--i": i } as CSSProperties}>
      <button type="button" className={cx(s.card, on && s.on)} aria-pressed={on} onClick={onClick}>
        {o.pic && (
          <span className={s.cardPic}>
            <Img src={obj(o.pic)} />
          </span>
        )}
        <span className={s.cardT}>{o.t}</span>
      </button>
    </li>
  );
}

/** One pick, then on. The first step of a funnel renders as its opener. */
export function Single({ st, def, step, c, next }: V3Props<SingleStep>) {
  const pick = usePick(next);
  const [sheet, setSheet] = useState<Opt | null>(null);
  const cur = str(c.a, step.key);
  const hero = step.look === "hero";
  const title = resolve(step.title, c);
  const sub = step.sub ? resolve(step.sub, c) : undefined;
  const choose = (o: Opt) =>
    pick(() => setAnswer(step.key, o.v), o.react ? () => setSheet(o) : next);
  // The opener's headline is set one sentence per line; the last line is the quiet one.
  const sentences = title.match(/[^.?!]+[.?!]+/g) ?? [title];

  return (
    <Shell st={st} def={def} step={step} className={hero ? s.heroScreen : undefined}>
      {hero ? (
        <div className={s.hero}>
          <h1 className={s.heroTitle}>
            {sentences.map((line, i) => (
              <span key={i} className={cx(i > 0 && i === sentences.length - 1 && s.heroQuiet)}>
                {line.trim()}{" "}
              </span>
            ))}
          </h1>
          {step.art && (
            <div className={s.heroArt}>
              {step.art.kind === "voices" ? (
                <Voices labels={step.art.labels} mode="missing" />
              ) : (
                <ArtView art={step.art} />
              )}
            </div>
          )}
          {sub && <p className={s.heroSub}>{sub}</p>}
          <h2 className={s.ask}>{step.ask}</h2>
        </div>
      ) : (
        <Title title={title} sub={sub} />
      )}
      {step.look === "cards" ? (
        <ul className={s.cards}>
          {optsOf(step, c.a).map((o, i) => (
            <Card key={o.v} o={o} i={i} on={cur === o.v} onClick={() => choose(o)} />
          ))}
        </ul>
      ) : (
        <ul className={cx(s.opts, step.look === "segments" && s.segments)}>
          {optsOf(step, c.a).map((o, i) => (
            <Row key={o.v} o={o} i={i} on={cur === o.v} onClick={() => choose(o)} />
          ))}
        </ul>
      )}
      {hero && (
        <>
          <ConsentBanner placement="inline" at="entry" />
          <p className={s.legal}>
            By continuing you agree to our <a href="/legal/terms">Terms of Service</a>,{" "}
            <a href="/legal/privacy">Privacy Policy</a> and{" "}
            <a href="/legal/cookies">Cookie Policy</a>.
          </p>
        </>
      )}
      {sheet?.react && (
        <Sheet label={sheet.react.title}>
          <h2 className={s.sheetTitle}>{sheet.react.title}</h2>
          <p className={s.sheetBody}>{sheet.react.body}</p>
          <Btn
            autoFocus
            onClick={() => {
              setSheet(null);
              next();
            }}
          >
            Continue
          </Btn>
        </Sheet>
      )}
    </Shell>
  );
}

/** Add or remove a pick; the "none" option clears the rest and is cleared by any other. */
export function toggle(
  picked: string[],
  v: string,
  step: Pick<MultiStep, "max" | "none">,
): string[] {
  if (picked.includes(v)) return picked.filter((x) => x !== v);
  if (v === step.none) return [v];
  const rest = picked.filter((x) => x !== step.none);
  if (step.max && rest.length >= step.max) return [...rest.slice(1), v];
  return [...rest, v];
}

/** Several picks: rows with a check box, or chips. */
export function Multi({ st, def, step, c, next }: V3Props<MultiStep>) {
  const picked = list(c.a, step.key);
  const chips = step.kind === "chips";
  return (
    <Shell st={st} def={def} step={step}>
      <Title title={resolve(step.title, c)} sub={step.sub ? resolve(step.sub, c) : undefined} />
      {chips ? (
        <ul className={s.chips}>
          {step.opts.map((o, i) => (
            <li key={o.v} style={{ "--i": i } as CSSProperties}>
              <button
                type="button"
                className={cx(s.chip, picked.includes(o.v) && s.on)}
                aria-pressed={picked.includes(o.v)}
                onClick={() => setAnswer(step.key, toggle(picked, o.v, step))}
              >
                {o.t}
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <ul className={s.opts}>
          {step.opts.map((o, i) => (
            <Row
              key={o.v}
              o={o}
              i={i}
              check
              on={picked.includes(o.v)}
              onClick={() => setAnswer(step.key, toggle(picked, o.v, step))}
            />
          ))}
        </ul>
      )}
      <Cta onClick={next} disabled={!picked.length} />
    </Shell>
  );
}

/** A sentence in the visitor's voice: is this you? */
export function Statement({ st, def, step, c, next }: V3Props<StatementStep>) {
  const pick = usePick(next);
  const cur = str(c.a, step.key);
  return (
    <Shell st={st} def={def} step={step}>
      <p className={s.sub}>Does this sound like you?</p>
      <blockquote className={s.quote}>
        <p>“{step.quote}”</p>
      </blockquote>
      <ul className={cx(s.opts, s.optsEnd)}>
        {step.opts.map((o, i) => (
          <Row
            key={o.v}
            o={o}
            i={i}
            on={cur === o.v}
            onClick={() => pick(() => setAnswer(step.key, o.v))}
          />
        ))}
      </ul>
    </Shell>
  );
}

/** A number on a track, with a big readout that reacts as the thumb moves. */
export function Slider({ st, def, step, c, next }: V3Props<SliderStep>) {
  const n = num(c.a, step.key, step.start);
  const p = (n - step.min) / (step.max - step.min);
  return (
    <Shell st={st} def={def} step={step}>
      <Title title={resolve(step.title, c)} sub={step.sub ? resolve(step.sub, c) : undefined} />
      <div className={s.slider}>
        <output className={s.read} htmlFor={`v3-${step.id}`}>
          {step.read(n)}
        </output>
        <p className={s.readNote}>{step.note?.(n)}</p>
        <input
          id={`v3-${step.id}`}
          className={s.range}
          type="range"
          min={step.min}
          max={step.max}
          step={1}
          value={n}
          aria-label={resolve(step.title, c)}
          aria-valuetext={`${step.read(n)}${step.note ? `, ${step.note(n)}` : ""}`}
          style={{ "--p": p } as CSSProperties}
          onChange={(e) => setAnswer(step.key, Number(e.target.value))}
        />
        <div className={s.ends}>
          <span>{step.ends[0]}</span>
          <span>{step.ends[1]}</span>
        </div>
      </div>
      <Cta
        onClick={() => {
          // Leaving the thumb where it started is an answer too.
          setAnswer(step.key, n);
          next();
        }}
      />
    </Shell>
  );
}

/** Yes / no cards, one after another on the same screen. */
export function Rapid({ st, def, step, c, next }: V3Props<RapidStep>) {
  const firstOpen = step.items.findIndex((it) => !c.a[it.key]);
  const [i, setI] = useState(firstOpen < 0 ? 0 : firstOpen);
  const pick = usePick(next);
  const item = step.items[i];
  const answer = (v: "yes" | "no") =>
    pick(
      () => setAnswer(item.key, v),
      () => {
        if (i + 1 < step.items.length) setI(i + 1);
        else next();
      },
      240,
    );
  return (
    <Shell st={st} def={def} step={step}>
      <Title title={step.title} sub={step.sub} />
      <div className={s.rapid}>
        <ol className={s.rapidDots} aria-label={`Statement ${i + 1} of ${step.items.length}`}>
          {step.items.map((it, k) => (
            <li key={it.key} className={cx(k < i && s.dotDone, k === i && s.dotNow)} />
          ))}
        </ol>
        <blockquote key={item.key} className={s.rapidCard}>
          <p>{item.text}</p>
        </blockquote>
      </div>
      <div className={s.yesNo}>
        {(["no", "yes"] as const).map((v) => (
          <button
            key={`${item.key}-${v}`}
            type="button"
            className={cx(s.yn, c.a[item.key] === v && s.on)}
            onClick={() => answer(v)}
          >
            {v === "yes" ? "Yes" : "No"}
          </button>
        ))}
      </div>
    </Shell>
  );
}
