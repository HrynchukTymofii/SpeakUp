import { FRAME_SIZE } from "../device-frame";

/*
 * How big a screen is drawn on the board: the framed phone scaled to this width. Shared by the
 * thumbnails (screen-thumb.tsx) and the layout (model.ts), which keeps phones from overlapping.
 */

/** How wide a screen is drawn on the board. */
export const THUMB_WIDTH = 176;
/** The phone's height at that width. */
export const THUMB_HEIGHT = Math.round(
  (FRAME_SIZE.phone.height * THUMB_WIDTH) / FRAME_SIZE.phone.width,
);
