import type { FunnelSessionAnswers } from "@speakup/shared";
import type { FunnelContext, FunnelStep, StepType } from "../types";

/** Every step component gets its node, the context, and a way to move on. */
export interface StepProps<T extends StepType> {
  step: Extract<FunnelStep, { type: T }>;
  ctx: FunnelContext;
  /** Save `patch` (answers by question key, if any) and go to the next node that applies. */
  onNext: (patch?: FunnelSessionAnswers) => void;
}
