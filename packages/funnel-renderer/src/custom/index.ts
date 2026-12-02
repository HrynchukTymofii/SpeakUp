import type {
  CUSTOM_BLOCKS,
  CustomBlockName,
  FunnelAnswerValue,
  FunnelSessionAnswers,
} from "@speakup/shared";
import type { ComponentType } from "react";
import type { z } from "zod";
import type { FunnelPlayerEvent } from "../core/session";
import type { ScreenNode } from "../core/walk";
import { CommitSlides } from "./unmuted/CommitSlides";
import { ConsentBanner } from "./unmuted/ConsentBanner";
import { FriendSays } from "./unmuted/FriendSays";
import { MinutesDials } from "./unmuted/MinutesDials";
import { OwnVoiceFigure } from "./unmuted/OwnVoiceFigure";
import { PlanSummary } from "./unmuted/PlanSummary";
import { PredictSummary } from "./unmuted/PredictSummary";
import { QuietCostCounter } from "./unmuted/QuietCostCounter";
import { ScienceQuote } from "./unmuted/ScienceQuote";

export { ConsentContext, type ConsentAdapter } from "./unmuted/ConsentBanner";
export {
  archetype,
  readAnswers,
  UNMUTED_KEYS,
  type UnmutedAnswers,
  type UnmutedKeys,
} from "./unmuted/logic";
export { ARCHETYPES, type Archetype } from "./unmuted/content";

/**
 * The contract between the player and code it doesn't own: custom blocks (CUSTOM_BLOCKS, written
 * in code for what blocks can't express) and system screens (template screens an app draws
 * itself, such as the loader or the paywall, with its own services). The player passes each the
 * visitor's session through the same props, so neither reads app state or env directly.
 */

/** What every custom block and system screen gets from the player. */
export interface PlayerSession {
  /** The visitor's answers, by question key. */
  answers: FunnelSessionAnswers;
  /** Stores (or, with undefined, clears) one answer. */
  setAnswer: (key: string, value: FunnelAnswerValue | undefined) => void;
  /** Leaves the screen: through `exit` when given (an exit of the screen), else as answered. */
  next: (exit?: string) => void;
  sessionId: string;
  onEvent: (event: FunnelPlayerEvent) => void;
}

/** A custom block's props: its own (already checked by its CUSTOM_BLOCKS schema) and the session. */
export type CustomBlockProps<K extends CustomBlockName> = PlayerSession & {
  blockId: string;
  props: z.infer<(typeof CUSTOM_BLOCKS)[K]>;
};

/** One component per custom block. */
export type CustomBlockComponents = {
  [K in CustomBlockName]: ComponentType<CustomBlockProps<K>>;
};

/** A system screen's props: the node it draws (its template and content) and the session. */
export type SystemScreenProps = PlayerSession & {
  nodeId: string;
  node: ScreenNode;
};

/** System screens by template id (e.g. "loader_ring", "paywall"), given by the app. */
export type SystemScreens = Partial<Record<string, ComponentType<SystemScreenProps>>>;

/**
 * The renderer's own custom blocks: Unmuted's, ported from the v1 funnel. They read answers by
 * the keys their props name, else by UNMUTED_KEYS (the keys the Unmuted block definition uses).
 * The consent banner draws only inside a ConsentContext the app provides.
 */
export const customBlocks: CustomBlockComponents = {
  science_quote: ScienceQuote,
  own_voice_figure: OwnVoiceFigure,
  quiet_cost_counter: QuietCostCounter,
  friend_says: FriendSays,
  minutes_dials: MinutesDials,
  predict_summary: PredictSummary,
  plan_summary: PlanSummary,
  commit_slides: CommitSlides,
  consent_banner: ConsentBanner,
};
