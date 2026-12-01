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
