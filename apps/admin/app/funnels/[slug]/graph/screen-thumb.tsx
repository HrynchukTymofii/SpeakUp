"use client";

import { isBlockScreen, type FunnelScreenNodeDef, type FunnelTheme } from "@speakup/shared";
import { memo } from "react";
import { BlockScreenPicture } from "../../_preview/block-screen-picture";
import { TemplatePlaceholder } from "../../_preview/template-placeholder";
import { DeviceFrame, FRAME_SIZE } from "../device-frame";
import { THUMB_HEIGHT, THUMB_WIDTH } from "./thumb-size";

export { THUMB_HEIGHT, THUMB_WIDTH };

/**
 * One screen as a small phone on the board, scaled down so admins recognise screens by sight. A
 * block screen is drawn by the funnel renderer in the funnel's theme, as visitors see it; a
 * template screen as its placeholder (template name, heading, options). It's a picture: `inert`
 * and hidden from screen readers, so nothing in it can be focused or tapped. Memoised on the node
 * itself: an edit redraws only the screen it changed.
 */
export const ScreenThumb = memo(function ScreenThumb({
  id,
  node,
  variantId,
  theme,
  width = THUMB_WIDTH,
}: {
  /** The funnel the screen is in (the screen library draws screens of every funnel). */
  slug: string;
  id: string;
  node: FunnelScreenNodeDef;
  /** The variation to draw (its copy merged in); none: the base content. */
  variantId?: string | undefined;
  /** The theme of the funnel the screen is in (a block screen's colours); none: the default. */
  theme?: FunnelTheme | undefined;
  /** How wide the phone is drawn: the board's size, or smaller in the screen library. */
  width?: number;
}) {
  // The framed phone is scaled down to this width as a whole.
  const scale = width / FRAME_SIZE.phone.width;
  return (
    <div
      inert
      // A picture: screen readers get the card's own name, not the copy drawn in it.
      aria-hidden="true"
      data-thumb
      data-testid="screen-thumb"
      className="funnel-thumb overflow-hidden"
      style={{ width, height: Math.round(FRAME_SIZE.phone.height * scale) }}
    >
      <div
        style={{
          ...FRAME_SIZE.phone,
          transform: `scale(${scale})`,
          transformOrigin: "top left",
        }}
      >
        <DeviceFrame framed device="phone">
          {isBlockScreen(node) ? (
            // A block screen lays out its own column from the theme.
            <BlockScreenPicture nodeId={id} node={node} variantId={variantId} theme={theme} />
          ) : (
            // The same column as the funnel's own layout.
            <div className="mx-auto flex w-full max-w-md flex-1 flex-col px-4 pt-5">
              <TemplatePlaceholder node={node} variantId={variantId} />
            </div>
          )}
        </DeviceFrame>
      </div>
    </div>
  );
});
