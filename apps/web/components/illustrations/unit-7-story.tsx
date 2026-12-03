import { useId } from "react";

const INK = "var(--on-pastel)";

/**
 * Unit 7 · Storytelling: the blob reads over the top of an open book, and a spark jumps off the
 * page: the moment a story comes alive.
 */
export function Unit7Story({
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
  const body = `unit7-body-${uid}`;
  const shine = `unit7-shine-${uid}`;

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

      {/* the reader, half hidden behind the book */}
      <g transform="translate(15 2) scale(0.72)">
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
        {/* eyes looking down at the page */}
        <circle cx="47" cy="54" r="5" fill={INK} />
        <circle cx="73" cy="54" r="5" fill={INK} />
        <circle cx="48.2" cy="52" r="1.6" fill="var(--card)" />
        <circle cx="74.2" cy="52" r="1.6" fill="var(--card)" />
      </g>

      {/* the book: a cover with two pages inside */}
      <path
        d="M60 63C46 53.5 25 53.5 11 59.5a4 4 0 0 0-2.5 3.7V104a3 3 0 0 0 4.1 2.8C27 101.5 46 102 60 111C74 102 93 101.5 107.4 106.8A3 3 0 0 0 111.5 104V63.2a4 4 0 0 0-2.5-3.7C95 53.5 74 53.5 60 63Z"
        fill="var(--brand)"
      />
      <path
        d="M57 67.5C45 60.5 28 60 14.5 64.5V98.5C28 94.5 45 95.5 57 102.5Z"
        fill="var(--card)"
      />
      <path
        d="M63 67.5C75 60.5 92 60 105.5 64.5V98.5C92 94.5 75 95.5 63 102.5Z"
        fill="var(--card)"
      />
      <g fill="none" stroke="var(--orange)" strokeWidth="3.4" strokeLinecap="round">
        <path d="M21.5 72.5c9-2.2 19-1.4 28 2.3M21.5 82c9-2.2 19-1.4 28 2.3" />
        <path d="M98.5 72.5c-9-2.2-19-1.4-28 2.3M98.5 82c-9-2.2-19-1.4-28 2.3" />
      </g>

      {/* the spark, with two smaller ones */}
      <path
        d="M101 9l3.6 9.4 9.4 3.6-9.4 3.6-3.6 9.4-3.6-9.4-9.4-3.6 9.4-3.6Z"
        fill="var(--brand)"
      />
      <path
        d="M17 24l2.2 5.8 5.8 2.2-5.8 2.2-2.2 5.8-2.2-5.8-5.8-2.2 5.8-2.2Z"
        fill="var(--orange)"
      />
      <circle cx="108" cy="44" r="3" fill="var(--orange)" />
    </svg>
  );
}
