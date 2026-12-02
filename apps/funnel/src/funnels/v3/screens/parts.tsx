"use client";

import {
  Fragment,
  useEffect,
  useLayoutEffect,
  useRef,
  type ButtonHTMLAttributes,
  type ReactNode,
} from "react";
import { Img, cx } from "@/components/ui/ui";
import { actFill, visible } from "../engine";
import { goBack, type V3State } from "../state";
import type { Ctx, FunnelDef, Step, Tone } from "../types";
import s from "./v3.module.css";

export interface V3Props<S extends Step = Step> {
  st: V3State;
  def: FunnelDef;
  step: S;
  c: Ctx;
  next: () => void;
}

/** Steps with no way back (the opener, the loader, the paywall) and with no progress rail (email onwards). */
const NO_BACK = new Set<Step["kind"]>(["loader", "paywall"]);
const NO_RAIL = new Set<Step["kind"]>(["email", "result", "paywall"]);

/** A full-colour tone (styles/theme-v3-gap.css paints the window from data-v3-beat on <html>). */
export type Beat = Exclude<Tone, "light">;

/** The window and the browser bar take the screen's colour, in the same frame as the screen. */
function usePagePaint(beat: Beat | undefined) {
  useLayoutEffect(() => {
    const root = document.documentElement;
    if (beat) root.dataset.v3Beat = beat;
    else delete root.dataset.v3Beat;
    const colour = getComputedStyle(root)
      .getPropertyValue(beat ? "--v3-beat-bg" : "--bg")
      .trim();
    const meta = document.querySelector('meta[name="theme-color"]');
    const before = meta?.getAttribute("content") ?? null;
    if (colour) meta?.setAttribute("content", colour);
    return () => {
      delete root.dataset.v3Beat;
      if (before) meta?.setAttribute("content", before);
    };
  }, [beat]);
}

/**
 * The progress rail. The Moment: one segment per act. The Gap: one bar per screen, like a recording that grows
 * as you answer (the heights are fixed per position, so the strip doesn't jump between screens).
 */
function Rail({ st, def }: { st: V3State; def: FunnelDef }) {
  const act = def.steps.find((x) => x.id === st.cur)!.act;
  const fills = actFill(def, st.cur, st.answers);
  const steps = visible(def, st.answers).filter((x) => !NO_RAIL.has(x.kind));
  const at = steps.findIndex((x) => x.id === st.cur);
  return (
    <div
      className={s.rail}
      role="progressbar"
      aria-valuemin={0}
      aria-valuemax={steps.length}
      aria-valuenow={Math.max(0, at)}
      aria-valuetext={`Part ${act} of ${def.acts.length}: ${def.acts[act - 1]}`}
    >
      <div className={s.segs}>
        {fills.map((f, i) => (
          <span key={i} className={s.seg}>
            <span style={{ transform: `scaleX(${f})` }} />
          </span>
        ))}
      </div>
      <div className={s.wave} aria-hidden="true">
        {steps.map((x, i) => (
          <span
            key={x.id}
            className={cx(i < at && s.waveDone, i === at && s.waveNow)}
            style={{ height: `${28 + ((i * 37 + (i % 3) * 23) % 72)}%` }}
          />
        ))}
      </div>
    </div>
  );
}

/** Header (back, the act's name or the logo) + the rail. `beat` = a full-colour reflection, in that tone. */
export function Shell({
  st,
  def,
  step,
  beat,
  className,
  children,
}: {
  st: V3State;
  def: FunnelDef;
  step: Step;
  beat?: Beat;
  className?: string;
  children: ReactNode;
}) {
  usePagePaint(beat);
  const first = def.steps[0].id === step.id;
  const back = !first && !NO_BACK.has(step.kind) && st.hist.length > 0;
  const logo = first || NO_RAIL.has(step.kind);
  return (
    <div className={cx(s.screen, beat && s.beat, className)}>
      <header className={s.top}>
        {back ? (
          <button type="button" className={s.back} aria-label="Back" onClick={goBack}>
            <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
              <path
                d="M15 5l-7 7 7 7"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.2"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </button>
        ) : (
          <span className={s.back} />
        )}
        {logo ? (
          <Img
            priority
            className={s.logo}
            src="/img/brand/unmuted-logo-mono.svg"
            alt="Unmuted"
            height={24}
          />
        ) : (
          <span className={s.act}>{def.acts[step.act - 1]}</span>
        )}
        <span className={s.back} />
      </header>
      {!NO_RAIL.has(step.kind) && <Rail st={st} def={def} />}
      {children}
    </div>
  );
}

/** Copy markup: *marked* (the highlighter) and **bold**. */
export function Marked({ text }: { text: string }): ReactNode {
  return text.split(/(\*\*.+?\*\*|\*.+?\*)/g).map((part, i) =>
    part.startsWith("**") ? (
      <strong key={i}>{part.slice(2, -2)}</strong>
    ) : part.startsWith("*") ? (
      <mark key={i} className={s.mark}>
        {part.slice(1, -1)}
      </mark>
    ) : (
      <Fragment key={i}>{part}</Fragment>
    ),
  );
}

export function Title({ title, sub }: { title: string; sub?: string }) {
  return (
    <div className={s.head}>
      <h1 className={s.title}>{title}</h1>
      {sub && <p className={s.sub}>{sub}</p>}
    </div>
  );
}

type BtnProps = ButtonHTMLAttributes<HTMLButtonElement> & { children: ReactNode };

export function Btn({ className, type, children, ...rest }: BtnProps) {
  return (
    <button type={type ?? "button"} className={cx(s.btn, className)} {...rest}>
      {children}
    </button>
  );
}

/** The pinned bottom button: content scrolls under it. */
export function Cta({
  onClick,
  disabled,
  children = "Continue",
}: {
  onClick: () => void;
  disabled?: boolean;
  children?: ReactNode;
}) {
  return (
    <div className={s.cta}>
      <Btn onClick={onClick} disabled={disabled}>
        {children}
      </Btn>
    </div>
  );
}

/** Show the pick at once, move on after a beat; ignores taps while moving. */
export function usePick(next: () => void) {
  const busy = useRef(false);
  const t = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (t.current) clearTimeout(t.current);
    },
    [],
  );
  // 320ms: long enough to watch the mark sweep across the answer before the screen leaves.
  return (select: () => void, then: () => void = next, wait = 320) => {
    if (busy.current) return;
    busy.current = true;
    select();
    try {
      navigator.vibrate?.(8);
    } catch {
      /* not supported */
    }
    t.current = setTimeout(() => {
      busy.current = false;
      then();
    }, wait);
  };
}
