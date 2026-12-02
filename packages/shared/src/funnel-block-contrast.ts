import { blockVariantContent, isBlockScreen } from "./funnel-block-screen.js";
import { isContainerBlock, type BlockScreenContent, type FunnelBlock } from "./funnel-blocks.js";
import type { FunnelDefinitionV2 } from "./funnel-graph.js";
import {
  contrastRatio,
  DEFAULT_FUNNEL_THEME,
  THEME_MIN_CONTRAST,
  type FunnelTheme,
  type ThemeColorToken,
} from "./funnel-theme.js";

/**
 * Can every piece of text on a block screen be read? The theme (FunnelThemeSchema) checks its own
 * fixed pairs (text on background, primaryText on primary…). What it can't check is a block's
 * choice: a heading coloured `accent` on a `dark` screen, a card whose background the default
 * text tone doesn't suit. This checks those, for the base content and every variation, with the
 * funnel's theme (else DEFAULT_FUNNEL_THEME), at WCAG AA (4.5:1). A draft may break it; publishing
 * can't (apps/api admin-funnels, docs/funnel-blocks.md "Contrast").
 *
 * Options, inputs, charts and primary/secondary buttons draw on fixed surfaces (surface, primary)
 * with fixed text tokens, which the theme already checks, so only text that takes its colour from
 * the block or from what it sits on is checked here.
 */

export interface BlockContrastIssue {
  /** Where to fix it, into the definition: ["nodes", id, "content", "blocks", 0, "color"]. */
  path: (string | number)[];
  message: string;
}

interface Tone {
  on: ThemeColorToken;
  muted: ThemeColorToken;
  accent: ThemeColorToken;
}

/**
 * The text tones that go with a background. The renderer draws with these (funnel-renderer
 * blocks/context.ts toneVars), so what is checked here is what is drawn: blocks without a colour
 * of their own take them.
 */
export function blockTone(background: ThemeColorToken): Tone {
  switch (background) {
    case "dark":
    case "text":
      return { on: "darkText", muted: "darkMutedText", accent: "darkAccent" };
    case "primary":
    case "accent":
    case "success":
    case "danger":
      return { on: "primaryText", muted: "primaryText", accent: "primaryText" };
    default:
      return { on: "text", muted: "mutedText", accent: "accent" };
  }
}

/** `*accent*` words (not `**bold**`), as the renderer's markup finds them. */
const hasAccent = (text: string) => /\*(?!\s)[^*]+?(?<!\s)\*/.test(text.replaceAll("**", ""));

/** One colour read on one background, found on a block. */
interface Reading {
  blockId: string;
  /** Path from the screen content to the block. */
  at: (string | number)[];
  /** The block field that sets (or would set) this colour. */
  field: string;
  /** What is read: "Heading", "Accent words in text"… */
  what: string;
  color: ThemeColorToken;
  background: ThemeColorToken;
}

function readingsOf(block: FunnelBlock, background: ThemeColorToken): Omit<Reading, "at">[] {
  const tone = blockTone(background);
  const read = (field: string, what: string, color: ThemeColorToken) => ({
    blockId: block.id,
    field,
    what,
    color,
    background,
  });
  switch (block.type) {
    case "heading":
      return [
        read("color", "Heading", block.color ?? tone.on),
        ...(hasAccent(block.text)
          ? [read("text", "Accent words in the heading", tone.accent)]
          : []),
      ];
    case "text": {
      const muted = block.style === "small" || block.style === "label";
      return [
        read("color", "Text", block.color ?? (muted ? tone.muted : tone.on)),
        ...(hasAccent(block.text) ? [read("text", "Accent words in the text", tone.accent)] : []),
      ];
    }
    case "button":
      return block.variant === "ghost" ? [read("variant", "Ghost button", tone.accent)] : [];
    default:
      return [];
  }
}

/** Every colour read on the screen, each against the nearest card (stack) background. */
function screenReadings(content: BlockScreenContent): Reading[] {
  const found: Reading[] = [];
  const walk = (
    blocks: readonly FunnelBlock[],
    background: ThemeColorToken,
    path: (string | number)[],
  ) => {
    blocks.forEach((block, i) => {
      const at = [...path, i];
      for (const reading of readingsOf(block, background)) found.push({ ...reading, at });
      if (isContainerBlock(block)) {
        const inner = block.type === "stack" ? (block.background ?? background) : background;
        walk(block.blocks, inner, [...at, "blocks"]);
      }
    });
  };
  walk(content.blocks, content.background ?? "background", ["blocks"]);
  return found;
}

const readingKey = (r: Reading) => `${r.blockId}|${r.field}|${r.color}|${r.background}`;

/**
 * Text on block screens that doesn't reach 4.5:1 against what it sits on, with paths into the
 * definition. A variation is checked as it shows (merged over the base); a problem the base
 * already has is reported once, at the base.
 */
export function blockContrastIssues(
  def: Pick<FunnelDefinitionV2, "nodes" | "theme">,
): BlockContrastIssue[] {
  const theme: FunnelTheme = def.theme ?? DEFAULT_FUNNEL_THEME;
  const fails = (r: Reading) =>
    contrastRatio(theme.colors[r.color], theme.colors[r.background]) < THEME_MIN_CONTRAST;
  const message = (r: Reading) => {
    const ratio = contrastRatio(theme.colors[r.color], theme.colors[r.background]);
    return `${r.what} "${r.color}" on "${r.background}" has contrast ${ratio.toFixed(2)}:1; needs at least ${THEME_MIN_CONTRAST}:1`;
  };

  const issues: BlockContrastIssue[] = [];
  for (const [id, node] of Object.entries(def.nodes)) {
    if (!isBlockScreen(node)) continue;
    const base = screenReadings(node.content).filter(fails);
    const known = new Set(base.map(readingKey));
    for (const r of base) {
      issues.push({ path: ["nodes", id, "content", ...r.at, r.field], message: message(r) });
    }
    node.variants?.forEach((variant, i) => {
      const at = ["nodes", id, "variants", i, "content"];
      const changes = variant.content;
      for (const r of screenReadings(blockVariantContent(node, variant.id)).filter(fails)) {
        if (known.has(readingKey(r))) continue;
        // Point at what the variation changed: the block's own field, else the screen's background.
        const override = changes.blocks?.[r.blockId];
        const where =
          override && r.field in override
            ? ["blocks", r.blockId, r.field]
            : changes.screen?.background !== undefined
              ? ["screen", "background"]
              : override
                ? ["blocks", r.blockId]
                : [];
        issues.push({ path: [...at, ...where], message: message(r) });
      }
    });
  }
  return issues;
}
