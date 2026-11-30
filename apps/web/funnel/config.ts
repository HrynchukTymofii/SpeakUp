import { DEFAULT_FUNNEL_DEFINITION, stepToNode, toV2 } from "@speakup/shared";
import type { FunnelGraph, FunnelStep, StepType } from "./types";

/**
 * The SpeakUp web funnel (SPEC §15.2). The steps are data shared with the database seed:
 * DEFAULT_FUNNEL_DEFINITION in packages/shared/src/funnel-default.ts (a v1 list). To add/reorder/
 * remove a step, edit it there. funnel.test.ts runs the full schema on it.
 */
export const FUNNEL_DEFINITION = DEFAULT_FUNNEL_DEFINITION;

/** The same funnel as the graph the engine walks (a chain). */
export const FUNNEL_GRAPH: FunnelGraph = toV2(FUNNEL_DEFINITION);

/** Its nodes in list order, with their ids. */
export const FUNNEL_STEPS: FunnelStep[] = FUNNEL_DEFINITION.steps.map((step) => ({
  ...stepToNode(step),
  id: step.id,
}));

/** Steps up to and including this one show the progress bar (SPEC: "pre-paywall part"). */
export const PROGRESS_STEP_TYPES = new Set<StepType>([
  "single_choice",
  "multi_choice",
  "single_choice_bottom",
  "multi_choice_bottom",
  "slider",
  "statement",
  "reflection",
  "video",
  "mic_permission",
  "recording",
  "auth_gate",
  "results",
  "loader_with_questions",
  "loader_ring",
  "plan_summary",
  "email_gate",
  "profile",
  "plan_ready",
]);

/** No back button here (SPEC §15.2): loaders, and states that can't be "undone". */
export const NO_BACK_STEP_TYPES = new Set<StepType>([
  "loader_with_questions",
  "loader_ring",
  "auth_gate",
  "results",
]);
