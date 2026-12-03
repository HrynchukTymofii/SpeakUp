import { useId } from "react";

const INK = "var(--on-pastel)";

/**
 * Unit 3 · Pauses and punctuation: a comma and a full stop as two characters. The marks above
 * them are the beats to wait: one for the comma, two for the full stop.
 */
export function Unit3Pauses({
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
  const stop = `unit3-stop-${uid}`;
  const comma = `unit3-comma-${uid}`;
  const shine = `unit3-shine-${uid}`;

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
        <radialGradient id={stop} cx="36%" cy="28%" r="78%">
          <stop offset="0" style={{ stopColor: "var(--mascot-light)" }} />
          <stop offset="0.5" style={{ stopColor: "var(--mascot-mid)" }} />
          <stop offset="1" style={{ stopColor: "var(--mascot-deep)" }} />
        </radialGradient>
        <linearGradient id={comma} x1="0.2" y1="0" x2="0.7" y2="1">
          <stop offset="0" style={{ stopColor: "var(--peach-2)" }} />
          <stop offset="0.55" style={{ stopColor: "var(--orange)" }} />
          <stop offset="1" style={{ stopColor: "var(--brand)" }} />
        </linearGradient>
        <linearGradient id={shine} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" style={{ stopColor: "var(--card)", stopOpacity: 0.7 }} />
          <stop offset="1" style={{ stopColor: "var(--card)", stopOpacity: 0 }} />
        </linearGradient>
      </defs>

      {/* beats to wait: one above the comma, two above the full stop */}
      <path
        d="M36 12v15M79 12v15M91 12v15"
        fill="none"
        stroke="var(--brand)"
        strokeWidth="5.4"
        strokeLinecap="round"
      />

      {/* the comma: a round head with a tail that curls below the line */}
      <path
        d="M36 40C48.2 40 58 49.8 58 62C58 83 44.5 100.5 26.5 108.5C22.4 110.3 19.4 105.4 22.8 102.6C29.4 97.2 33.2 90.6 33.9 83.9C22.7 82.8 14 73.4 14 62C14 49.8 23.8 40 36 40Z"
        fill={`url(#${comma})`}
      />
      <ellipse
        cx="29"
        cy="48.5"
        rx="8"
        ry="3.6"
        fill={`url(#${shine})`}
        transform="rotate(-24 29 48.5)"
      />
      <ellipse cx="24" cy="67" rx="3.6" ry="2.2" fill="var(--rose)" opacity="0.85" />
      <ellipse cx="48" cy="67" rx="3.6" ry="2.2" fill="var(--rose)" opacity="0.85" />
      <g fill="none" stroke={INK} strokeWidth="3.4" strokeLinecap="round">
        <path d="M26 60.5c1-3.4 5.4-3.4 6.4 0M39.6 60.5c1-3.4 5.4-3.4 6.4 0" />
        <path d="M32 68.5c2.2 2.6 5.8 2.6 8 0" />
      </g>

      {/* the full stop */}
      <circle cx="85" cy="62" r="22" fill={`url(#${stop})`} />
      <ellipse
        cx="77"
        cy="48.5"
        rx="8"
        ry="3.6"
        fill={`url(#${shine})`}
        transform="rotate(-24 77 48.5)"
      />
      <ellipse cx="73" cy="67" rx="3.6" ry="2.2" fill="var(--rose)" opacity="0.85" />
      <ellipse cx="97" cy="67" rx="3.6" ry="2.2" fill="var(--rose)" opacity="0.85" />
      <circle cx="78.5" cy="59.5" r="2.9" fill={INK} />
      <circle cx="91.5" cy="59.5" r="2.9" fill={INK} />
      <path
        d="M81 68.5c2.2 2.6 5.8 2.6 8 0"
        fill="none"
        stroke={INK}
        strokeWidth="3.4"
        strokeLinecap="round"
      />
    </svg>
  );
}
