import { services, type PricePlan } from "@/services";
import type { V1State } from "./state";

/**
 * Meta Pixel + Conversions API events of the v1 funnel (docs/unmuted-v1-funnel.md §6.3). tracking.track falls back to
 * the quiz store's session and email, so v1 always passes its own eventId and email. Kept out of the screens so the
 * payloads can be tested without a DOM.
 */

/** Ads report v1 leads apart from the quiz's ("quiz_result"). */
const FUNNEL = "v1";

/** Email gate submitted. One Lead per v1 session: a resubmitted email dedupes on the same eventId. */
export function trackLead(st: Pick<V1State, "sessionId">, email: string) {
  services.tracking.identify(email);
  services.tracking.track(
    "Lead",
    { content_name: FUNNEL },
    { eventId: `lead.${st.sessionId}`, email },
  );
}

/**
 * Checkout sheet opened. Each opening is its own intent, so the eventId carries the time: a counter would restart on
 * reload and Meta would dedupe a later opening against an earlier one.
 */
export function trackInitiateCheckout(
  plan: Pick<PricePlan, "id" | "introAmount" | "currency">,
  st: Pick<V1State, "sessionId" | "email">,
) {
  services.tracking.track(
    "InitiateCheckout",
    {
      value: plan.introAmount / 100,
      currency: plan.currency.toUpperCase(),
      content_ids: [plan.id],
      content_type: "product",
      num_items: 1,
    },
    {
      eventId: `checkout.${st.sessionId}.${Date.now().toString(36)}`,
      email: st.email ?? undefined,
    },
  );
}
