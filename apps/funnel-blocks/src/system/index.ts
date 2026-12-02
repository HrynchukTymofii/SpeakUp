import type { SystemScreenProps, SystemScreens } from "@speakup/funnel-renderer/custom";
import type { FunnelTemplateId } from "@speakup/shared";
import type { ComponentType } from "react";
import { LOADER_COPY } from "./copy";
import { Loader } from "./Loader";
import { Paywall } from "./Paywall";

/**
 * The screens this app draws itself (renderer contract: SystemScreens, by template id). A block definition places
 * a node with one of these templates; the player hands it the session and the screen does the rest with the app's
 * services (Stripe, Meta Pixel, the visitor store). Their copy is code (copy.ts), not the node's content.
 * Wrap the player in PlansProvider (plans.tsx) to give the paywall the plans loaded from Stripe.
 */
export const SYSTEM_TEMPLATES = [
  "loader_with_questions",
  "loader_ring",
  "paywall",
] as const satisfies readonly FunnelTemplateId[];

export const systemScreens = {
  loader_with_questions: Loader,
  loader_ring: Loader,
  paywall: Paywall,
} satisfies Record<(typeof SYSTEM_TEMPLATES)[number], ComponentType<SystemScreenProps>> &
  SystemScreens;

/** The questions the loader asks, under these keys: a definition that routes on them declares them the same way. */
export const LOADER_QUESTIONS = LOADER_COPY.questions;

export { PlansProvider, usePlans } from "./plans";
export { trackInitiateCheckout, trackLead } from "./pixel";
export { KEYS as SYSTEM_ANSWER_KEYS } from "./logic";
export { GrowthChart } from "./GrowthChart";
