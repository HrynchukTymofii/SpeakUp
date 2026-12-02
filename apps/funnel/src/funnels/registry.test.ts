import { describe, expect, it } from "vitest";
import { FUNNELS, funnelAt } from "./registry";

describe("funnelAt", () => {
  it("maps the quiz and its paywall/success pages to the first funnel", () => {
    for (const p of ["/", "/plan", "/success", "/legal/terms"]) expect(funnelAt(p).id).toBe("quiz");
  });

  it("has unique ids and paths", () => {
    expect(new Set(FUNNELS.map((f) => f.id)).size).toBe(FUNNELS.length);
    expect(new Set(FUNNELS.map((f) => f.href)).size).toBe(FUNNELS.length);
  });
});

describe("v1", () => {
  it("owns /v1", () => {
    expect(funnelAt("/v1").id).toBe("v1");
    expect(funnelAt("/v1/anything").id).toBe("v1");
    expect(funnelAt("/v10").id).toBe("quiz");
  });
});

describe("v2", () => {
  it("owns /v2 with its own saved run", () => {
    expect(funnelAt("/v2").id).toBe("v2");
    expect(funnelAt("/v2/anything").id).toBe("v2");
    expect(funnelAt("/v20").id).toBe("quiz");
    expect(new Set(FUNNELS.map((f) => f.storageKey)).size).toBe(FUNNELS.length);
  });
});
