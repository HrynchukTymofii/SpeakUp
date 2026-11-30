"use client";

import { variantContent, type FunnelSessionAnswers } from "@speakup/shared";
import type { ComponentType } from "react";
import type { FunnelContext, FunnelStep, StepType } from "../types";
import { AuthStep } from "./auth-step";
import { LoaderStep, RingLoaderStep } from "./loader-step";
import { PaywallStep, PlanStep } from "./plan-paywall-steps";
import type { StepProps } from "./props";
import {
  MicPermissionStep,
  MultiChoiceStep,
  SingleChoiceStep,
  SliderStep,
  StatementStep,
  VideoStep,
} from "./question-steps";
import { EmailGateStep } from "./email-gate-step";
import { PlanReadyStep, ProfileStep } from "./profile-plan-steps";
import { QuizScreenStep } from "./quiz-screen-step";
import { RecordingStep } from "./recording-step";
import { ReflectionStep } from "./reflection-step";
import { ResultsStep } from "./results-step";

/**
 * Template → renderer (SPEC §15.3). The mapped type makes TypeScript check that every template
 * in packages/shared (funnel-templates.ts) has a renderer, and that each renderer takes its own
 * template's content. The renderers own the look: content only fills their slots.
 */
export const TEMPLATE_RENDERERS: { [T in StepType]: ComponentType<StepProps<T>> } = {
  single_choice: SingleChoiceStep,
  multi_choice: MultiChoiceStep,
  single_choice_bottom: SingleChoiceStep,
  multi_choice_bottom: MultiChoiceStep,
  slider: SliderStep,
  statement: StatementStep,
  reflection: ReflectionStep,
  email_gate: EmailGateStep,
  profile: ProfileStep,
  plan_ready: PlanReadyStep,
  video: VideoStep,
  mic_permission: MicPermissionStep,
  recording: RecordingStep,
  auth_gate: AuthStep,
  results: ResultsStep,
  loader_with_questions: LoaderStep,
  loader_ring: RingLoaderStep,
  plan_summary: PlanStep,
  paywall: PaywallStep,
  quiz_screen: QuizScreenStep,
};

/**
 * One funnel screen, as the runtime, the editor's preview and the test run all draw it: its
 * template's renderer with the content this visitor sees, `variantId`'s copy merged in (the
 * variation `pickVariant` chose: engine.ts `shownVariant`); without it, the base content.
 */
export function FunnelScreen({
  step,
  variantId,
  ctx,
  onNext,
}: {
  step: FunnelStep;
  variantId?: string | undefined;
  ctx: FunnelContext;
  onNext: (patch?: FunnelSessionAnswers) => void;
}) {
  const content = variantContent(step, variantId);
  // The map is typed per template; TypeScript can't correlate `step.template` with its renderer
  // through the union, so we widen once here (the map's own type guarantees the pairing).
  const Renderer = TEMPLATE_RENDERERS[step.template] as ComponentType<StepProps<StepType>>;
  return <Renderer step={step} content={content} ctx={ctx} onNext={onNext} />;
}
