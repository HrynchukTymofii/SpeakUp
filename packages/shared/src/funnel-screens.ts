import type { z } from "zod";
import { DEFAULT_FUNNEL_DEFINITION } from "./funnel-default.js";
import {
  FunnelDraftDefinitionSchema,
  type FunnelStepDef,
  type FunnelStepType,
} from "./funnel-definition.js";

/**
 * The screens the funnel editor can add to a funnel (funnel builder part 4). Screens are code: a
 * developer adds a new one here (and, for a new template, its renderer in apps/web/funnel/templates).
 * Admins only choose which of them a funnel shows and in what order. Today the library is every
 * screen of the bundled default funnel.
 */
export const FUNNEL_SCREEN_LIBRARY: readonly FunnelStepDef[] = DEFAULT_FUNNEL_DEFINITION.steps;

/** A screen of this type needs a screen of one of `needs` somewhere before it. */
export const NEEDS_BEFORE: Partial<
  Record<FunnelStepType, { needs: FunnelStepType; why: string }[]>
> = {
  auth_gate: [{ needs: "recording", why: "sign-up saves the recording made before it" }],
  results: [{ needs: "recording", why: "results show the recording made before it" }],
  paywall: [{ needs: "auth_gate", why: "checkout is tied to the account made at sign-up" }],
};

export const TYPE_NAMES: Record<FunnelStepType, string> = {
  single_choice: "question",
  multi_choice: "question",
  slider: "slider",
  reflection: "reflection",
  video_lesson: "mini-lesson",
  mic_permission: "microphone screen",
  recording: "recording screen",
  auth_gate: "sign-up screen",
  results: "results screen",
  loader_with_questions: "plan loader",
  plan_summary: "plan summary",
  paywall: "paywall",
};

/**
 * Orders that pass FunnelDefinitionSchema but break for visitors: a screen that relies on one
 * that hasn't happened yet, or screens after the paywall (nobody gets past it). Indexes are
 * positions in `steps`.
 */
export function funnelFlowIssues(
  steps: readonly FunnelStepDef[],
): { index: number; message: string }[] {
  const issues: { index: number; message: string }[] = [];
  const seen = new Set<FunnelStepType>();
  steps.forEach((step, index) => {
    for (const { needs, why } of NEEDS_BEFORE[step.type] ?? []) {
      if (!seen.has(needs)) {
        issues.push({ index, message: `Needs the ${TYPE_NAMES[needs]} before it: ${why}.` });
      }
    }
    if (step.type === "paywall" && index !== steps.length - 1) {
      issues.push({ index, message: "Must be the last screen: nobody gets past the paywall." });
    }
    seen.add(step.type);
  });
  return issues;
}

/** A screen a funnel should have, and whether it can be published without it. */
export type MissingScreen = {
  type: Extract<FunnelStepType, "auth_gate" | "paywall">;
  required: boolean;
  message: string;
};

/**
 * Sign-up is required: without it nobody gets an account, so the funnel can't keep a visitor's
 * recording or sell them a plan. A paywall is only suggested: without one the funnel ends in the
 * app on the free plan, the same exit as "Continue with the free plan".
 */
const EXPECTED_SCREENS: readonly MissingScreen[] = [
  {
    type: "auth_gate",
    required: true,
    message:
      "No sign-up screen. Visitors need one to create an account, so you can't publish without it.",
  },
  {
    type: "paywall",
    required: false,
    message: "No paywall. Visitors will go straight to the app on the free plan.",
  },
];

/** The expected screens this funnel doesn't have, in the order above. */
export function missingScreens(steps: readonly FunnelStepDef[]): MissingScreen[] {
  const types = new Set(steps.map((step) => step.type));
  return EXPECTED_SCREENS.filter(({ type }) => !types.has(type)).map((screen) => ({ ...screen }));
}

/**
 * What the admin editor may save: a valid definition whose screens also run in a working order.
 * It may be empty, and may lack screens publishing needs, so work in progress can always be kept.
 * Serving stays on FunnelDefinitionSchema, so a stricter rule here never takes a funnel that's
 * already live off the air.
 */
export const EditableFunnelDefinitionSchema = FunnelDraftDefinitionSchema.superRefine(
  ({ steps }, ctx) => {
    for (const { index, message } of funnelFlowIssues(steps)) {
      ctx.addIssue({ code: "custom", path: ["steps", index], message });
    }
  },
);
export type EditableFunnelDefinition = z.infer<typeof EditableFunnelDefinitionSchema>;

/**
 * What may be published: an editable definition with at least one screen and every required
 * screen (missingScreens). A missing paywall is only a warning the editor shows.
 */
export const PublishableFunnelDefinitionSchema = EditableFunnelDefinitionSchema.superRefine(
  ({ steps }, ctx) => {
    if (steps.length === 0) {
      ctx.addIssue({ code: "custom", path: ["steps"], message: "Add at least one screen." });
      return;
    }
    for (const { required, message } of missingScreens(steps)) {
      if (required) ctx.addIssue({ code: "custom", path: ["steps"], message });
    }
  },
);
export type PublishableFunnelDefinition = z.infer<typeof PublishableFunnelDefinitionSchema>;
