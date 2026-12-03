import type { IllustrationProps } from "./types";

/**
 * Face of a path node the learner can't open yet: a quiet grey button with a padlock.
 * Everything is a neutral token, so it recedes next to the current and done nodes.
 */
export function PathNodeLocked({ size = 64, className = "", label }: IllustrationProps) {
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
      <circle cx="36" cy="36" r="34" fill="var(--line-2)" />
      <circle cx="36" cy="34" r="31.5" fill="var(--card-2)" />
      {/* soft light from the top left, as on the mascot */}
      <ellipse
        cx="26"
        cy="15"
        rx="11"
        ry="4.5"
        fill="var(--card)"
        opacity="0.7"
        transform="rotate(-24 26 15)"
      />

      {/* padlock */}
      <path
        d="M29.5 33v-5a6.5 6.5 0 0 1 13 0v5"
        fill="none"
        stroke="var(--dim)"
        strokeWidth="3.6"
        strokeLinecap="round"
      />
      <rect x="24.5" y="31.5" width="23" height="17.5" rx="5.5" fill="var(--dim)" />
      <circle cx="36" cy="38.8" r="2.4" fill="var(--card-2)" />
      <rect x="34.9" y="39.5" width="2.2" height="5" rx="1.1" fill="var(--card-2)" />
    </svg>
  );
}
