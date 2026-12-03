import { useId } from "react";
import type { IllustrationProps } from "./types";

const INK = "var(--on-pastel)";

/**
 * Streak milestone: a happy flame character. It has the mascot's face (closed happy eyes, open
 * grin, blushing cheeks) so it reads as a friend of the blob, not as a warning sign.
 */
export function StreakMilestone({ size = 120, className = "", label }: IllustrationProps) {
  // Gradient ids must be unique per instance.
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const outer = `streak-milestone-outer-${uid}`;
  const inner = `streak-milestone-inner-${uid}`;
  const glow = `streak-milestone-glow-${uid}`;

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
        <linearGradient id={outer} x1="0.3" y1="0" x2="0.6" y2="1">
          <stop offset="0" style={{ stopColor: "var(--chart-bad)" }} />
          <stop offset="1" style={{ stopColor: "var(--chart-warn)" }} />
        </linearGradient>
        <radialGradient id={inner} cx="42%" cy="30%" r="80%">
          <stop offset="0" style={{ stopColor: "var(--card)" }} />
          <stop offset="0.55" style={{ stopColor: "var(--butter)" }} />
          <stop offset="1" style={{ stopColor: "var(--butter)" }} />
        </radialGradient>
        <radialGradient id={glow}>
          <stop offset="0" style={{ stopColor: "var(--butter)", stopOpacity: 1 }} />
          <stop offset="1" style={{ stopColor: "var(--butter)", stopOpacity: 0 }} />
        </radialGradient>
      </defs>

      <circle cx="60" cy="64" r="56" fill={`url(#${glow})`} />
      <ellipse cx="60" cy="111" rx="24" ry="3.6" fill="var(--ink)" opacity="0.08" />

      {/* flame: outer body with a small lick on the left, then the pale heart that holds the face */}
      <path
        d="M60 109C39 109 25 94 25 75c0-15 9-25 16-36 1.5 7 5 11.5 11 14C50.5 36 57 22 70 11c1 15 10 25 18 38 5 8 7.5 16 7.5 26C95.5 94 81 109 60 109Z"
        fill={`url(#${outer})`}
      />
      <path
        d="M60 103C46 103 37 92.5 37 80c0-13 12-19 20-35 5 12 26 18 26 36 0 12-9 22-23 22Z"
        fill={`url(#${inner})`}
      />

      {/* face */}
      <ellipse cx="44.5" cy="86" rx="4.4" ry="2.7" fill="var(--chart-bad)" opacity="0.3" />
      <ellipse cx="75.5" cy="86" rx="4.4" ry="2.7" fill="var(--chart-bad)" opacity="0.3" />
      <path
        d="M46 79c1.5-4 7-4 8.5 0M65.5 79c1.5-4 7-4 8.5 0"
        fill="none"
        stroke={INK}
        strokeWidth="3.2"
        strokeLinecap="round"
      />
      <path d="M52.5 84.5h15c0 5-3.4 8.5-7.5 8.5s-7.5-3.5-7.5-8.5Z" fill={INK} />
      <path
        d="M56 91c1-1.6 2.5-2.3 4-2.3s3 .7 4 2.3c-1.2.9-2.5 1.3-4 1.3s-2.8-.4-4-1.3Z"
        fill="var(--rose)"
      />

      {/* sparkles */}
      <path
        d="M101 16l2.2 5.8 5.8 2.2-5.8 2.2-2.2 5.8-2.2-5.8-5.8-2.2 5.8-2.2Z"
        fill="var(--chart-warn)"
      />
      <path d="M17 34l1.5 4 4 1.5-4 1.5-1.5 4-1.5-4-4-1.5 4-1.5Z" fill="var(--brand)" />
      <circle cx="106" cy="50" r="2.4" fill="var(--orange)" />
      <circle cx="20" cy="62" r="2" fill="var(--chart-warn)" />
    </svg>
  );
}
