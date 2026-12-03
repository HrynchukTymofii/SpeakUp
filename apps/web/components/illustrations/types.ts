/**
 * The props every picture in this folder takes, so any of them can be swapped for new art without
 * touching the screens that use it. See docs/illustrations.md.
 */
export type IllustrationProps = {
  /** Width in px. The height follows the picture's viewBox, so a 160x120 scene stays 4:3. */
  size?: number;
  className?: string;
  /** Accessible name; without it the picture is decorative (hidden from screen readers). */
  label?: string;
};
