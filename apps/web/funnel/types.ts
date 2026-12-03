import type {
  FunnelAnswers,
  FunnelDefinitionV2,
  FunnelTemplateNodeDef,
  FunnelNodeOf,
  FunnelSessionAnswers,
  FunnelTemplateId,
} from "@speakup/shared";

/**
 * Funnel engine types (SPEC §15.3). A funnel is data: a definition v2 graph (`packages/shared`,
 * funnel-graph.ts) whose nodes are screens, each a template filled with content
 * (funnel-templates.ts); each template maps to one renderer (`templates/index.tsx`). Nothing here
 * is a function, so a definition can be stored as JSON; dynamic parts are names resolved by
 * `personalize.ts`.
 */

export type AnswerKey = keyof FunnelAnswers;
export type { MultiAnswerKey, SingleAnswerKey, YesNoKey } from "@speakup/shared";

/**
 * The funnel a visitor walks: definition v2 (a v1 list is converted with `toV2`). The type is the
 * shared one, which may hold block screens; this app plays template screens only, so `loadFunnel`
 * refuses a definition with block screens (TemplateFunnelGraph) and the engine never shows one.
 */
export type FunnelGraph = FunnelDefinitionV2;

/** A graph without block screens: what this app can play (`isTemplateGraph`). */
export type TemplateFunnelGraph = Omit<FunnelDefinitionV2, "nodes"> & {
  nodes: Record<string, FunnelTemplateNodeDef>;
};

/** What a step can look at to decide whether it applies or how it's worded. */
export interface FunnelContext {
  /**
   * The app's view of the answers (`toAppAnswers`: only answers saved to app fields, as app
   * values). Personalized copy, `{{answer:…}}` text, `showIf` rules and variants read this.
   */
  answers: FunnelAnswers;
  /** The visitor's answers by the funnel's own question keys (what a question shows as picked). */
  questionAnswers: FunnelSessionAnswers;
  /** Top issue categories from the baseline result (set by the results step). */
  topIssues: string[];
  /** Option labels by question key, then option value: what `{{q:<key>}}` shows. */
  labels?: Record<string, Record<string, string>>;
}

/** One node of the graph with its id (the record key, also the URL segment). */
export type FunnelNode<T extends FunnelTemplateId = FunnelTemplateId> = FunnelNodeOf<T> & {
  id: string;
};

/** Steps are graph nodes; the name stays, since each one is a step the visitor goes through. */
export type FunnelStep = FunnelNode;

export type StepType = FunnelTemplateId;
