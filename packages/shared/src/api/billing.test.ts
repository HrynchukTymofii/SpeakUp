import { describe, expect, it } from "vitest";
import { CreatePlanBodySchema, UpdatePlanBodySchema } from "./admin-plans.js";
import {
  BillingPlansQuerySchema,
  CheckoutBodySchema,
  CheckoutResponseSchema,
  FunnelCheckoutBodySchema,
} from "./billing.js";

describe("CheckoutBodySchema", () => {
  it("takes a plan id, or the legacy monthly plan older web builds send", () => {
    expect(CheckoutBodySchema.safeParse({ planId: "cm1abc" }).success).toBe(true);
    expect(CheckoutBodySchema.safeParse({ plan: "pro_monthly" }).success).toBe(true);
    expect(CheckoutBodySchema.safeParse({ plan: "pro_yearly" }).success).toBe(false);
    expect(CheckoutBodySchema.safeParse({ planId: "x", priceId: "pri_cheap" }).success).toBe(false);
  });
});

describe("BillingPlansQuerySchema", () => {
  it("reads a paywall's plan ids from a comma list of 1 to 4", () => {
    expect(BillingPlansQuerySchema.parse({ ids: "a,b" }).ids).toEqual(["a", "b"]);
    expect(BillingPlansQuerySchema.parse({}).ids).toBeUndefined();
    expect(BillingPlansQuerySchema.safeParse({ ids: "a,b,c,d,e" }).success).toBe(false);
    expect(BillingPlansQuerySchema.safeParse({ ids: "a,,b" }).success).toBe(false);
  });
});

describe("plan catalog bodies", () => {
  const plan = {
    name: "Weekly",
    label: null,
    priceId: "pri_01hv8x5pzc3abc",
    discountId: null,
    showOnPricing: true,
    pricingOrder: 0,
  };

  it("take Paddle ids only", () => {
    expect(CreatePlanBodySchema.safeParse(plan).success).toBe(true);
    expect(CreatePlanBodySchema.safeParse({ ...plan, priceId: "dsc_01hv8x5pzc3abc" }).success).toBe(
      false,
    );
    expect(
      CreatePlanBodySchema.safeParse({ ...plan, discountId: "dsc_01hv8x5pzc3abc" }).success,
    ).toBe(true);
  });

  it("never change a plan's price: a new price is a new plan", () => {
    expect(UpdatePlanBodySchema.safeParse({ priceId: "pri_01hv8x5pzc3xyz" }).success).toBe(false);
    expect(UpdatePlanBodySchema.safeParse({}).success).toBe(false);
    expect(UpdatePlanBodySchema.safeParse({ label: "Best value" }).success).toBe(true);
  });
});

describe("Stripe contracts", () => {
  it("a checkout answer is a Stripe page or Paddle's overlay data", () => {
    expect(
      CheckoutResponseSchema.parse({ provider: "stripe", url: "https://checkout.stripe.com/c/x" }),
    ).toEqual({ provider: "stripe", url: "https://checkout.stripe.com/c/x" });
    expect(
      CheckoutResponseSchema.safeParse({
        priceId: "pri_1",
        customData: { userId: "u" },
        customerEmail: null,
      }).success,
    ).toBe(true);
  });

  it("funnel checkout comes back only to a funnel page", () => {
    const body = (returnPath: string) =>
      FunnelCheckoutBodySchema.safeParse({ planId: "four-weeks", returnPath }).success;
    expect(body("/f/main/paywall")).toBe(true);
    expect(body("/start/paywall")).toBe(true);
    expect(body("https://evil.example/f/main/paywall")).toBe(false);
    expect(body("//evil.example/x")).toBe(false);
    expect(body("/app")).toBe(false);
  });

  it("plans take Stripe price and coupon ids", () => {
    const plan = { name: "4 weeks", label: null, showOnPricing: false, pricingOrder: 0 };
    expect(
      CreatePlanBodySchema.safeParse({
        ...plan,
        priceId: "price_1Qabc123XYZ",
        discountId: "INTRO33",
      }).success,
    ).toBe(true);
    expect(
      CreatePlanBodySchema.safeParse({ ...plan, priceId: "abc", discountId: null }).success,
    ).toBe(false);
  });
});
