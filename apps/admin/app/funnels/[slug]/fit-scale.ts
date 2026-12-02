type Size = { width: number; height: number };

/** A positive, finite length, or 0: a box not laid out yet (or measured badly) fits nothing. */
const length = (n: number) => (Number.isFinite(n) && n > 0 ? n : 0);

/**
 * How much to shrink `frame` so it fits inside `box`: never more than 1 (a preview is never drawn
 * bigger than the real device). Without a box height (a gallery thumbnail, which may be as tall as
 * it needs), only the width counts. Always a number in [0, 1], never NaN.
 */
export function fitScale(box: { width: number; height?: number }, frame: Size): number {
  const frameWidth = length(frame.width);
  const frameHeight = length(frame.height);
  if (frameWidth === 0 || frameHeight === 0) return 1;
  const byWidth = length(box.width) / frameWidth;
  const byHeight = box.height === undefined ? 1 : length(box.height) / frameHeight;
  return Math.min(1, byWidth, byHeight);
}
