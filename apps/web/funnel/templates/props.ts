import type { FunnelSessionAnswers, FunnelTemplateContent } from "@speakup/shared";
import type { FunnelContext, FunnelNode, StepType } from "../types";

/** Every template renderer gets its node, the content to show, the context, and a way on. */
export interface StepProps<T extends StepType> {
  step: FunnelNode<T>;
  /** `step.content` with the visitor's matching variant merged in (`screenContent`). */
  content: FunnelTemplateContent<T>;
  ctx: FunnelContext;
  /** Save `patch` (answers by question key, if any) and go to the next node that applies. */
  onNext: (patch?: FunnelSessionAnswers) => void;
}
