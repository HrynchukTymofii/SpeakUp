import { useId } from "react";

const INK = "var(--on-pastel)";

/**
 * Unit 2 · Fillers into pauses: the blob's speech bubble holds two words with a clean pause mark
 * between them, while the "um" dots it used to say drop out of the bubble and fade.
 */
export function Unit2Fillers({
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
  const body = `unit2-body-${uid}`;
  const shine = `unit2-shine-${uid}`;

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

      {/* speech bubble with its tail pointing at the blob */}
      <path d="M50 46l-6 17 22-13Z" fill="var(--peach-2)" />
      <rect x="36" y="6" width="80" height="46" rx="18" fill="var(--peach-2)" />
      {/* word, pause, word */}
      <g fill="none" strokeLinecap="round">
        <path d="M48 29h15M89 29h15" stroke={INK} strokeWidth="5.4" />
        <path d="M72 19.5v19M80 19.5v19" stroke="var(--brand)" strokeWidth="5.4" />
      </g>

      {/* the dropped "um" dots */}
      <g fill="var(--orange)">
        <circle cx="92" cy="66" r="3.8" opacity="0.9" />
        <circle cx="103" cy="80" r="3.2" opacity="0.6" />
        <circle cx="95" cy="95" r="2.6" opacity="0.35" />
      </g>

      <g transform="translate(-4 46) scale(0.66)">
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
        <ellipse cx="38.5" cy="64" rx="6" ry="3.6" fill="var(--rose)" opacity="0.8" />
        <ellipse cx="81.5" cy="64" rx="6" ry="3.6" fill="var(--rose)" opacity="0.8" />
        {/* happy eyes, mouth open mid-sentence */}
        <path
          d="M42 53c1.4-5.2 8.6-5.2 10 0M68 53c1.4-5.2 8.6-5.2 10 0"
          fill="none"
          stroke={INK}
          strokeWidth="4.8"
          strokeLinecap="round"
        />
        <path d="M51.5 62h17c0 6-3.8 10-8.5 10s-8.5-4-8.5-10Z" fill={INK} />
      </g>
    </svg>
  );
}
