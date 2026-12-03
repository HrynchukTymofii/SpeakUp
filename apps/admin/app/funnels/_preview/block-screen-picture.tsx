"use client";

import { BlockScreen, fillText, themeVars } from "@speakup/funnel-renderer";
import { ConsentContext, customBlocks, type ConsentAdapter } from "@speakup/funnel-renderer/custom";
import {
  blockVariantContent,
  DEFAULT_FUNNEL_THEME,
  type BlockScreenNode,
  type FunnelTheme,
} from "@speakup/shared";
import type { CSSProperties } from "react";
import { funnelAssetUrl } from "@/lib/asset-url";

/** A picture asks for no consent: nothing in it is tracked. */
const NO_CONSENT: ConsentAdapter = { required: false, consent: null, decide: () => {} };

const nothing = () => {};
/** Placeholders show their fallbacks, as for a visitor who hasn't answered yet. */
const fill = (text: string) => fillText(text, { answers: {}, appAnswers: {}, labels: {} });

/**
 * A block screen drawn by the funnel renderer itself (the same BlockScreen the player and the
 * live funnel use), with no answers yet: the variation `variantId` merged over its blocks (the
 * base for none, or one that changes nothing), in `theme` (the funnel's; the default theme when it
 * has none). It's a picture: its parent makes it `inert`, and every handler does nothing.
 */
export function BlockScreenPicture({
  nodeId,
  node,
  variantId,
  theme,
}: {
  nodeId: string;
  node: Pick<BlockScreenNode, "content" | "variants">;
  variantId?: string | undefined;
  theme?: FunnelTheme | undefined;
}) {
  // The player root's look (player.module.css): the theme's font and colours for everything in it.
  const style: CSSProperties = {
    ...themeVars(theme ?? DEFAULT_FUNNEL_THEME),
    fontFamily: "var(--fb-font)",
    fontWeight: "var(--fb-weight-body)",
    color: "var(--fb-color-text)",
    background: "var(--fb-color-background)",
  };
  return (
    <div data-testid="block-theme" className="flex min-h-full w-full flex-1 flex-col" style={style}>
      <ConsentContext.Provider value={NO_CONSENT}>
        <BlockScreen
          nodeId={nodeId}
          content={blockVariantContent(node, variantId)}
          answers={{}}
          setAnswer={nothing}
          onSubmit={nothing}
          fill={fill}
          sessionId="preview"
          onEvent={nothing}
          custom={customBlocks}
          assetUrl={funnelAssetUrl}
        />
      </ConsentContext.Provider>
    </div>
  );
}
