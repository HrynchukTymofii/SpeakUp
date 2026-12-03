import { useId } from "react";
import type { IllustrationProps } from "./types";

/**
 * Face of the node to do next: the black "press me" button of the Glow theme on a lavender ledge,
 * with a play mark. The only dark node on the path, so the eye lands on it first.
 */
export function PathNodeCurrent({ size = 64, className = "", label }: IllustrationProps) {
  // Gradient ids must be unique per instance (several nodes share a page).
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const shine = `path-node-current-shine-${uid}`;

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
        <linearGradient id={shine} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" style={{ stopColor: "var(--card)", stopOpacity: 0.28 }} />
          <stop offset="1" style={{ stopColor: "var(--card)", stopOpacity: 0 }} />
        </linearGradient>
      </defs>

      {/* rim, thicker at the bottom: the button's ledge */}
      <circle cx="36" cy="36" r="34" fill="var(--brand)" />
      <circle cx="36" cy="34" r="31.5" fill="var(--ink)" />
      {/* gentle top highlight, like `btn-ink` */}
      <circle cx="36" cy="34" r="31.5" fill={`url(#${shine})`} />
      <circle
        cx="36"
        cy="34"
        r="26.5"
        fill="none"
        stroke="var(--orange)"
        strokeWidth="1.5"
        opacity="0.55"
      />

      {/* play mark; the stroke rounds its corners */}
      <path
        d="M31 25.5 46 34 31 42.5Z"
        fill="var(--card)"
        stroke="var(--card)"
        strokeWidth="4.5"
        strokeLinejoin="round"
      />
    </svg>
  );
}
