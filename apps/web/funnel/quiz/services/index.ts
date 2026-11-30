/**
 * Service registry — THE single place to swap mocks for real implementations. Screens import only `services`.
 * Search for "MOCK TO BE REPLACED" to find each mock and its integration notes. See INTEGRATION.md.
 */
import { mockAnalytics } from "./mock/analytics.mock";
import { mockCapi } from "./mock/capi.mock";
import { mockLeads } from "./mock/leads.mock";
import { mockMonitoring } from "./mock/monitoring.mock";
import { createTracking } from "./tracking";
import type { PixelAdapter } from "./types";

/** UI only for now (#106): no Meta Pixel; the funnel's other services are its own mocks. */
const noPixel: PixelAdapter = { load() {}, revoke() {}, setUser() {}, track() {} };

export const services = {
  leads: mockLeads, //           MOCK TO BE REPLACED — lead + answers API
  monitoring: mockMonitoring, // MOCK TO BE REPLACED — errors + web vitals (e.g. Sentry)
  tracking: createTracking({
    pixel: noPixel, //           Meta Pixel comes later (SPEC §12)
    capi: mockCapi, //           MOCK TO BE REPLACED — Conversions API relay
    analytics: mockAnalytics, // MOCK TO BE REPLACED — product analytics
  }),
};

export type * from "./types";
