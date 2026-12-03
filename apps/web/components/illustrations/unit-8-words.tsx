import { useId } from "react";

const INK = "var(--on-pastel)";

/**
 * Unit 8 · Words: a letter tile lands dead centre on a target (the exact word), a spare tile lies
 * beside it and the blob looks on.
 */
export function Unit8Words({
  size = 120,
  className = "",
  label,
}: {
  size?: number;
  className?: string;
  /** Accessible name; without it the picture is decorative (hidden from screen readers). */
  label?: string;
}) {
  // Gradient ids must be unique per instance (several pictures share the path screen).
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const body = `unit8-body-${uid}`;
  const shine = `unit8-shine-${uid}`;

  return (
    <svg
      viewBox="0 0 120 120"
      width={size}
      height={size}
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
      </defs>

      {/* the target */}
      <circle cx="68" cy="50" r="45" fill="var(--brand)" />
      <circle cx="68" cy="50" r="34" fill="var(--card)" />
      <circle cx="68" cy="50" r="23" fill="var(--orange)" />

      {/* the tile that hit the middle: the letter A */}
      <g transform="rotate(-8 68 50)">
        <rect x="54" y="36" width="28" height="28" rx="7" fill="var(--card)" />
        <path
          d="M61.5 57.5l6.5-15 6.5 15M64 52h8"
          fill="none"
          stroke={INK}
          strokeWidth="3.4"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </g>

      {/* a spare tile: the letter Z */}
      <g transform="rotate(12 98 98)">
        <rect x="86" y="86" width="24" height="24" rx="6" fill="var(--peach-2)" />
        <path
          d="M93 93.5h10l-10 9h10"
          fill="none"
          stroke={INK}
          strokeWidth="3.4"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </g>

      <g transform="translate(-4 60) scale(0.5)">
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
        <ellipse cx="37" cy="66" rx="7" ry="4.2" fill="var(--rose)" opacity="0.85" />
        <ellipse cx="83" cy="66" rx="7" ry="4.2" fill="var(--rose)" opacity="0.85" />
        {/* a small face needs heavier marks to survive at 64 px */}
        <path
          d="M40 54c1.8-6 9.2-6 11 0M69 54c1.8-6 9.2-6 11 0"
          fill="none"
          stroke={INK}
          strokeWidth="6"
          strokeLinecap="round"
        />
        <path d="M50 62h20c0 6.4-4.5 11-10 11s-10-4.6-10-11Z" fill={INK} />
      </g>
    </svg>
  );
}
