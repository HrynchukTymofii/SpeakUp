"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { EmailField } from "@/components/ui/EmailField";
import { Icon } from "@/components/ui/Icon";
import {
  Bars,
  Img,
  PrimaryButton,
  Rich,
  Sheet,
  TextLink,
  cx,
  fill,
  jit,
  speechWave,
  ui,
} from "@/components/ui/ui";
import { EMAIL_RE, fixEmailTypo, typoFix } from "@/lib/email";
import { addDays, fmt, iso } from "@/lib/quiz/logic";
import type { Answers as QuizAnswers } from "@/lib/quiz/types";
import { DEMO_TOOLS } from "@/config/funnel";
import { ARCHETYPES, COPY, GOAL_PHRASE, MOMENT_PHRASE, VOICE_GOAL, VOICE_NOW } from "../content";
import { archetype, loaderCurve, momentDate, planEnd, planFacts, planWeeks } from "../logic";
import { trackLead } from "../pixel";
import { setAnswer, updateV1, trackV1 } from "../state";
import { GrowthChart } from "./GrowthChart";
import { Frame, type V1Props } from "./parts";
import { PORTRAIT } from "./Questions";
import sh from "@/screens/shared/shared.module.css";
import emailCss from "@/screens/Email.module.css";
import loaderCss from "@/screens/Loader.module.css";
import planCss from "@/screens/Plan.module.css";
import resultCss from "@/screens/Result.module.css";
import v from "./v1.module.css";

const MAX_REC_S = 30;
const REC_WAVE = speechWave(28, 40, 11, 5);

/**
 * Out of the funnel (owner, 2026-12-01: a good idea, but most visitors can't record on the spot). Kept for later;
 * add `voice_check` back to SCREENS / ScreenId / V1App to use it again.
 */
export function VoiceCheck({ st, next }: V1Props) {
  const V = COPY.voiceCheck;
  const [phase, setPhase] = useState<"idle" | "rec" | "done" | "error">("idle");
  const [secs, setSecs] = useState(0);
  const stream = useRef<MediaStream | null>(null);
  const rec = useRef<MediaRecorder | null>(null);
  const elapsed = useRef(0);

  const stopAll = () => {
    if (rec.current?.state === "recording") rec.current.stop();
    stream.current?.getTracks().forEach((t) => t.stop());
    stream.current = null;
  };
  useEffect(() => stopAll, []);

  const finish = () => {
    stopAll();
    setPhase("done");
    setAnswer("voice_check", "done");
    trackV1("v1_voice_check_completed");
    setTimeout(next, 900);
  };
  const finishRef = useRef(finish);
  useEffect(() => {
    finishRef.current = finish;
  });

  useEffect(() => {
    if (phase !== "rec") return;
    const t = setInterval(() => {
      setSecs((s) => s + 1);
      // Stop at the limit (the interval callback, so it always sees the latest finish).
      if (++elapsed.current >= MAX_REC_S) finishRef.current();
    }, 1000);
    return () => clearInterval(t);
  }, [phase]);

  const start = async () => {
    trackV1("v1_voice_check_started");
    try {
      const s = await navigator.mediaDevices.getUserMedia({ audio: true });
      stream.current = s;
      if (typeof MediaRecorder !== "undefined") {
        rec.current = new MediaRecorder(s);
        rec.current.start();
      }
      setSecs(0);
      elapsed.current = 0;
      setPhase("rec");
    } catch {
      setPhase("error");
    }
  };

  const skip = () => {
    stopAll();
    setAnswer("voice_check", "skipped");
    trackV1("v1_voice_check_skipped");
    next();
  };

  return (
    <Frame st={st}>
      <div className={ui.head}>
        <h1 className={cx(ui.title, ui.balance)}>{V.title}</h1>
        <p className={ui.sub}>{V.sub}</p>
      </div>
      <figure className={cx(ui.navy, v.recCard)}>
        <span className={cx(ui.navyLight, v.recLight)} aria-hidden="true" />
        <p className={v.recSentence}>{V.sentence}</p>
        <div className={v.recWave} aria-hidden="true">
          <Bars
            heights={REC_WAVE}
            colors={phase === "rec" ? "var(--wave-loud)" : "var(--navy-bubble)"}
            className={phase === "rec" ? v.recLive : undefined}
          />
        </div>
        {phase === "rec" && (
          <p className={v.recTime} aria-live="polite">
            {V.recording} · 0:{String(MAX_REC_S - secs).padStart(2, "0")}
          </p>
        )}
        {phase === "done" && (
          <p className={v.recTime} role="status">
            <Icon name="check" size={16} stroke={2.6} /> {V.done}
          </p>
        )}
      </figure>
      {phase === "error" && (
        <p className={cx(ui.error, sh.lead)} role="alert">
          <span className={ui.lineIcon}>
            <Icon name="alert" size={18} stroke={2.2} />
          </span>
          {V.noMic}
        </p>
      )}
      <p className={cx(emailCss.privacy, sh.lead)}>
        <span className={ui.noShrink}>
          <Icon name="lock" size={16} stroke={2.2} />
        </span>
        {V.privacy}
      </p>
      <div className={ui.cta}>
        {phase === "rec" ? (
          <PrimaryButton onClick={finish}>{V.stop}</PrimaryButton>
        ) : (
          <PrimaryButton onClick={start} disabled={phase === "done"}>
            <Icon name="mic" size={20} stroke={2.2} />
            {V.try}
          </PrimaryButton>
        )}
        {phase !== "done" && <TextLink onClick={skip}>{V.skip}</TextLink>}
      </div>
    </Frame>
  );
}

/** One loader step: 4.55s (owner: 50% slower than 3.03s); each step stops at its LOADER_ASK_AT for its question. */
export const LOADER_STEP_MS = 4550;

/** How full step i's bar is, from the exact progress (whole percents made the fill move in visible ticks). */
export function stepScale(i: number, step: number, p: number): number {
  return i < step ? 1 : i === step ? p : 0;
}
/** Where each step stops for its question (owner, 2026-12-02): uneven, so the pauses don't feel scripted. */
export const LOADER_ASK_AT = [0.63, 0.48, 0.54];
const BARS = 52;

/** 25 · Building your plan: 3 steps fill one by one, a quick question pops up after each, then the email gate. */
export function Loader({ st, next }: V1Props) {
  const L = COPY.loader;
  const a = st.answers;
  const md = momentDate(a);
  const steps = [
    L.steps[0],
    fill(L.steps[1], { goal: GOAL_PHRASE[a.situation ?? ""] ?? "you" }),
    md
      ? fill(L.steps[2], { moment: MOMENT_PHRASE[a.big_moment ?? ""] ?? "moment", date: fmt(md) })
      : L.stepNoMoment,
  ];
  // Each step runs to LOADER_ASK_AT, asks its question, then runs on to 100%. Steps appear one at a time.
  const [step, setStep] = useState(0);
  const [p, setP] = useState(0);
  const [asking, setAsking] = useState(false);
  const [answered, setAnswered] = useState(false);
  const nextRef = useRef(next);
  useEffect(() => {
    nextRef.current = next;
  });

  useEffect(() => {
    if (step >= steps.length) {
      const t = setTimeout(() => nextRef.current(), 600);
      return () => clearTimeout(t);
    }
    if (asking) return;
    const askAt = LOADER_ASK_AT[step] ?? 0.5;
    const from = answered ? askAt : 0;
    const to = L.questions[step] && !answered ? askAt : 1;
    // Same time per stretch as before, but at an uneven pace (loaderCurve), drawn every frame.
    const dur = (to - from) * LOADER_STEP_MS;
    const curve = loaderCurve();
    const start = performance.now();
    let raf = 0;
    const tick = (now: number) => {
      const x = Math.min(1, (now - start) / dur);
      setP(from + (to - from) * curve(x));
      if (x < 1) raf = requestAnimationFrame(tick);
      else if (to < 1) setAsking(true);
      else {
        setP(0);
        setAnswered(false);
        setStep((n) => n + 1);
      }
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [step, asking, answered, steps.length, L.questions]);

  const pctOf = (i: number) => (i < step ? 100 : i === step ? Math.round(p * 100) : 0);
  const overall = (Math.min(step, steps.length) + (step < steps.length ? p : 0)) / steps.length;
  const q = asking ? L.questions[step] : null;

  return (
    <Frame st={st}>
      <h1 className={cx(ui.titleBig, loaderCss.title)}>{L.title}</h1>
      <div className={loaderCss.loaderWave} aria-hidden="true">
        <span className={cx(ui.navyLight, loaderCss.light)} />
        <span className={cx(ui.wave, loaderCss.bars)}>
          {Array.from({ length: BARS }, (_, i) => {
            const t = i / (BARS - 1);
            const lit = t < overall;
            const env = Math.pow(Math.sin(Math.PI * (0.03 + 0.94 * t)), 0.5);
            return (
              <span
                key={i}
                className={cx(loaderCss.loaderBar, lit && loaderCss.lit)}
                style={{ height: lit ? Math.max(4, Math.round(4 + 54 * env * jit(i, 3))) : 4 }}
              />
            );
          })}
        </span>
      </div>
      <ol className={loaderCss.steps} aria-live="polite">
        {steps.slice(0, Math.min(step + 1, steps.length)).map((label, i) => {
          const pct = pctOf(i);
          const done = pct >= 100;
          const active = pct > 0 && !done;
          return (
            <li
              key={i}
              className={cx(
                loaderCss.step,
                v.stepIn,
                pct === 0 && loaderCss.waiting,
                active && loaderCss.active,
                done && loaderCss.done,
              )}
            >
              <div className={loaderCss.stepHead}>
                <span className={loaderCss.stepLabel}>
                  <span className={loaderCss.stepDot}>
                    {done && <Icon name="check" size={12} stroke={3.2} />}
                  </span>
                  {label}
                </span>
                <span className={loaderCss.pct}>{pct}%</span>
              </div>
              <span className={loaderCss.stepTrack}>
                <span style={{ transform: `scaleX(${stepScale(i, step, p)})` }} />
              </span>
            </li>
          );
        })}
      </ol>
      <div className={v.loaderCards}>
        <ReviewMarquee show={DEMO_TOOLS || !COPY.paywall.reviewsDraft} />
      </div>

      {q && (
        <MicroQuestion
          key={step}
          q={q.q}
          options={[...q.options]}
          value={a[q.key]}
          onPick={(val) => {
            setAnswer(q.key, val);
            setTimeout(() => {
              setAnswered(true);
              setAsking(false);
            }, 220);
          }}
        />
      )}
    </Frame>
  );
}

/** Not dismissible: the loader waits for the answer. Three answers stack in a column; yes / no sit side by side, tall. */
export function MicroQuestion({
  q,
  options,
  value,
  onPick,
}: {
  q: string;
  options: string[];
  value?: string;
  onPick: (v: string) => void;
}) {
  const [picked, setPicked] = useState<string | null>(null);
  const shown = picked ?? value;
  return (
    <Sheet label={q}>
      <MicroQuestionBody
        q={q}
        options={options}
        shown={shown}
        onPick={(o) => {
          if (picked) return;
          setPicked(o);
          onPick(o);
        }}
      />
    </Sheet>
  );
}

/** Yes / No in the loader's questions carry the same symbols as the yes / no screens. */
const MICRO_ICON: Record<string, "check" | "close"> = { Yes: "check", No: "close" };

/** The sheet's contents (split out so they render without a document). */
export function MicroQuestionBody({
  q,
  options,
  shown,
  onPick,
}: {
  q: string;
  options: string[];
  shown?: string | null;
  onPick: (v: string) => void;
}) {
  return (
    <div className={loaderCss.micro}>
      <div className={loaderCss.microHead}>
        <span className={v.microHint}>{COPY.loader.quick}</span>
        <h2 className={loaderCss.microTitle}>{q}</h2>
      </div>
      <div
        className={cx(
          loaderCss.microGrid,
          options.length === 2 ? cx(loaderCss.microGrid2, v.microBig) : v.microCol,
        )}
        role="radiogroup"
        aria-label={q}
      >
        {options.map((o) => {
          const icon = MICRO_ICON[o];
          return (
            <button
              key={o}
              type="button"
              role="radio"
              aria-checked={shown === o}
              className={cx(
                loaderCss.microBtn,
                icon && cx(v.microIconBtn, v[`yn_${icon}`]),
                shown === o && loaderCss.microOn,
              )}
              onClick={() => onPick(o)}
            >
              {icon && (
                <span className={v.ynIcon} data-icon={icon} aria-hidden="true">
                  <Icon name={icon} size={22} stroke={2.8} />
                </span>
              )}
              {o}
            </button>
          );
        })}
      </div>
    </div>
  );
}

/**
 * 26 · Email gate (RiseGuide): one input with the domain dropdown, privacy line and bonus box; the button sits at
 * the bottom. Typos are fixed on submit. No password, no sign-in. Submitting sends the Meta Lead event; the lead itself
 * isn't saved to a backend yet.
 */
export function EmailGate({ st, next }: V1Props) {
  const E = COPY.email;
  const [email, setEmail] = useState(st.email ?? "");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const fix = typoFix(email);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const val = fixEmailTypo(email.trim().toLowerCase());
    if (!EMAIL_RE.test(val)) return setError(E.invalid);
    setBusy(true);
    updateV1((s) => ({ ...s, email: val }));
    trackV1("v1_email_submitted", { domain: val.split("@")[1] });
    trackLead(st, val);
    inputRef.current?.blur();
    next();
  };

  return (
    <Frame st={st}>
      <h1 className={cx(ui.title, ui.balance, v.emailTitle)}>
        {E.title} <span className={v.blueText}>{E.titleBlue}</span>
      </h1>
      <form onSubmit={submit} noValidate className={cx(emailCss.form, v.emailForm)}>
        <EmailField
          ref={inputRef}
          label={E.label}
          placeholder={E.placeholder}
          value={email}
          invalid={!!error}
          describedBy={error ? "v1-email-error" : undefined}
          onChange={(val) => {
            setEmail(val);
            if (error) setError(null);
          }}
        />
        {error && (
          <p id="v1-email-error" role="alert" className={ui.error}>
            <span className={ui.lineIcon}>
              <Icon name="alert" size={18} stroke={2.2} />
            </span>
            {error}
          </p>
        )}
        {fix && (
          <button
            type="button"
            className={cx(emailCss.domain, emailCss.fix)}
            onClick={() => setEmail(`${email.split("@")[0]}@${fix}`)}
          >
            <Rich text={fill(E.didYouMean, { domain: fix })} />
          </button>
        )}
        <p className={emailCss.privacy}>
          <span className={ui.noShrink}>
            <Icon name="lock" size={16} stroke={2.2} />
          </span>
          {E.privacy}
        </p>
        <p className={v.bonus}>
          <span className={v.bonusIcon}>
            <Icon name="gift" size={34} stroke={1.8} />
          </span>
          <span>
            <Rich text={E.bonus} />
          </span>
        </p>
        <div className={cx(ui.cta, v.emailCta)}>
          <PrimaryButton type="submit" busy={busy} disabled={busy}>
            {busy ? E.saving : E.cta}
          </PrimaryButton>
          <p className={cx(sh.legal, v.emailLegal)}>{E.noSpam}</p>
        </div>
      </form>
    </Frame>
  );
}

const label = (opts: { v: string; t: string }[], vals: string[] | undefined, fallback: string) =>
  vals?.length ? vals.map((x) => opts.find((o) => o.v === x)?.t ?? x).join(" & ") : fallback;

/** The quiz's Now → Goal card ends the day before its event; v1's plan ends on the moment, so shift by a day. */
export function nowGoalAnswers(a: Parameters<typeof planEnd>[0]): QuizAnswers {
  const md = momentDate(a);
  return md ? { Q20: "interview", Q20a: iso(addDays(md, 1)) } : {};
}

export const nowLabel = (a: Parameters<typeof planEnd>[0]) =>
  label(VOICE_NOW, a.voice_now, "Unsure");
export const goalLabel = (a: Parameters<typeof planEnd>[0]) =>
  label(VOICE_GOAL, a.voice_goal, "Clear");

/**
 * 28 · Your plan (RiseGuide "plan is ready"): confidence chart (Now → After N weeks), the speaking profile card,
 * a grid of what the visitor told us, and the habits to change first. Replaces the separate profile
 * screen.
 */
export function PlanReady({ st, next }: V1Props) {
  const P = COPY.plan;
  const a = st.answers;
  const A = ARCHETYPES[archetype(a)];
  const weeks = planWeeks(a);
  const facts = planFacts(a);
  const axis = [...new Set([1, Math.round(weeks / 3), Math.round((2 * weeks) / 3), weeks])]
    .filter((n) => n >= 1)
    .map((n) => fill(P.week, { n }));
  return (
    <Frame st={st}>
      <h1 className={cx(ui.title, ui.balance, v.planReadyTitle)}>{P.title}</h1>
      <div className={v.planChart}>
        <GrowthChart
          tone="plan"
          caption={P.chartCaption}
          start={P.now}
          end={fill(P.after, { n: weeks })}
          axis={axis}
        />
      </div>

      <h2 className={v.planH2}>{P.profileTitle}</h2>
      <section className={cx(ui.navy, resultCss.hero)}>
        <span className={resultCss.glow} aria-hidden="true" />
        <Img
          src={PORTRAIT[a.gender ?? "woman"]}
          className={cx(resultCss.portrait, v.breathe)}
          priority
        />
        <div className={resultCss.heroText}>
          <span className={resultCss.youre}>{COPY.profile.youre}</span>
          <span className={resultCss.heroName}>{A.name}</span>
          <p className={cx(resultCss.tag, v.profileTag)}>{A.tag}</p>
        </div>
      </section>

      <h2 className={v.planH2}>{P.factsTitle}</h2>
      <section className={cx(ui.card, v.factsCard)} aria-label={P.factsTitle}>
        <dl className={v.facts}>
          {/* First row: picture over value; from the second row on, side by side (owner). */}
          {facts.map((f, i) => (
            <div key={f.label} className={cx(v.fact, i >= 2 && v.factRow)}>
              <dt>{f.label}</dt>
              <dd className={v.factBody}>
                <span className={v.factVisual} aria-hidden="true">
                  {f.art ? (
                    <Img src={f.art} className={v.factArt} />
                  ) : f.img ? (
                    <Img src={f.img} className={v.factImg} />
                  ) : f.icon ? (
                    <Icon name={f.icon} size={26} stroke={2} />
                  ) : null}
                </span>
                <span className={v.factValue}>{f.value}</span>
              </dd>
            </div>
          ))}
          {/* Last cell, bottom right: with the five facts the grid closes as three full rows. */}
          <div className={cx(v.fact, v.factHabitsCell)}>
            <dt>{COPY.profile.habits}</dt>
            <dd className={v.factBody}>
              {A.habits.map((h) => (
                <span key={h} className={v.factValue}>
                  {h}
                </span>
              ))}
            </dd>
          </div>
        </dl>
      </section>

      <div className={cx(ui.sticky, planCss.bar)}>
        <PrimaryButton onClick={next}>{P.cta}</PrimaryButton>
      </div>
    </Frame>
  );
}

/**
 * Reviews scrolling sideways in a loop (the list is rendered twice and slid by half). The reviews are DRAFTS, so like
 * the paywall's they only render where `show` is true (DEMO_TOOLS) until real ones replace them.
 */
export function ReviewMarquee({ show }: { show: boolean }) {
  if (!show) return null;
  const items = [...COPY.loader.reviews, ...COPY.loader.reviews];
  return (
    <section aria-label={COPY.loader.reviewsTitle}>
      <h2 className={v.marqueeTitle}>{COPY.loader.reviewsTitle}</h2>
      <div className={v.marquee}>
        <div className={v.marqueeTrack}>
          {items.map(([text, who], i) => (
            <figure
              key={i}
              className={cx(ui.card, v.marqueeCard)}
              aria-hidden={i >= COPY.loader.reviews.length}
            >
              <span className={v.stars} role="img" aria-label="5 out of 5 stars">
                ★★★★★
              </span>
              <blockquote>{text}</blockquote>
              <figcaption>{who}</figcaption>
            </figure>
          ))}
        </div>
      </div>
    </section>
  );
}
