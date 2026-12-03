import { useId } from "react";
import type { IllustrationProps } from "./types";

/** Rounded hexagon, point up. The same shape is drawn twice: the ledge, then the face above it. */
const HEXAGON = "M36 8.5 58.5 21.5v26L36 60.5 13.5 47.5v-26Z";

/**
 * Face of a unit's big exercise: a lavender hexagon with a trophy. The silhouette differs from the
 * round lesson nodes on purpose, so the end of a unit is recognisable before reading anything.
 */
export function PathNodeBig({ size = 72, className = "", label }: IllustrationProps) {
  // Gradient ids must be unique per instance (eight big nodes share the path).
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const face = `path-node-big-face-${uid}`;

  return (
    <svg
      viewBox="0 0 72 72"
      width={size}
      height={size}
      className={`shrink-0 ${className}`}
      role={label ? "img" : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
    >
      <defs>
        <linearGradient id={face} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" style={{ stopColor: "var(--orange)" }} />
          <stop offset="1" style={{ stopColor: "var(--brand)" }} />
        </linearGradient>
      </defs>

      {/* ledge: the brand colour darkened with ink (there is no darker lavender token) */}
      <g transform="translate(0 3.5)" strokeWidth="8" strokeLinejoin="round">
        <path d={HEXAGON} fill="var(--brand)" stroke="var(--brand)" />
        <path d={HEXAGON} fill="var(--ink)" stroke="var(--ink)" opacity="0.35" />
      </g>
      {/* face; the stroke rounds the corners */}
      <path
        d={HEXAGON}
        fill={`url(#${face})`}
        stroke={`url(#${face})`}
        strokeWidth="8"
        strokeLinejoin="round"
      />
      {/* light along the top left edge */}
      <path
        d="M16.5 21.8 34.5 11.4"
        fill="none"
        stroke="var(--card)"
        strokeWidth="2.4"
        strokeLinecap="round"
        opacity="0.45"
      />

      {/* trophy */}
      <g fill="var(--butter)">
        <path
          d="M27.5 24.5h-4.2v2.6a5.6 5.6 0 0 0 5.4 5.6M44.5 24.5h4.2v2.6a5.6 5.6 0 0 1-5.4 5.6"
          fill="none"
          stroke="var(--butter)"
          strokeWidth="2.6"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path d="M26.5 21h19v9.5a9.5 9.5 0 0 1-19 0Z" />
        <rect x="34" y="39" width="4" height="5.5" />
        <rect x="28" y="43.5" width="16" height="4.8" rx="2.4" />
      </g>
      <path
        d="M36 24.6l1.1 2.8 3 .2-2.3 1.9.8 2.9-2.6-1.6-2.6 1.6.8-2.9-2.3-1.9 3-.2Z"
        fill="var(--brand)"
      />
    </svg>
  );
}
