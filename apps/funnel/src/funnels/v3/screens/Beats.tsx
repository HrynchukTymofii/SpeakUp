"use client";

import { useEffect, useRef, useState, type CSSProperties, type FormEvent } from "react";
import { EmailField } from "@/components/ui/EmailField";
import { cx } from "@/components/ui/ui";
import { prefersReducedMotion } from "@/lib/device";
import { EMAIL_RE, fixEmailTypo, typoFix } from "@/lib/email";
import { services } from "@/services";
import { resolve } from "../engine";
import { READING_COPY, ranked, readings, type Reading } from "../gap/score";
import { trackV3, updateV3 } from "../state";
import type { Answers, EmailStep, HoldStep, InfoStep, LoaderStep, NameStep } from "../types";
import { Btn, Cta, Marked, Shell, Title, type V3Props } from "./parts";
import { ArtView, Ring } from "./Visuals";
import s from "./v3.module.css";

/** Counts up to `to` once, on mount; with reduced motion it shows the number at once. */
export function useCountUp(to: number, ms = 900, delay = 0): number {
  const [n, setN] = useState(() => (prefersReducedMotion() ? to : 0));
  useEffect(() => {
    if (prefersReducedMotion()) return;
    let raf = 0;
    let start = 0;
    const tick = (now: number) => {
      start ||= now + delay;
      const t = Math.max(0, Math.min(1, (now - start) / ms));
      setN(Math.round(to * (1 - Math.pow(1 - t, 3))));
      if (t < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [to, ms, delay]);
  return n;
}

/** One reading as a labelled bar; with a target, a second mark shows where the plan aims. */
export function ReadingBar({
  k,
  value,
  target,
  locked,
  i = 0,
}: {
  k: Reading;
  value?: number;
  target?: number;
  locked?: string;
  i?: number;
}) {
  const R = READING_COPY[k];
  return (
    <li className={cx(s.reading, locked && s.readingLocked)} style={{ "--i": i } as CSSProperties}>
      <div className={s.readingHead}>
        <b>{R.name}</b>
        <span>{locked ?? (target ? `${value} → ${target}` : value)}</span>
      </div>
      <div className={s.readingTrack}>
        {!locked && (
          <>
            {target && <i className={s.readingTarget} style={{ width: `${target}%` }} />}
            <i className={s.readingFill} style={{ width: `${value}%` }} />
          </>
        )}
      </div>
      {!locked && <p>{R.what}</p>}
    </li>
  );
}

/** The Gap's first look: the weakest and the strongest reading; the other two wait for the result. */
function FirstLook({ a }: { a: Answers }) {
  const order = ranked(a);
  const r = readings(a);
  return (
    <ul className={s.readings}>
      <ReadingBar k={order[0]} value={r[order[0]]} i={0} />
      <ReadingBar k={order[3]} value={r[order[3]]} i={1} />
      <ReadingBar k={order[1]} locked="With your result" i={2} />
      <ReadingBar k={order[2]} locked="With your result" i={3} />
    </ul>
  );
}

function Figure({ text, delay }: { text: string; delay: number }) {
  const to = parseInt(text, 10);
  const n = useCountUp(to, 1100, delay);
  return (
    <p className={s.figure} aria-label={text}>
      {n}
      {text.replace(String(to), "")}
    </p>
  );
}

/** How long a script line waits for the one before it. */
const LINE_MS = 620;

/**
 * A reflection. Its tone, picture and the way its lines are set come from the step, so two reflections in a row
 * never look alike. The visitor's own answers land line by line before the title turns them around.
 */
export function Info({ st, def, step, c, next }: V3Props<InfoStep>) {
  const lines = step.lines?.(c) ?? [];
  const figure = step.figure?.(c) ?? null;
  const art = step.art?.(c) ?? null;
  const timeline = step.linesAs === "timeline";
  const lead = lines.length * LINE_MS + (figure ? 500 : 0);
  // The year of dots reads after its number; every other picture opens the screen.
  const artLast = art?.kind === "year";
  return (
    <Shell st={st} def={def} step={step} beat={step.tone === "light" ? undefined : step.tone}>
      <div className={s.info} style={{ "--lead": `${lead}ms` } as CSSProperties}>
        {art && !artLast && (
          <div className={s.infoArt}>
            <ArtView art={art} />
          </div>
        )}
        {lines.length > 0 && (
          <ol className={timeline ? s.timeline : s.script}>
            {lines.map((l, i) => (
              <li
                key={i}
                className={cx(l.mark && s.scriptMark)}
                style={{ "--d": `${i * LINE_MS}ms` } as CSSProperties}
              >
                {l.label && <small>{l.label}</small>}
                <span>{l.text}</span>
              </li>
            ))}
          </ol>
        )}
        {figure && <Figure text={figure} delay={lines.length * LINE_MS} />}
        <h1 className={s.infoTitle}>{resolve(step.title, c)}</h1>
        {art && artLast && (
          <div className={s.infoArt}>
            <ArtView art={art} />
          </div>
        )}
        {step.body && (
          <p className={s.infoBody}>
            <Marked text={resolve(step.body, c)} />
          </p>
        )}
        {step.readings && <FirstLook a={c.a} />}
        {step.sequence && (
          <ol className={s.sequence}>
            {step.sequence.map((head, i) => (
              <li key={head} style={{ "--i": i } as CSSProperties}>
                <b aria-hidden="true">{i + 1}</b>
                {head}
              </li>
            ))}
          </ol>
        )}
        {step.source && <p className={s.source}>{step.source}</p>}
      </div>
      <Cta onClick={next}>{step.cta ?? "Continue"}</Cta>
    </Shell>
  );
}

const HOLD_MS = 1300;
/** Ring circumference (r = 54). */
const RING = 2 * Math.PI * 54;

/** Press and hold to commit to a sentence: a small act that makes the plan theirs. */
export function Hold({ st, def, step, c, next }: V3Props<HoldStep>) {
  const [p, setP] = useState(0);
  const [done, setDone] = useState(false);
  const raf = useRef(0);
  const out = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      cancelAnimationFrame(raf.current);
      if (out.current) clearTimeout(out.current);
    },
    [],
  );

  const finish = () => {
    if (done) return;
    cancelAnimationFrame(raf.current);
    setP(1);
    setDone(true);
    try {
      navigator.vibrate?.(24);
    } catch {
      /* not supported */
    }
    trackV3("v3_committed");
    out.current = setTimeout(next, 700);
  };
  const start = () => {
    if (done) return;
    if (prefersReducedMotion()) return finish();
    const t0 = performance.now();
    const tick = (now: number) => {
      const t = Math.min(1, (now - t0) / HOLD_MS);
      setP(t);
      if (t >= 1) finish();
      else raf.current = requestAnimationFrame(tick);
    };
    cancelAnimationFrame(raf.current);
    raf.current = requestAnimationFrame(tick);
  };
  const stop = () => {
    if (done) return;
    cancelAnimationFrame(raf.current);
    setP(0);
  };

  return (
    <Shell st={st} def={def} step={step}>
      <Title title={resolve(step.title, c)} />
      <div className={s.hold}>
        <p className={cx(s.holdLine, done && s.holdLineDone)}>
          <span>“{resolve(step.line, c)}”</span>
        </p>
        <button
          type="button"
          className={cx(s.holdBtn, p > 0 && s.holding, done && s.holdDone)}
          aria-label={`${step.hint}: ${resolve(step.line, c)}`}
          onPointerDown={start}
          onPointerUp={stop}
          onPointerLeave={stop}
          onPointerCancel={stop}
          onContextMenu={(e) => e.preventDefault()}
          onKeyDown={(e) => {
            if ((e.key === " " || e.key === "Enter") && !e.repeat) start();
          }}
          onKeyUp={(e) => {
            if (e.key === " " || e.key === "Enter") stop();
          }}
        >
          <svg viewBox="0 0 120 120" aria-hidden="true">
            <circle cx="60" cy="60" r="54" className={s.holdTrack} />
            <circle
              cx="60"
              cy="60"
              r="54"
              className={s.holdRing}
              strokeDasharray={RING}
              strokeDashoffset={RING * (1 - p)}
            />
            {done && <path d="M42 61l12 12 24-26" className={s.holdCheck} />}
          </svg>
          {!done && <span>Hold</span>}
        </button>
        <p className={s.holdHint} role="status">
          {done ? step.done : step.hint}
        </p>
      </div>
    </Shell>
  );
}

/** A first name as typed, tidied: letters, spaces, hyphens and apostrophes; one capital; at most 24 characters. */
export function cleanName(raw: string): string {
  const t = raw
    .replace(/[^\p{L}\s'’-]/gu, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 24);
  return t.charAt(0).toUpperCase() + t.slice(1);
}

export function Name({ st, def, step, next }: V3Props<NameStep>) {
  const [v, setV] = useState(st.name);
  const save = (name: string) => {
    updateV3((x) => ({ ...x, name }));
    next();
  };
  return (
    <Shell st={st} def={def} step={step}>
      <Title title={step.title} sub={step.sub} />
      <form
        className={s.form}
        onSubmit={(e) => {
          e.preventDefault();
          save(cleanName(v));
        }}
      >
        <label className={s.srOnly} htmlFor="v3-name">
          First name
        </label>
        <input
          id="v3-name"
          className={s.input}
          value={v}
          onChange={(e) => setV(e.target.value)}
          placeholder="First name"
          autoComplete="given-name"
          autoCapitalize="words"
          enterKeyHint="next"
          maxLength={40}
        />
        <div className={s.cta}>
          <Btn type="submit" disabled={!cleanName(v)}>
            Continue
          </Btn>
          <button type="button" className={s.skip} onClick={() => save("")}>
            Skip
          </button>
        </div>
      </form>
    </Shell>
  );
}

const LOAD_MS = 5600;

/** The loader: a slow-fast-slow sweep with a checklist built from the answers; it moves on by itself. */
export function Loader({ st, def, step, c, next }: V3Props<LoaderStep>) {
  const steps = step.steps(c);
  const [pct, setPct] = useState(0);
  const nextRef = useRef(next);
  useEffect(() => {
    nextRef.current = next;
  });
  useEffect(() => {
    const total = prefersReducedMotion() ? 1500 : LOAD_MS;
    let raf = 0;
    let t0 = 0;
    let out: ReturnType<typeof setTimeout> | null = null;
    const tick = (now: number) => {
      t0 ||= now;
      const t = Math.min(1, (now - t0) / total);
      // Ease in and out, so it reads as work rather than a timer.
      setPct(Math.round(100 * (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2)));
      if (t < 1) raf = requestAnimationFrame(tick);
      else out = setTimeout(() => nextRef.current(), 450);
    };
    raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf);
      if (out) clearTimeout(out);
    };
  }, []);
  return (
    <Shell st={st} def={def} step={step}>
      <div className={s.loader}>
        <div
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={pct}
          aria-label={resolve(step.title, c)}
        >
          <Ring value={pct}>
            <p className={s.pct} aria-hidden="true">
              {pct}
              <span>%</span>
            </p>
          </Ring>
        </div>
        <h1 className={s.loaderTitle}>{resolve(step.title, c)}</h1>
        <ul className={s.loadSteps}>
          {steps.map((text, i) => {
            const done = pct >= ((i + 1) / steps.length) * 96;
            const now = !done && pct >= (i / steps.length) * 96;
            return (
              <li key={text} className={cx(done && s.loadDone, now && s.loadNow)}>
                <svg viewBox="0 0 20 20" aria-hidden="true">
                  <path d="M5 10.5l3.4 3.4L15 7" />
                </svg>
                {text}
              </li>
            );
          })}
        </ul>
      </div>
    </Shell>
  );
}

/** Email gate submitted: one Lead per session (a resubmitted email dedupes on the same eventId), tagged with the funnel. */
function trackLead(funnel: string, sessionId: string, email: string) {
  services.tracking.identify(email);
  services.tracking.track(
    "Lead",
    { content_name: funnel },
    { eventId: `lead.${sessionId}`, email },
  );
}

export function Email({ st, def, step, c, next }: V3Props<EmailStep>) {
  const [email, setEmail] = useState(st.email ?? "");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const fix = typoFix(email);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const val = fixEmailTypo(email.trim().toLowerCase());
    if (!EMAIL_RE.test(val))
      return setError("That doesn’t look like an email address. Check it and try again.");
    setBusy(true);
    updateV3((x) => ({ ...x, email: val }));
    trackV3("v3_email_submitted", { domain: val.split("@")[1] });
    trackLead(def.id, st.sessionId, val);
    inputRef.current?.blur();
    next();
  };

  return (
    <Shell st={st} def={def} step={step}>
      <Title title={resolve(step.title, c)} />
      <form className={s.form} onSubmit={submit} noValidate>
        <EmailField
          ref={inputRef}
          label="Email"
          placeholder="you@example.com"
          value={email}
          invalid={!!error}
          describedBy={error ? "v3-email-error" : undefined}
          onChange={(val) => {
            setEmail(val);
            if (error) setError(null);
          }}
        />
        {error && (
          <p id="v3-email-error" role="alert" className={s.error}>
            {error}
          </p>
        )}
        {fix && (
          <button
            type="button"
            className={s.fix}
            onClick={() => setEmail(`${email.split("@")[0]}@${fix}`)}
          >
            Did you mean <b>{fix}</b>?
          </button>
        )}
        <p className={s.formNote}>{step.sub}</p>
        <div className={s.cta}>
          <Btn type="submit" disabled={busy}>
            {busy ? "Saving…" : step.cta}
          </Btn>
        </div>
      </form>
    </Shell>
  );
}
