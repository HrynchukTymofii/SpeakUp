import { services, type PricePlan } from "@/services";

/**
 * Meta Pixel + Conversions API events of the system screens (docs/unmuted-v1-funnel.md §6.3), ported from
 * apps/funnel/src/funnels/v1/pixel.ts. They take the player's session id (SystemScreenProps.sessionId) for their
 * eventId, so a resubmitted email or a reload dedupes against the same session. Kept out of the screens so the
 * payloads can be tested without a DOM.
 */

/**
 * Meta's Lead `content_name`: kept "v1" on purpose. The block version is the same funnel to the ad
 * campaigns (one Lead conversion to optimise on, as apps/funnel's /v1); the two are told apart in
 * product analytics, by ANALYTICS_FUNNEL.
 */
const META_FUNNEL = "v1";

/** The `funnel` tag of every product-analytics event of this app's Unmuted v1 (player and system screens). */
export const ANALYTICS_FUNNEL = "v1-blocks";

/** Email gate submitted. One Lead per session: a resubmitted email dedupes on the same eventId. */
export function trackLead(sessionId: string, email: string) {
  services.tracking.identify(email);
  services.tracking.track(
    "Lead",
    { content_name: META_FUNNEL },
    { eventId: `lead.${sessionId}`, email },
  );
}

/**
 * Checkout sheet opened. Each opening is its own intent, so the eventId carries the time: a counter would restart on
 * reload and Meta would dedupe a later opening against an earlier one.
 */
export function trackInitiateCheckout(
  plan: Pick<PricePlan, "id" | "introAmount" | "currency">,
  st: { sessionId: string; email: string | null },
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

/** A product-analytics event of a system screen, tagged with the funnel like v1's (so the two compare). */
export function trackSystem(name: string, props: Record<string, unknown> = {}) {
  services.tracking.event(name, { ...props, funnel: ANALYTICS_FUNNEL });
}
