/**
 * Service registry — THE single place to swap mocks for real implementations. Screens import only `services`.
 * Search for "MOCK TO BE REPLACED" to find each mock and its integration notes. See INTEGRATION.md.
 */
import { metaPixel } from "./meta/pixel";
import { mockAccount } from "./mock/account.mock";
import { mockAnalytics } from "./mock/analytics.mock";
import { mockBilling } from "./mock/billing.mock";
import { mockCapi } from "./mock/capi.mock";
import { mockLeads } from "./mock/leads.mock";
import { mockMonitoring } from "./mock/monitoring.mock";
import { createTracking } from "./tracking";

export const services = {
  billing: mockBilling, //       MOCK TO BE REPLACED — Stripe
  leads: mockLeads, //           MOCK TO BE REPLACED — lead + answers API
  account: mockAccount, //       MOCK TO BE REPLACED — password + app handoff
  monitoring: mockMonitoring, // MOCK TO BE REPLACED — errors + web vitals (e.g. Sentry)
  tracking: createTracking({
    pixel: metaPixel, //         REAL when NEXT_PUBLIC_META_PIXEL_ID is set, recorder otherwise
    capi: mockCapi, //           MOCK TO BE REPLACED — Conversions API relay
    analytics: mockAnalytics, // MOCK TO BE REPLACED — product analytics
  }),
};

export type * from "./types";
