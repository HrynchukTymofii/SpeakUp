import { useId } from "react";
import type { IllustrationProps } from "./types";

const INK = "var(--on-pastel)";

/**
 * Celebration scene for a passed big exercise: the blob on a winner's block between a trophy and a
 * flag, under confetti. The blob is drawn here (same body and happy face as `Mascot`) so the scene
 * is one self-contained picture that can be replaced as a whole.
 */
export function UnitComplete({ size = 160, className = "", label }: IllustrationProps) {
  // Gradient ids must be unique per instance.
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const body = `unit-complete-body-${uid}`;
  const shine = `unit-complete-shine-${uid}`;
  const gold = `unit-complete-gold-${uid}`;
  const glow = `unit-complete-glow-${uid}`;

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
        <radialGradient id={body} cx="36%" cy="28%" r="78%">
          <stop offset="0" style={{ stopColor: "var(--mascot-light)" }} />
          <stop offset="0.5" style={{ stopColor: "var(--mascot-mid)" }} />
          <stop offset="1" style={{ stopColor: "var(--mascot-deep)" }} />
        </radialGradient>
        <linearGradient id={shine} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" style={{ stopColor: "var(--card)", stopOpacity: 0.7 }} />
          <stop offset="1" style={{ stopColor: "var(--card)", stopOpacity: 0 }} />
        </linearGradient>
        <linearGradient id={gold} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" style={{ stopColor: "var(--butter)" }} />
          <stop offset="1" style={{ stopColor: "var(--chart-warn)" }} />
        </linearGradient>
        <radialGradient id={glow}>
          <stop offset="0" style={{ stopColor: "var(--glow)", stopOpacity: 0.9 }} />
          <stop offset="1" style={{ stopColor: "var(--glow)", stopOpacity: 0 }} />
        </radialGradient>
      </defs>

      {/* the one soft lavender glow, then the ground */}
      <circle cx="80" cy="56" r="56" fill={`url(#${glow})`} />
      <ellipse cx="80" cy="106" rx="66" ry="9" fill="var(--peach)" />

      {/* confetti and streamers */}
      <g>
        <rect
          x="27"
          y="30"
          width="7"
          height="3.4"
          rx="1.2"
          fill="var(--brand)"
          transform="rotate(-24 30.5 31.7)"
        />
        <rect
          x="63"
          y="7"
          width="6.5"
          height="3.2"
          rx="1.2"
          fill="var(--chart-good)"
          transform="rotate(18 66 8.6)"
        />
        <rect
          x="127"
          y="30"
          width="7"
          height="3.4"
          rx="1.2"
          fill="var(--mascot-deep)"
          transform="rotate(32 130.5 31.7)"
        />
        <rect
          x="12"
          y="62"
          width="6"
          height="3"
          rx="1.2"
          fill="var(--chart-warn)"
          transform="rotate(40 15 63.5)"
        />
        <circle cx="47" cy="15" r="2.6" fill="var(--chart-warn)" />
        <circle cx="97" cy="9" r="2.2" fill="var(--orange)" />
        <circle cx="16" cy="46" r="2.2" fill="var(--mascot-mid)" />
        <circle cx="149" cy="42" r="2.4" fill="var(--chart-bad)" opacity="0.8" />
        <path
          d="M40 44c4.5-3.5-2.5-7.5 2.5-11.5"
          fill="none"
          stroke="var(--orange)"
          strokeWidth="2.2"
          strokeLinecap="round"
        />
        <path
          d="M113 38c-4.5-3 2-7-2.5-11"
          fill="none"
          stroke="var(--chart-good)"
          strokeWidth="2.2"
          strokeLinecap="round"
        />
        <path d="M114 8l1.9 5 5 1.9-5 1.9-1.9 5-1.9-5-5-1.9 5-1.9Z" fill={`url(#${gold})`} />
        <path
          d="M22 16l1.4 3.6 3.6 1.4-3.6 1.4-1.4 3.6-1.4-3.6-3.6-1.4 3.6-1.4Z"
          fill="var(--brand)"
        />
      </g>

      {/* flag */}
      <path d="M125 55h21l-5.5 7 5.5 7h-21Z" fill="var(--brand)" />
      <path d="M125 105V52" fill="none" stroke={INK} strokeWidth="2.8" strokeLinecap="round" />

      {/* trophy */}
      <g>
        <path
          d="M24.5 74.5h-4.6v3a6.4 6.4 0 0 0 6.1 6.3M45.5 74.5h4.6v3a6.4 6.4 0 0 1-6.1 6.3"
          fill="none"
          stroke="var(--chart-warn)"
          strokeWidth="2.8"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path d="M24 70.5h22v11a11 11 0 0 1-22 0Z" fill={`url(#${gold})`} />
        <rect x="32.8" y="91.5" width="4.4" height="7" fill="var(--chart-warn)" />
        <rect x="26" y="98" width="18" height="6" rx="3" fill={`url(#${gold})`} />
        <path
          d="M28.5 74.5v6.5"
          fill="none"
          stroke="var(--card)"
          strokeWidth="2.2"
          strokeLinecap="round"
          opacity="0.7"
        />
      </g>

      {/* winner's block */}
      <rect x="53" y="85" width="54" height="21" rx="7" fill="var(--line-2)" />
      <rect x="53" y="83" width="54" height="20" rx="7" fill="var(--card)" />
      <path
        d="M80 87.6l1.5 3.7 4 .3-3.1 2.6 1 3.9-3.4-2.1-3.4 2.1 1-3.9-3.1-2.6 4-.3Z"
        fill="var(--brand)"
      />

      {/* the blob: Mascot's body and happy face at 0.62 scale, standing on the block */}
      <g transform="translate(42.8 23.5) scale(0.62)">
        <path
          d="M56.6 16C81.7 16 102 33.3 102 54.6C102 79.7 82.4 100 58.3 100C36.1 100 18 81.9 18 59.7C18 35.6 35.3 16 56.6 16Z"
          fill={`url(#${body})`}
        />
        <ellipse
          cx="44"
          cy="32"
          rx="14"
          ry="6.5"
          fill={`url(#${shine})`}
          transform="rotate(-24 44 32)"
        />
        <ellipse cx="38.5" cy="64" rx="6" ry="3.6" fill="var(--rose)" opacity="0.75" />
        <ellipse cx="81.5" cy="64" rx="6" ry="3.6" fill="var(--rose)" opacity="0.75" />
        <path
          d="M41 53c1.8-4.6 8.2-4.6 10 0M69 53c1.8-4.6 8.2-4.6 10 0"
          fill="none"
          stroke={INK}
          strokeWidth="3.6"
          strokeLinecap="round"
        />
        <path d="M50 61.5h20c0 6.4-4.5 11-10 11s-10-4.6-10-11Z" fill={INK} />
        <path
          d="M54.5 69.8c1.4-2.2 3.4-3.2 5.5-3.2s4.1 1 5.5 3.2c-1.6 1.2-3.5 1.8-5.5 1.8s-3.9-.6-5.5-1.8Z"
          fill="var(--rose)"
        />
      </g>
    </svg>
  );
}
