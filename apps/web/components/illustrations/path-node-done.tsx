import type { IllustrationProps } from "./types";

/**
 * Face of a finished node: sage (the "good" pastel) on a green ledge, with a check.
 */
export function PathNodeDone({ size = 64, className = "", label }: IllustrationProps) {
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
      {/* rim, thicker at the bottom: the button's ledge */}
      <circle cx="36" cy="36" r="34" fill="var(--chart-good)" />
      <circle cx="36" cy="34" r="31.5" fill="var(--sage)" />
      {/* soft light from the top left, as on the mascot */}
      <ellipse
        cx="26"
        cy="15"
        rx="11"
        ry="4.5"
        fill="var(--card)"
        opacity="0.75"
        transform="rotate(-24 26 15)"
      />

      <path
        d="M23.5 35.5 32 44 48.5 26"
        fill="none"
        stroke="var(--chart-good)"
        strokeWidth="6.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
