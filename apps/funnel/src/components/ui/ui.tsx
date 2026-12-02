"use client";

import type { ButtonHTMLAttributes, CSSProperties, ReactNode } from "react";
import { Icon } from "./Icon";
import s from "./ui.module.css";

export function cx(...c: (string | false | null | undefined)[]) {
  return c.filter(Boolean).join(" ");
}

export const ui = s;

/* ---------- Header + progress ---------- */

export function Header({
  onBack,
  stage,
  fill,
  checks,
  logo,
  logoSrc = "/img/brand/unmuted-logo.webp",
}: {
  onBack?: (() => void) | null;
  /** Chapter title (centred) + rail with chapter circles. Omit to hide (email, result, plan…). */
  stage?: { n: 1 | 2 | 3 | 4; label: string } | null;
  fill?: number;
  /** A white check in each passed circle after the first (v1 / v2; the quiz keeps plain filled circles). */
  checks?: boolean;
  /** Brand logo: only on a funnel's first screen, so later screens stay focused on the question. */
  logo?: boolean;
  /** Which logo file (353×72): the colour one unless the funnel has its own. */
  logoSrc?: string;
}) {
  return (
    <>
      <header className={s.header}>
        {onBack && (
          <button type="button" className={s.backBtn} aria-label="Back" onClick={onBack}>
            <Icon name="back" size={24} />
          </button>
        )}
        {logo ? (
          <Img
            priority
            className={s.logo}
            src={logoSrc}
            alt="Unmuted"
            width={353}
            height={72}
          />
        ) : (
          stage && <span className={s.stageTitle}>{stage.label}</span>
        )}
      </header>
      {stage && (
        <div
          className={s.track}
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={4}
          aria-valuenow={stage.n - 1 + (fill ?? 0)}
          aria-valuetext={`Stage ${stage.n} of 4: ${stage.label}`}
        >
          <span className={s.rail}>
            <span
              className={s.railFill}
              style={{ transform: `scaleX(${(stage.n - 1 + Math.min(1, fill ?? 0)) / 4})` }}
            />
          </span>
          {/* A circle at each chapter boundary: passed ones filled, the one being worked towards ringed. */}
          {[0, 1, 2, 3, 4].map((k) => (
            <span
              key={k}
              className={cx(s.node, k < stage.n && s.nodeDone, k === stage.n && s.nodeNow)}
              style={{ left: `${k * 25}%` }}
            >
              {checks && k > 0 && k < stage.n && (
                <svg className={s.nodeCheck} viewBox="0 0 12 12" aria-hidden="true">
                  <path
                    d="M2.5 6.2 5 8.5l4.5-5"
                    fill="none"
                    stroke="#fff"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
              )}
            </span>
          ))}
        </div>
      )}
    </>
  );
}

/* ---------- Buttons ---------- */

type BtnProps = Omit<ButtonHTMLAttributes<HTMLButtonElement>, "className"> & {
  className?: string;
  busy?: boolean;
  onNavy?: boolean;
  children: ReactNode;
};

export function PrimaryButton({
  className,
  busy,
  onNavy,
  children,
  type,
  disabled,
  ...rest
}: BtnProps) {
  return (
    <button
      type={type ?? "button"}
      className={cx(s.primary, onNavy && s.onNavy, busy && s.busy, className)}
      disabled={disabled}
      aria-busy={busy || undefined}
      {...rest}
    >
      {busy && <span className={s.spinner} aria-hidden="true" />}
      {children}
    </button>
  );
}

export function SecondaryButton({ className, children, type, ...rest }: BtnProps) {
  return (
    <button type={type ?? "button"} className={cx(s.secondary, className)} {...rest}>
      {children}
    </button>
  );
}

export function TextLink({ className, children, type, ...rest }: BtnProps) {
  return (
    <button type={type ?? "button"} className={cx(s.textLink, className)} {...rest}>
      {children}
    </button>
  );
}

/* ---------- Pictures ---------- */

export function obj(name: string) {
  return `/img/objects/${name}.webp`;
}

/** Plain <img>: the WebPs are already sized; next/image would add a round-trip through the optimizer. */
export function Img({
  src,
  alt = "",
  className,
  style,
  priority,
  lazy,
  width,
  height,
}: {
  src: string;
  alt?: string;
  className?: string;
  style?: CSSProperties;
  priority?: boolean;
  /** Below the fold only. Screens are one viewport tall, so pictures load eagerly by default. */
  lazy?: boolean;
  width?: number;
  height?: number;
}) {
  return (
    <img
      src={src}
      alt={alt}
      className={className}
      style={style}
      width={width}
      height={height}
      decoding="async"
      loading={lazy ? "lazy" : "eager"}
      fetchPriority={priority ? "high" : undefined}
      draggable={false}
    />
  );
}

/* ---------- Wave bars ---------- */

/** Deterministic pseudo-random jitter used across the design sources. */
export const jit = (i: number, seed: number, lo = 0.45) =>
  lo + (1 - lo) * Math.abs(Math.sin((i + seed) * 12.9898));

export function Bars({
  heights,
  colors,
  delay = 0,
  step = 30,
  width = 3,
  gap = 3,
  animate = true,
  className,
  style,
}: {
  heights: number[];
  colors: string | string[];
  delay?: number;
  step?: number;
  width?: number;
  gap?: number;
  animate?: boolean;
  className?: string;
  style?: CSSProperties;
}) {
  return (
    <span className={cx(s.wave, className)} style={{ gap, ...style }} aria-hidden="true">
      {heights.map((h, i) => (
        <span
          key={i}
          className={animate ? s.bar : undefined}
          style={{
            width,
            height: h,
            borderRadius: 9999,
            flex: "none",
            background: Array.isArray(colors) ? colors[i] : colors,
            animationDelay: `${delay + i * step}ms`,
          }}
        />
      ))}
    </span>
  );
}

/** Symmetric speech-like envelope (I2, I3, L1…). */
export function speechWave(
  n: number,
  max: number,
  seed: number,
  min = 4,
  pow = 0.6,
  lo = 0.45,
): number[] {
  const o: number[] = [];
  for (let i = 0; i < n; i++) {
    const t = i / (n - 1);
    const env = Math.pow(Math.sin(Math.PI * (0.05 + 0.9 * t)), pow);
    o.push(Math.max(min, Math.round(min + (max - min) * env * jit(i, seed, lo))));
  }
  return o;
}

/* ---------- Sheet ---------- */

export { Sheet } from "./Sheet";
export { Rich, fill } from "./Rich";

export function CheckBadge({ size = 24 }: { size?: number }) {
  return (
    <span className={s.check} style={{ width: size, height: size }}>
      <Icon name="check" size={Math.round(size * 0.58)} stroke={3} />
    </span>
  );
}
