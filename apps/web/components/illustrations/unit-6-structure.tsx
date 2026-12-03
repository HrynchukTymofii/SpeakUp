import { useId } from "react";

const INK = "var(--on-pastel)";

/**
 * Unit 6 · Structure: three blocks stacked in order (one, two, three dots: point, reason,
 * example) with the blob sitting on top of what it built.
 */
export function Unit6Structure({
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
  const body = `unit6-body-${uid}`;
  const shine = `unit6-shine-${uid}`;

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

      {/* the stack, widest at the bottom */}
      <rect x="16" y="91" width="88" height="21" rx="8" fill="var(--brand)" />
      <rect x="27" y="68" width="66" height="21" rx="8" fill="var(--orange)" />
      <rect x="38" y="45" width="44" height="21" rx="8" fill="var(--peach-2)" />
      <circle cx="60" cy="55.5" r="3.3" fill={INK} />
      <circle cx="54" cy="78.5" r="3.3" fill={INK} />
      <circle cx="66" cy="78.5" r="3.3" fill={INK} />
      <circle cx="48" cy="101.5" r="3.3" fill="var(--card)" />
      <circle cx="60" cy="101.5" r="3.3" fill="var(--card)" />
      <circle cx="72" cy="101.5" r="3.3" fill="var(--card)" />

      <g transform="translate(33 -4.5) scale(0.45)">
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
        <circle cx="46" cy="52" r="5.6" fill={INK} />
        <circle cx="74" cy="52" r="5.6" fill={INK} />
        <path
          d="M52 65c4.4 5 11.6 5 16 0"
          fill="none"
          stroke={INK}
          strokeWidth="6"
          strokeLinecap="round"
        />
      </g>
    </svg>
  );
}
