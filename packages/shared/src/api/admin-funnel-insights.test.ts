import { describe, expect, it } from "vitest";
import { FunnelInsightsQuerySchema } from "./admin-funnel-insights.js";

describe("FunnelInsightsQuerySchema", () => {
  it("takes 7, 30 or 90 days as a query string, 30 when left out", () => {
    expect(FunnelInsightsQuerySchema.parse({})).toEqual({ days: 30 });
    expect(FunnelInsightsQuerySchema.parse({ days: "7" })).toEqual({ days: 7 });
    expect(FunnelInsightsQuerySchema.parse({ days: "90" })).toEqual({ days: 90 });
    expect(FunnelInsightsQuerySchema.safeParse({ days: "14" }).success).toBe(false);
    expect(FunnelInsightsQuerySchema.safeParse({ days: "30", extra: "1" }).success).toBe(false);
  });
});
