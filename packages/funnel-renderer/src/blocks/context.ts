import {
  funnelAssetPath,
  type FunnelAnswerValue,
  type FunnelBlock,
  type FunnelSessionAnswers,
  type ThemeColorToken,
} from "@speakup/shared";
import { createContext, useContext, useSyncExternalStore, type CSSProperties } from "react";
import type { FunnelPlayerEvent } from "../core/session";
import type { CustomBlockComponents } from "../custom";

/** What every block on a screen reads: the visitor's answers and how to leave the screen. */
export interface BlockContextValue {
  nodeId: string;
  answers: FunnelSessionAnswers;
  setAnswer: (key: string, value: FunnelAnswerValue | undefined) => void;
  /** Fills a plain piece of the definition's text for this visitor (`fillText`). */
  fill: (text: string) => string;
  /** Where an uploaded asset is loaded from. */
  assetUrl: (id: string) => string;
  /** Submits the screen (a `next` button, a pick that leaves on its own, a finished progress). */
  submit: () => void;
  /** Leaves through an exit button's exit, without submitting. */
  leave: (exit: string) => void;
  /** Every answer the screen asks for is there, so a `next` button may submit. */
  canSubmit: boolean;
  /** The lead's email, typed into an email input (kept on the screen, never as an answer). */
  email: string;
  setEmail: (email: string) => void;
  /** Opens a pick's reaction drawer; `then` runs when it's closed with Continue. */
  react: (reaction: { heading?: string; body: string }, then?: () => void) => void;
  /** The id of the screen's first heading (names its questions for screen readers). */
  titleId: string | undefined;
  custom: Partial<CustomBlockComponents>;
  sessionId: string;
  onEvent: (event: FunnelPlayerEvent) => void;
}

export const BlockContext = createContext<BlockContextValue | null>(null);

export function useBlocks(): BlockContextValue {
  const value = useContext(BlockContext);
  if (!value) throw new Error("Blocks are drawn inside a BlockScreen");
  return value;
}

/** An uploaded asset from the API's path (`/v1/assets/:id`) on the page's origin. */
export const defaultAssetUrl = (id: string) => funnelAssetPath(id);

/** A palette token as the `--fb-color-*` variable themeVars sets. */
export const colorVar = (token: ThemeColorToken) => `var(--fb-color-${token})`;

/**
 * The text colours that read on `background`: `--fb-on` (text), `--fb-on-muted` and
 * `--fb-on-accent` (`*accent*` words). Blocks use these instead of fixed tokens, so the same
 * heading reads on a light screen, a dark screen and a dark card.
 */
export function toneVars(background: ThemeColorToken | undefined): Record<string, string> {
  switch (background) {
    case "dark":
    case "text":
      return {
        "--fb-on": colorVar("darkText"),
        "--fb-on-muted": colorVar("darkMutedText"),
        "--fb-on-accent": colorVar("darkAccent"),
      };
    case "primary":
    case "accent":
    case "success":
    case "danger":
      return {
        "--fb-on": colorVar("primaryText"),
        "--fb-on-muted": colorVar("primaryText"),
        "--fb-on-accent": colorVar("primaryText"),
      };
    default:
      return {
        "--fb-on": colorVar("text"),
        "--fb-on-muted": colorVar("mutedText"),
        "--fb-on-accent": colorVar("accent"),
      };
  }
}

/** A block's margin and padding (whole px, or `auto` margins that take the free space). */
export function boxStyle(block: FunnelBlock): CSSProperties {
  const style: CSSProperties = {};
  const length = (value: number | "auto") => (value === "auto" ? "auto" : `${value}px`);
  const { margin, padding } = block;
  if (margin?.top !== undefined) style.marginTop = length(margin.top);
  if (margin?.right !== undefined) style.marginRight = length(margin.right);
  if (margin?.bottom !== undefined) style.marginBottom = length(margin.bottom);
  if (margin?.left !== undefined) style.marginLeft = length(margin.left);
  if (padding?.top !== undefined) style.paddingTop = `${padding.top}px`;
  if (padding?.right !== undefined) style.paddingRight = `${padding.right}px`;
  if (padding?.bottom !== undefined) style.paddingBottom = `${padding.bottom}px`;
  if (padding?.left !== undefined) style.paddingLeft = `${padding.left}px`;
  return style;
}

/** The attributes every block's root element carries: its id and type, and its box. */
export function boxProps(block: FunnelBlock, extra: CSSProperties = {}) {
  return {
    "data-block-id": block.id,
    "data-block": block.type,
    style: { ...extra, ...boxStyle(block) },
  };
}

/** Class names, skipping the ones that don't apply. */
export const cx = (...names: (string | false | undefined | null)[]) =>
  names.filter(Boolean).join(" ") || undefined;

const REDUCED = "(prefers-reduced-motion: reduce)";

/** Whether the visitor asked for reduced motion (false where it can't be known, as on a server). */
export function prefersReducedMotion(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia(REDUCED).matches
  );
}

/** `prefersReducedMotion`, kept up to date while the page is open. */
export function useReducedMotion(): boolean {
  return useSyncExternalStore(
    (listener) => {
      if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
        return () => undefined;
      }
      const query = window.matchMedia(REDUCED);
      query.addEventListener("change", listener);
      return () => query.removeEventListener("change", listener);
    },
    prefersReducedMotion,
    () => false,
  );
}
