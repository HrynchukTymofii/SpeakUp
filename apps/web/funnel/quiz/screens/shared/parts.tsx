"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { Icon } from "@/funnel/quiz/components/ui/Icon";
import {
  CheckBadge,
  Img,
  PrimaryButton,
  Rich,
  Sheet,
  cx,
  obj,
  ui,
} from "@/funnel/quiz/components/ui/ui";
import { COMMON } from "@/funnel/quiz/content/screens";
import { SCREENS, optsOf } from "@/funnel/quiz/content/quiz";
import { prefersReducedMotion } from "@/funnel/quiz/lib/device";
import type { Answers, Option, ScreenId } from "@/funnel/quiz/lib/quiz/types";
import type { FunnelState } from "@/funnel/quiz/lib/store";
import { services } from "@/funnel/quiz/services";
import sh from "./shared.module.css";

/** Selected state at once, advance after 280ms (Foundations). Ignores taps while advancing. */
export function usePick(next: () => void) {
  const busy = useRef(false);
  const t = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (t.current) clearTimeout(t.current);
    },
    [],
  );
  return (select: () => void, then: () => void = next, wait = 280) => {
    if (busy.current) return;
    busy.current = true;
    select();
    t.current = setTimeout(then, wait);
  };
}

export const answerOf = (a: Answers, id: ScreenId) => (a as Record<string, unknown>)[id];

/** Question title (26/700) with the screen's sub line when it has one. */
export function Title({
  id,
  balance,
  children,
}: {
  id: ScreenId;
  balance?: boolean;
  children?: ReactNode;
}) {
  const d = SCREENS[id];
  if (!d.sub)
    return <h1 className={cx(ui.title, ui.q, balance && ui.balance)}>{children ?? d.title}</h1>;
  return (
    <div className={ui.head}>
      <h1 className={cx(ui.title, balance && ui.balance)}>{children ?? d.title}</h1>
      <p className={ui.sub}>{d.sub}</p>
    </div>
  );
}

/** Pinned-to-bottom Continue on info screens. */
export function Continue({ next, label = COMMON.continue }: { next: () => void; label?: string }) {
  return (
    <div className={ui.cta}>
      <PrimaryButton onClick={next}>{label}</PrimaryButton>
    </div>
  );
}

/** Single-choice option rows: object tile (default), big rows with chevron (Q7) or plain text (Q11). */
export function OptionRows({
  id,
  st,
  onPick,
  variant = "object",
  muteLast,
}: {
  id: ScreenId;
  st: FunnelState;
  onPick: (o: Option) => void;
  variant?: "object" | "big" | "plain";
  muteLast?: boolean;
}) {
  const opts = optsOf(id, st.answers);
  const cur = answerOf(st.answers, id);
  return (
    <div className={ui.list} role="radiogroup" aria-label={SCREENS[id].title}>
      {opts.map((o, i) => {
        const on = cur === o.v;
        return (
          <button
            key={o.v}
            type="button"
            role="radio"
            aria-checked={on}
            className={cx(
              ui.row,
              variant === "big" && ui.rowBig,
              variant === "plain" && sh.rowText,
              on && ui.rowOn,
            )}
            style={{
              animationDelay: `${(variant === "big" ? 120 : 0) + i * (variant === "big" ? 50 : 40)}ms`,
            }}
            onClick={() => onPick(o)}
          >
            {o.img && variant !== "plain" && (
              <span className={cx(ui.tile, variant === "big" && ui.tileBig)} aria-hidden="true">
                <Img src={obj(o.img)} />
              </span>
            )}
            <span
              className={cx(ui.rowLabel, muteLast && i === opts.length - 1 && !on && ui.rowMuted)}
            >
              {o.t}
            </span>
            {on ? (
              <CheckBadge />
            ) : variant === "big" ? (
              <Icon name="chevron" size={18} stroke={2.2} color="#A1A1AA" />
            ) : null}
          </button>
        );
      })}
    </div>
  );
}

/** Bottom sheet some answers open before advancing (Q11 "Yes, more than once", Q14 "I hated it"). */
export function OptionSheet({ o, onContinue }: { o: Option; onContinue: () => void }) {
  const s = o.sheet!;
  useEffect(() => services.tracking.event("sheet_shown", { title: s.title }), [s.title]);
  return (
    <Sheet label={s.title}>
      {s.backdrop === "cool" ? (
        <figure className={cx(ui.scene, ui.sceneCool, sh.sheetFig)}>
          <Img src={s.scene} alt={s.alt} className={cx(ui.sceneImg, sh.sheetScene)} />
        </figure>
      ) : (
        <figure className={cx(ui.scene, sh.sheetFig, sh.sheetObj)}>
          <Img src={s.scene} alt={s.alt} />
        </figure>
      )}
      <h2 className={sh.sheetTitle}>{s.title}</h2>
      <p className={cx(ui.body, sh.sheetBody)}>
        {s.body}
        {s.em && <Rich text={`*${s.em}*`} />}
      </p>
      <PrimaryButton className={sh.sheetCta} onClick={onContinue} autoFocus>
        {COMMON.continue}
      </PrimaryButton>
    </Sheet>
  );
}

/** Multi-select toggle with exclusive options ("No one says anything") and a max (chips: oldest pick drops). */
export function toggle(opts: Option[], cur: string[], v: string, max?: number): string[] {
  const o = opts.find((y) => y.v === v)!;
  let arr = cur.slice();
  if (arr.includes(v)) return arr.filter((y) => y !== v);
  if (o.x) return [v];
  arr = arr.filter((y) => !opts.find((z) => z.v === y)?.x);
  if (max && arr.length >= max) arr.shift();
  arr.push(v);
  return arr;
}

/** Counts 0 → value (ease-out); the final value belongs in an accessible label next to it. */
export function useCountUp(to: number, ms = 700, delay = 0): number {
  const [n, setN] = useState(0);
  const reduced = prefersReducedMotion();
  useEffect(() => {
    if (reduced) return;
    let raf = 0;
    let start = 0;
    const tick = (t: number) => {
      if (!start) start = t + delay;
      const p = Math.min(1, Math.max(0, (t - start) / ms));
      setN(Math.round(to * (1 - Math.pow(1 - p, 3))));
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    // rAF pauses in background webviews and is throttled in Low Power Mode: always land on the final value.
    const done = setTimeout(() => setN(to), delay + ms + 80);
    return () => {
      cancelAnimationFrame(raf);
      clearTimeout(done);
    };
  }, [to, ms, delay, reduced]);
  return reduced ? to : n;
}

/** Scene card with a bottom-aligned illustration on the warm (or cool) backdrop. */
export function Scene({
  src,
  alt,
  height,
  inset,
  imgHeight,
  cool,
  className,
  children,
}: {
  src: string;
  alt: string;
  height: number;
  /** [top, sides] in px: how far the picture sits from the card edge. */
  inset: [number, number];
  /** Picture height when something covers the bottom of the card (default: down to the bottom edge). */
  imgHeight?: number;
  cool?: boolean;
  className?: string;
  children?: ReactNode;
}) {
  // Sizes come from each screen's design, so they are passed in rather than written per screen in CSS.
  const box = {
    top: inset[0],
    left: inset[1],
    width: `calc(100% - ${inset[1] * 2}px)`,
    height: imgHeight ?? height - inset[0],
  };
  return (
    <figure className={cx(ui.scene, cool && ui.sceneCool, className)} style={{ height }}>
      <Img src={src} alt={alt} className={ui.sceneImg} priority style={box} />
      {children}
    </figure>
  );
}
