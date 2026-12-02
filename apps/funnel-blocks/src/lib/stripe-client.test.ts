import { describe, expect, it, vi } from "vitest";
import { PRICE_SETS } from "@/config/funnel";
import { elementsOptions, publishableKey } from "./stripe-client";

const TOKENS = {
  primary: "#1f4fd8",
  background: "#ffffff",
  text: "#18181b",
  muted: "#52525b",
  danger: "#b91c1c",
  line: "#e4e4e7",
};

describe("publishableKey", () => {
  it("accepts test and live publishable keys", () => {
    expect(publishableKey("pk_test_abc123")).toBe("pk_test_abc123");
    expect(publishableKey("pk_live_abc123")).toBe("pk_live_abc123");
  });

  it("refuses a secret or restricted key (they must never reach the browser) and anything malformed", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    for (const k of [undefined, "", "sk_live_abc", "rk_test_abc", "pk_abc", "whsec_abc"])
      expect(publishableKey(k)).toBeUndefined();
  });
});

describe("elementsOptions", () => {
  const plan = PRICE_SETS.control[1];

  it("sets up the Payment Element without a server: subscription mode for today's amount", () => {
    expect(elementsOptions(plan, TOKENS)).toMatchObject({
      mode: "subscription",
      amount: plan.introAmount,
      currency: "usd",
    });
  });

  it("themes Stripe's fields with the funnel's colour tokens and font", () => {
    const o = elementsOptions(plan, TOKENS);
    expect(o.appearance?.variables).toMatchObject({
      colorPrimary: TOKENS.primary,
      colorBackground: TOKENS.background,
      colorText: TOKENS.text,
      colorDanger: TOKENS.danger,
      fontFamily: expect.stringContaining("Inter"),
    });
    expect(o.fonts?.[0]).toMatchObject({ cssSrc: expect.stringContaining("family=Inter") });
  });
});
