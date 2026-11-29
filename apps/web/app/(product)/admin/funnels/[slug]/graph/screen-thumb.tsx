"use client";

import type { FunnelDefinitionV2, FunnelScreenNodeDef } from "@speakup/shared";
import { memo, useMemo } from "react";
import { FunnelPreviewScope } from "@/funnel/funnel-context";
import { FunnelStillContext } from "@/funnel/preview";
import { FunnelScreen } from "@/funnel/templates";
import type { FunnelContext } from "@/funnel/types";
import { DeviceFrame, FRAME_SIZE } from "../device-frame";
import { THUMB_HEIGHT, THUMB_WIDTH } from "./thumb-size";

export { THUMB_HEIGHT, THUMB_WIDTH };

/** No answers yet: personalized copy shows its fallback, as in the preview. */
const NO_ANSWERS: FunnelContext = { answers: {}, questionAnswers: {}, topIssues: [] };
const noop = () => {};

/**
 * One screen as a small phone on the board: its real template (FunnelScreen) in the framed phone,
 * with sample data, scaled down so admins recognise screens by sight. It's a picture: `inert`, so
 * nothing in it can be focused or tapped, and held still (FunnelStillContext: no timers, no
 * animation loops), so a board of thirty screens stays cheap. Memoised on the node itself: an
 * edit redraws only the screen it changed.
 *
 * The funnel it sees is this one screen (`graph`): enough for every template, and it keeps the
 * memo from breaking on edits elsewhere.
 */
export const ScreenThumb = memo(function ScreenThumb({
  slug,
  id,
  node,
  variantId,
  width = THUMB_WIDTH,
}: {
  slug: string;
  id: string;
  node: FunnelScreenNodeDef;
  /** The variation to draw (its copy merged in); none: the base content. */
  variantId?: string | undefined;
  /** How wide the phone is drawn: the board's size, or smaller in the screen library. */
  width?: number;
}) {
  // The framed phone is scaled down to this width as a whole.
  const scale = width / FRAME_SIZE.phone.width;
  const graph = useMemo(
    (): FunnelDefinitionV2 => ({ version: 2, start: id, nodes: { [id]: node }, edges: [] }),
    [id, node],
  );
  const step = useMemo(() => ({ ...node, id }), [id, node]);
  return (
    <div
      inert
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
          {/* The same column as the real funnel's layout (app/(product)/start/layout.tsx). */}
          <div className="mx-auto flex w-full max-w-md flex-1 flex-col px-4 pt-5">
            <FunnelPreviewScope slug={slug} graph={graph}>
              <FunnelStillContext value>
                <div className="flex flex-1 flex-col">
                  <FunnelScreen step={step} variantId={variantId} ctx={NO_ANSWERS} onNext={noop} />
                </div>
              </FunnelStillContext>
            </FunnelPreviewScope>
          </div>
        </DeviceFrame>
      </div>
    </div>
  );
});
