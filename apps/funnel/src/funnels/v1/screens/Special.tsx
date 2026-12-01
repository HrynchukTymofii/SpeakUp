"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { NowGoal } from "@/components/funnel/NowGoal";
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
  obj,
  speechWave,
  ui,
} from "@/components/ui/ui";
import { EMAIL_RE, fixEmailTypo, typoFix } from "@/lib/email";
import { addDays, fmt, iso } from "@/lib/quiz/logic";
import type { Answers as QuizAnswers } from "@/lib/quiz/types";
import { useCountUp } from "@/screens/shared/parts";
import { DEMO_TOOLS } from "@/config/funnel";
import { services } from "@/services";
import {
  ARCHETYPES,
  COPY,
  GOAL_PHRASE,
  GOAL_READY,
  MOMENT_PHRASE,
  VOICE_GOAL,
  VOICE_NOW,
} from "../content";
import {
  SIGNS_MAX,
  archetype,
  momentDate,
  planBlocks,
  planDays,
  planEnd,
  planNumber,
  signals,
} from "../logic";
import { setAnswer, updateV1 } from "../state";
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
 * 24 · Optional voice check (A/B variant B). Records up to 30 s after the mic prompt; Skip is always visible.
 * Analysis is not connected yet: the recording stays in the browser and is dropped (spec §5 lists the protections the
 * real upload needs: Turnstile, rate limits, signed URLs, a queue).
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
    services.tracking.event("v1_voice_check_completed");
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
    services.tracking.event("v1_voice_check_started");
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
    services.tracking.event("v1_voice_check_skipped");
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
            colors={phase === "rec" ? "#9DB8FF" : "#33406A"}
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

/** One loader step (40% slower than the original 1.3s); each step stops at LOADER_ASK_AT for its question. */
export const LOADER_STEP_MS = 1820;
export const LOADER_ASK_AT = 0.53;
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
    const target = L.questions[step] && !answered ? LOADER_ASK_AT : 1;
    // Resume from where the step paused (the question), not from 0.
    const start = performance.now() - (answered ? LOADER_ASK_AT : 0) * LOADER_STEP_MS;
    const iv = setInterval(() => {
      const val = Math.min(target, (performance.now() - start) / LOADER_STEP_MS);
      setP(val);
      if (val >= target) {
        clearInterval(iv);
        if (target < 1) setAsking(true);
        else {
          setP(0);
          setAnswered(false);
          setStep((s) => s + 1);
        }
      }
    }, 40);
    return () => clearInterval(iv);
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
                <span style={{ transform: `scaleX(${pct / 100})` }} />
              </span>
            </li>
          );
        })}
      </ol>
      <div className={v.loaderCards}>
        <section className={cx(ui.card, loaderCss.fact)} aria-label={L.researchLabel}>
          <span className={cx(ui.label, loaderCss.factLabel)}>
            <Img src={obj("book-sound")} />
            {L.researchLabel}
          </span>
          <p className={loaderCss.factText}>
            <Rich text={L.research} />
          </p>
          <span className={ui.small}>{L.researchSource}</span>
        </section>
      </div>
      <ReviewMarquee show={DEMO_TOOLS || !COPY.paywall.reviewsDraft} />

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

/** Not dismissible: the loader waits for the answer. */
function MicroQuestion({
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
      <div className={loaderCss.micro}>
        <div className={loaderCss.microHead}>
          <span className={cx(ui.label, ui.cobalt)}>{COPY.loader.quick}</span>
          <h2 className={loaderCss.microTitle}>{q}</h2>
        </div>
        <div
          className={cx(loaderCss.microGrid, options.length === 2 && loaderCss.microGrid2)}
          role="radiogroup"
          aria-label={q}
        >
          {options.map((o) => (
            <button
              key={o}
              type="button"
              role="radio"
              aria-checked={shown === o}
              className={cx(loaderCss.microBtn, shown === o && loaderCss.microOn)}
              onClick={() => {
                if (picked) return;
                setPicked(o);
                onPick(o);
              }}
            >
              {o}
            </button>
          ))}
        </div>
      </div>
    </Sheet>
  );
}

/**
 * 26 · Email gate: one input with the domain dropdown, privacy line, bonus banner, weekly-tip checkbox. Typos are
 * fixed on submit. No password, no sign-in. The lead isn't sent anywhere yet (services are mocked for v1).
 */
export function EmailGate({ st, next }: V1Props) {
  const E = COPY.email;
  const [email, setEmail] = useState(st.email ?? "");
  const [tips, setTips] = useState(st.marketing);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const fix = typoFix(email);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const val = fixEmailTypo(email.trim().toLowerCase());
    if (!EMAIL_RE.test(val)) return setError(E.invalid);
    setBusy(true);
    updateV1((s) => ({ ...s, email: val, marketing: tips }));
    services.tracking.event("v1_email_submitted", { domain: val.split("@")[1], opt_in: tips });
    inputRef.current?.blur();
    next();
  };

  return (
    <Frame st={st}>
      <span className={v.readyBadge}>
        <Icon name="check" size={14} stroke={3} />
        {fill(COPY.plan.id, { n: planNumber(st.sessionId) })}
      </span>
      <h1 className={cx(ui.title, ui.balance, v.emailTitle)}>{E.title}</h1>
      <form onSubmit={submit} noValidate className={emailCss.form}>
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
            <Icon name="gift" size={20} stroke={2} />
          </span>
          <span>
            <Rich text={E.bonus} />
          </span>
        </p>
        <label className={v.check}>
          <input type="checkbox" checked={tips} onChange={(e) => setTips(e.target.checked)} />
          <span className={cx(ui.box, tips && ui.boxOn)} aria-hidden="true">
            {tips && <Icon name="check" size={14} stroke={3.2} />}
          </span>
          {E.tips}
        </label>
        <PrimaryButton type="submit" busy={busy} disabled={busy} className={emailCss.submit}>
          {busy ? E.saving : E.cta}
        </PrimaryButton>
      </form>
      <p className={sh.legal}>{E.noSpam}</p>
    </Frame>
  );
}

const BAR_HEIGHTS = Array.from({ length: SIGNS_MAX }, (_, i) =>
  Math.round(12 + 32 * jit(i, 2, 0.55)),
);

/** 27 · Profile reveal: dark card with the portrait and the archetype, signs found, habits to change first. Short. */
export function Profile({ st, next }: V1Props) {
  const P = COPY.profile;
  const A = ARCHETYPES[archetype(st.answers)];
  const n = signals(st.answers);
  const count = useCountUp(n, 700, 350);
  return (
    <Frame st={st}>
      <span className={cx(ui.label, resultCss.label)}>{P.label}</span>
      <section className={cx(ui.navy, resultCss.hero)}>
        <span className={resultCss.glow} aria-hidden="true" />
        <Img
          src={PORTRAIT[st.answers.gender ?? "woman"]}
          className={cx(resultCss.portrait, v.breathe)}
          priority
        />
        <div className={resultCss.heroText}>
          <span className={resultCss.youre}>{P.youre}</span>
          <h1 className={resultCss.heroName}>{A.name}</h1>
          <p className={cx(resultCss.tag, v.profileTag)}>{A.tag}</p>
        </div>
      </section>

      <section className={cx(ui.card, resultCss.gapCard)} aria-label="Signs">
        <p className={resultCss.showed}>
          <span aria-hidden="true">
            <Rich text={fill(P.showed, { n: count, max: SIGNS_MAX })} />
          </span>
          <span className="sr-only">
            {fill(P.showed, { n, max: SIGNS_MAX }).replace(/\*/g, "")}
          </span>
        </p>
        <div className={resultCss.gapBars} aria-hidden="true">
          {BAR_HEIGHTS.map((h, i) => {
            const on = i < n;
            return (
              <span
                key={i}
                className={cx(
                  on && resultCss.gapBarLit,
                  on ? (i < 7 ? resultCss.barLight : resultCss.barCobalt) : resultCss.barOff,
                )}
                style={{ height: h, animationDelay: `${350 + i * 40}ms` }}
              />
            );
          })}
        </div>
      </section>

      <h2 className={resultCss.habitsTitle}>{P.habits}</h2>
      <div className={resultCss.habits}>
        {A.habits.map((h, i) => (
          <span key={h} className={cx(sh.habitChip, resultCss.habit)}>
            <span className={resultCss.habitNum}>{i + 1}</span>
            {h}
          </span>
        ))}
      </div>
      {st.answers.voice_check === "done" && <p className={cx(ui.small, sh.lead)}>{P.voiceCheck}</p>}

      <div className={cx(ui.sticky, resultCss.bar)}>
        <PrimaryButton onClick={next}>{P.cta}</PrimaryButton>
      </div>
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

/** 28 · Plan ready (Woofz 17): creative + plan id, Now → Goal chart, plan list, social proof strip. */
export function PlanReady({ st, next }: V1Props) {
  const P = COPY.plan;
  const a = st.answers;
  const md = momentDate(a);
  const goal = GOAL_READY[a.situation ?? ""] ?? "Speaking";
  const blocks = planBlocks(planDays(a));
  return (
    <Frame st={st}>
      <figure className={v.planHero}>
        <Img
          src={PORTRAIT[a.gender ?? "woman"]}
          className={cx(v.planHeroImg, v.breathe)}
          priority
        />
        <span className={v.planId}>{fill(P.id, { n: planNumber(st.sessionId) })}</span>
      </figure>
      <h1 className={planCss.planTitle}>
        {md ? fill(P.readyBy, { goal, date: fmt(md) }) : fill(P.readyIn, { goal })}
      </h1>
      <NowGoal answers={nowGoalAnswers(a)} now={nowLabel(a)} goal={goalLabel(a)} />
      <section className={cx(ui.card, planCss.blocks)} aria-label="Plan">
        <ol>
          {P.blocks.map((b, i) => {
            const [from, to] = blocks[i];
            return (
              <li key={b} className={cx(planCss.block, i === 0 && planCss.blockFirst)}>
                <span className={planCss.blockNum}>{i + 1}</span>
                <span className={planCss.blockText}>
                  <span className={planCss.blockTitle}>{b}</span>
                  <span className={planCss.blockWhen}>
                    {from === to ? fill(P.day, { from }) : fill(P.days, { from, to })}
                  </span>
                </span>
              </li>
            );
          })}
        </ol>
      </section>
      <p className={v.proofStrip}>
        <span>★ {P.rating}</span>
        <span>{P.same}</span>
      </p>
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
    <div className={v.marquee} aria-label="Reviews">
      <div className={v.marqueeTrack}>
        {items.map(([text, who], i) => (
          <figure
            key={i}
            className={cx(ui.card, v.marqueeCard)}
            aria-hidden={i >= COPY.loader.reviews.length}
          >
            <span className={v.stars} aria-hidden="true">
              ★★★★★
            </span>
            <blockquote>{text}</blockquote>
            <figcaption>{who}</figcaption>
          </figure>
        ))}
      </div>
    </div>
  );
}
