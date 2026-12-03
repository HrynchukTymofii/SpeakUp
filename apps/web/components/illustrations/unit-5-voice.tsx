import { useId } from "react";

const INK = "var(--on-pastel)";

/**
 * Unit 5 · Voice variety: the blob sings out and its voice rises to a peak and falls again, drawn
 * as sound bars of different heights.
 */
export function Unit5Voice({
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
  const body = `unit5-body-${uid}`;
  const shine = `unit5-shine-${uid}`;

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

      {/* the voice: quiet, louder, peak, and down again */}
      <g fill="none" strokeWidth="7" strokeLinecap="round">
        <path d="M52 38v8" stroke="var(--peach-2)" />
        <path d="M64 30v24" stroke="var(--orange)" />
        <path d="M76 18v48" stroke="var(--brand)" />
        <path d="M88 9v66" stroke="var(--brand)" />
        <path d="M100 24v36" stroke="var(--orange)" />
        <path d="M112 35v14" stroke="var(--peach-2)" />
      </g>

      <g transform="translate(-6 46) scale(0.68)">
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
        <ellipse cx="38.5" cy="65" rx="6" ry="3.6" fill="var(--rose)" opacity="0.8" />
        <ellipse cx="81.5" cy="65" rx="6" ry="3.6" fill="var(--rose)" opacity="0.8" />
        {/* eyes shut with the effort, mouth wide open */}
        <path
          d="M42 52c1.4-5.2 8.6-5.2 10 0M68 52c1.4-5.2 8.6-5.2 10 0"
          fill="none"
          stroke={INK}
          strokeWidth="4.8"
          strokeLinecap="round"
        />
        <ellipse cx="60" cy="67.5" rx="7.2" ry="8.2" fill={INK} />
        <path
          d="M54.6 71.5c1.4-2 3.3-3 5.4-3s4 1 5.4 3c-1.2 2.3-3.1 3.7-5.4 3.7s-4.2-1.4-5.4-3.7Z"
          fill="var(--rose)"
        />
      </g>
    </svg>
  );
}
