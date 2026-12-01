/**
 * v1 screen motion, matched to the web funnel (apps/web globals.css "Funnel transitions"): the next screen slides in
 * 24px from the right (left when going back) and fades in over 0.32s. On top of that, going forward the current
 * screen first fades and drifts out for LEAVE_MS, so screens hand over instead of cutting.
 */
import v from "./screens/v1.module.css";

export const LEAVE_MS = 160;

export function screenClass(
  dir: "fwd" | "back",
  histLength: number,
  leaving: boolean,
): string | undefined {
  if (leaving) return v.leaving;
  if (dir === "back") return v.enterBack;
  return histLength ? v.enterFwd : undefined;
}
