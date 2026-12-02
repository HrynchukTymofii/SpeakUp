import type { FunnelPlayerEvent } from "@speakup/funnel-renderer";
import { UNMUTED_KEYS } from "@speakup/funnel-renderer/custom";
import { fixEmailTypo } from "@/lib/email";
import { getState, update } from "@/lib/store";
import { services } from "@/services";
import { ANALYTICS_FUNNEL, trackLead } from "@/system/pixel";

/**
 * Where the Unmuted v1 player's events go: product analytics under v1's event names (so the two
 * funnels compare on the same report), tagged "v1-blocks"; the lead to the visitor store and Meta.
 * Consent gates all of it inside services.tracking.
 */
const event = (name: string, props: Record<string, unknown>) =>
  services.tracking.event(name, { ...props, funnel: ANALYTICS_FUNNEL });

export function onPlayerEvent(e: FunnelPlayerEvent): void {
  if (e.type === "screen_viewed") {
    event("v1_screen_viewed", { screen_id: e.nodeId, variant: e.variantId ?? null });
  } else if (e.type === "answer") {
    // Once a visit, as v1 (which sends it only while no gender is saved): Back to the hero and
    // another pick is the same start.
    if (e.nodeId === "hero" && e.key === UNMUTED_KEYS.gender && !getState().funnelStarted) {
      update((s) => ({ ...s, funnelStarted: true }));
      event("v1_funnel_started", { gender: e.value });
    }
    event("v1_answer", { screen_id: e.nodeId, key: e.key, value: e.value });
  }
}

/** The email screen was submitted: v1's typo fix, saved for checkout, one Lead per session. */
export function onLead(typed: string, sessionId: string): void {
  const email = fixEmailTypo(typed.trim().toLowerCase());
  update((s) => ({ ...s, email }));
  event("v1_email_submitted", { domain: email.split("@")[1] });
  trackLead(sessionId, email);
}
