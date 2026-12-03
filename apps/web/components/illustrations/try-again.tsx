import { useId } from "react";
import type { IllustrationProps } from "./types";

const INK = "var(--on-pastel)";

/**
 * "Not yet" scene for a big exercise that missed its bar: an arrow that landed one ring from the
 * bullseye, and a retry loop. It says "close, go again", so nothing here is red or broken. It has
 * no character of its own: the screen shows the thinking `Mascot` next to it.
 */
export function TryAgain({ size = 160, className = "", label }: IllustrationProps) {
  // Gradient ids must be unique per instance.
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const glow = `try-again-glow-${uid}`;
  const gold = `try-again-gold-${uid}`;

  return (
    <svg
      viewBox="0 0 160 120"
      width={size}
      height={(size * 120) / 160}
      className={`shrink-0 ${className}`}
      role={label ? "img" : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
    >
      <defs>
        <radialGradient id={glow}>
          <stop offset="0" style={{ stopColor: "var(--glow)", stopOpacity: 0.9 }} />
          <stop offset="1" style={{ stopColor: "var(--glow)", stopOpacity: 0 }} />
        </radialGradient>
        <linearGradient id={gold} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" style={{ stopColor: "var(--butter)" }} />
          <stop offset="1" style={{ stopColor: "var(--chart-warn)" }} />
        </linearGradient>
      </defs>

      <circle cx="92" cy="58" r="58" fill={`url(#${glow})`} />
      <ellipse cx="92" cy="110" rx="50" ry="6.5" fill="var(--peach)" />

      {/* target on its stand */}
      <path
        d="M72 92l-9 17M112 92l9 17"
        fill="none"
        stroke="var(--line-2)"
        strokeWidth="4.5"
        strokeLinecap="round"
      />
      <circle cx="92" cy="62" r="41" fill="var(--peach-2)" />
      <circle cx="92" cy="60" r="39" fill="var(--brand)" />
      <circle cx="92" cy="60" r="29.5" fill="var(--card)" />
      <circle cx="92" cy="60" r="19.5" fill="var(--orange)" />
      <circle cx="92" cy="60" r="9" fill="var(--card)" />
      <circle cx="92" cy="60" r="3.2" fill="var(--brand)" />

      {/* the arrow, one ring out from the middle */}
      <ellipse cx="104.5" cy="50.5" rx="3.4" ry="2.2" fill={INK} opacity="0.22" />
      <path
        d="M104 50 128.5 26.3"
        fill="none"
        stroke={INK}
        strokeWidth="3.2"
        strokeLinecap="round"
      />
      <path
        d="M126 28.7l8.8-1.2 4.2-4.3-8.8 1.2ZM126 28.7l1.2-8.8 4.3-4.2-1.2 8.8Z"
        fill="var(--mascot-deep)"
        stroke="var(--mascot-deep)"
        strokeWidth="1.6"
        strokeLinejoin="round"
      />

      {/* retry loop */}
      <path
        d="M37.5 73A15 15 0 1 1 41.5 50.4"
        fill="none"
        stroke="var(--brand)"
        strokeWidth="4.6"
        strokeLinecap="round"
      />
      <path
        d="M46.2 46.4 36.8 54.3 46.8 56Z"
        fill="var(--brand)"
        stroke="var(--brand)"
        strokeWidth="2.4"
        strokeLinejoin="round"
      />

      {/* sparkles */}
      <path d="M22 20l1.9 5 5 1.9-5 1.9-1.9 5-1.9-5-5-1.9 5-1.9Z" fill={`url(#${gold})`} />
      <path
        d="M148 52l1.4 3.6 3.6 1.4-3.6 1.4-1.4 3.6-1.4-3.6-3.6-1.4 3.6-1.4Z"
        fill="var(--brand)"
      />
      <circle cx="12" cy="88" r="2.2" fill="var(--orange)" />
      <circle cx="146" cy="84" r="2.2" fill="var(--chart-warn)" />
    </svg>
  );
}
