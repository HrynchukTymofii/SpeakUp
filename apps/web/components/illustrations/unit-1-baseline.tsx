import { useId } from "react";

const INK = "var(--on-pastel)";

/**
 * Unit 1 · Your baseline: the blob stands tall with its eyes closed, breathing out slowly; the two
 * rings are the breath moving out from the body.
 */
export function Unit1Baseline({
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
  const body = `unit1-body-${uid}`;
  const shine = `unit1-shine-${uid}`;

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

      {/* breath: an inner ring and a fainter, broken outer ring */}
      <circle cx="60" cy="58" r="45" fill="none" stroke="var(--peach-2)" strokeWidth="3.4" />
      <g fill="none" stroke="var(--orange)" strokeWidth="3.4" strokeLinecap="round">
        <path d="M14.5 34A54 54 0 0 1 38 8.7" />
        <path d="M82 8.7A54 54 0 0 1 105.5 34" />
        <path d="M112.6 70A54 54 0 0 1 104 89.5" opacity="0.55" />
        <path d="M16 89.5A54 54 0 0 1 7.4 70" opacity="0.55" />
      </g>

      {/* the ground it stands on */}
      <ellipse cx="60" cy="106" rx="27" ry="4.5" fill="var(--peach-2)" />

      <g transform="translate(13.2 20) scale(0.78)">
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
        {/* eyes closed, a small calm smile */}
        <g fill="none" stroke={INK} strokeWidth="4.2" strokeLinecap="round">
          <path d="M41.5 52c1.6 4.4 8.4 4.4 10 0M68.5 52c1.6 4.4 8.4 4.4 10 0" />
          <path d="M54 65c3.3 3.6 8.7 3.6 12 0" />
        </g>
      </g>
    </svg>
  );
}
