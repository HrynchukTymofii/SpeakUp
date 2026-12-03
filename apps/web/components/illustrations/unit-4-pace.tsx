import { useId } from "react";

const INK = "var(--on-pastel)";

/**
 * Unit 4 · Pace: a metronome with a face. Its arm leans to one side with a faint copy on the
 * other, so the swing reads without animation.
 */
export function Unit4Pace({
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
  const body = `unit4-body-${uid}`;
  const shine = `unit4-shine-${uid}`;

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
        <radialGradient id={body} cx="36%" cy="22%" r="85%">
          <stop offset="0" style={{ stopColor: "var(--mascot-light)" }} />
          <stop offset="0.5" style={{ stopColor: "var(--mascot-mid)" }} />
          <stop offset="1" style={{ stopColor: "var(--mascot-deep)" }} />
        </radialGradient>
        <linearGradient id={shine} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" style={{ stopColor: "var(--card)", stopOpacity: 0.7 }} />
          <stop offset="1" style={{ stopColor: "var(--card)", stopOpacity: 0 }} />
        </linearGradient>
      </defs>

      {/* body: a soft pyramid */}
      <path
        d="M50.5 24h19a7 7 0 0 1 6.8 5.3l17.4 68.2A7.6 7.6 0 0 1 86.3 107H33.7a7.6 7.6 0 0 1-7.4-9.5l17.4-68.2A7 7 0 0 1 50.5 24Z"
        fill={`url(#${body})`}
      />
      <ellipse
        cx="52"
        cy="36"
        rx="6.5"
        ry="3"
        fill={`url(#${shine})`}
        transform="rotate(-20 52 36)"
      />

      {/* where the arm was a beat ago */}
      <g opacity="0.3">
        <path
          d="M60 76L35 15"
          fill="none"
          stroke="var(--brand)"
          strokeWidth="4.4"
          strokeLinecap="round"
        />
        <rect
          x="35.5"
          y="26"
          width="17"
          height="12"
          rx="4.5"
          fill="var(--brand)"
          transform="rotate(-22.3 44 32)"
        />
      </g>

      {/* the arm, its weight and the pivot */}
      <path
        d="M60 76L85 15"
        fill="none"
        stroke="var(--brand)"
        strokeWidth="4.4"
        strokeLinecap="round"
      />
      <rect
        x="67.5"
        y="26"
        width="17"
        height="12"
        rx="4.5"
        fill="var(--brand)"
        transform="rotate(22.3 76 32)"
      />
      <circle cx="60" cy="76" r="4.6" fill="var(--brand)" />

      {/* face, under the pivot */}
      <ellipse cx="43.5" cy="92" rx="4.6" ry="2.8" fill="var(--rose)" opacity="0.85" />
      <ellipse cx="76.5" cy="92" rx="4.6" ry="2.8" fill="var(--rose)" opacity="0.85" />
      <g fill="none" stroke={INK} strokeWidth="3.4" strokeLinecap="round">
        <path d="M46 87c1-3.6 5.8-3.6 6.8 0M67.2 87c1-3.6 5.8-3.6 6.8 0" />
        <path d="M55.5 93.5c2.5 2.8 6.5 2.8 9 0" />
      </g>
    </svg>
  );
}
