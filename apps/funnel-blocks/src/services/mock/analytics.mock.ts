/**
 * MOCK TO BE REPLACED — Product analytics (funnel drop-off).
 *
 * Real integration: PostHog, Amplitude, Mixpanel or your own endpoint. `screen` is called once per screen shown with
 * { step, stage, ms_on_previous, variants, ctx, in_app }, so a funnel report by screen id gives the drop-off per
 * question, per ad context and per experiment variant. Use navigator.sendBeacon for anything sent while leaving.
 */
import { devlog } from "../devlog";
import type { AnalyticsService } from "../types";

export const mockAnalytics: AnalyticsService = {
  screen(id, props) {
    devlog("analytics", `screen ${id}`, props);
  },
  event(name, props) {
    devlog("analytics", name, props ?? {});
  },
};
