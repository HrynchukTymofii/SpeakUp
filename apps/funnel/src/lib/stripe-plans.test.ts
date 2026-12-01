import { afterEach, describe, expect, it, vi } from "vitest";
import { PRICE_SETS } from "@/config/funnel";
import { PRODUCT_IDS, loadStripePlans, stripeKey, toPlans } from "./stripe-plans";

const BASE = PRICE_SETS.control;

// Stripe products with their default price expanded (GET /v1/products/:id?expand[]=default_price).
const product = (
  id: string,
  name: string,
  amount: number,
  interval: "week" | "month",
  count: number,
  c?: { coupon: string; on: "price" | "product" },
) => ({
  id,
  active: true,
  name,
  metadata: c?.on === "product" ? { intro_coupon: c.coupon } : {},
  default_price: {
    id: `price_${id}`,
    active: true,
    currency: "usd",
    unit_amount: amount,
    lookup_key: null,
    nickname: null,
    recurring: { interval, interval_count: count },
    metadata: c?.on === "price" ? { intro_coupon: c.coupon } : {},
  },
});
const coupon = (
  id: string,
  c: {
    percent_off?: number;
    amount_off?: number;
    valid?: boolean;
    duration?: "once" | "repeating" | "forever";
    products?: string[];
  },
) => ({
  id,
  valid: c.valid ?? true,
  duration: c.duration ?? "once",
  percent_off: c.percent_off ?? null,
  amount_off: c.amount_off ?? null,
  currency: c.amount_off ? "usd" : null,
  // Stripe's "Apply to specific products" (only present when the list is fetched with expand[]=data.applies_to).
  ...(c.products ? { applies_to: { products: c.products } } : {}),
});
// The owner's products (Dec 2026): 1 month, 3 months, 24 weeks. Amounts here are examples.
const OWNER_PRODUCTS = [
  product(PRODUCT_IDS.w1, "1 month", 3999, "month", 1, { coupon: "FIRST_MONTH", on: "price" }),
  product(PRODUCT_IDS.w4, "3 months", 7999, "month", 3, { coupon: "FIRST_3M", on: "product" }),
  product(PRODUCT_IDS.w12, "24 weeks", 14999, "week", 24),
];
const OWNER_COUPONS = [
  coupon("FIRST_MONTH", { amount_off: 2000 }),
  coupon("FIRST_3M", { amount_off: 4000 }),
];

describe("toPlans", () => {
  it("maps the three paywall cards to the owner's Stripe products (no lookup keys in their Stripe)", () => {
    expect(PRODUCT_IDS).toEqual({
      w1: "prod_VizTEVyx8fuYzA",
      w4: "prod_VizY9e6j5tRpX5",
      w12: "prod_VizZkTQlMldl9k",
    });
  });

  it("prices each card from its product's default price, minus a coupon on the price or the product", () => {
    const [m1, m3, w24] = toPlans(OWNER_PRODUCTS, OWNER_COUPONS, BASE);
    expect(m1).toMatchObject({
      id: "w1",
      stripePriceId: `price_${PRODUCT_IDS.w1}`,
      name: "1 month",
      strikeAmount: 3999,
      introAmount: 1999,
      introLabel: "for 1 month",
      renewAmount: 3999,
      renewLabel: "every month",
      currency: "usd",
    });
    expect(m3).toMatchObject({
      name: "3 months",
      strikeAmount: 7999,
      introAmount: 3999,
      introLabel: "for 3 months",
      renewLabel: "every 3 months",
    });
    expect(w24).toMatchObject({
      name: "24 weeks",
      strikeAmount: null,
      introAmount: 14999,
      introLabel: "for 24 weeks",
      renewLabel: "every 24 weeks",
      bestValue: true,
    });
    // $149.99 over 168 days
    expect(w24.perDay).toBe(89);
  });

  it("prefers the price's nickname over the product name", () => {
    const p = product(PRODUCT_IDS.w1, "1 month", 3999, "month", 1);
    p.default_price.nickname = "Monthly" as unknown as null;
    expect(toPlans([p], [], BASE)[0].name).toBe("Monthly");
  });

  it("uses a one-time coupon restricted to the card's product (Stripe's 'Apply to specific products')", () => {
    const plans = toPlans(
      [
        product(PRODUCT_IDS.w1, "1 month", 3999, "month", 1),
        product(PRODUCT_IDS.w4, "3 months", 7999, "month", 3),
        product(PRODUCT_IDS.w12, "6 months", 14999, "month", 6),
      ],
      [
        coupon("M1", { amount_off: 2000, products: [PRODUCT_IDS.w1] }),
        coupon("M3", { amount_off: 4000, products: [PRODUCT_IDS.w4] }),
        coupon("M6", { amount_off: 6000, products: [PRODUCT_IDS.w12] }),
      ],
      BASE,
    );
    expect(plans.map((p) => [p.strikeAmount, p.introAmount])).toEqual([
      [3999, 1999],
      [7999, 3999],
      [14999, 8999],
    ]);
  });

  it("ignores product coupons that aren't one-time or no longer valid, or that apply to everything", () => {
    const [m1] = toPlans(
      [product(PRODUCT_IDS.w1, "1 month", 3999, "month", 1)],
      [
        coupon("FOREVER", { amount_off: 1000, duration: "forever", products: [PRODUCT_IDS.w1] }),
        coupon("EXPIRED", { amount_off: 1000, valid: false, products: [PRODUCT_IDS.w1] }),
        coupon("SITEWIDE", { amount_off: 1000 }),
      ],
      BASE,
    );
    expect(m1).toMatchObject({ introAmount: 3999, strikeAmount: null });
  });

  it("lets an intro_coupon in the metadata win over a product coupon", () => {
    const [m1] = toPlans(
      [product(PRODUCT_IDS.w1, "1 month", 3999, "month", 1, { coupon: "META", on: "product" })],
      [
        coupon("AUTO", { amount_off: 1000, products: [PRODUCT_IDS.w1] }),
        coupon("META", { amount_off: 2000 }),
      ],
      BASE,
    );
    expect(m1.introAmount).toBe(1999);
  });

  it("handles a percent-off coupon", () => {
    const [m1] = toPlans(
      [product(PRODUCT_IDS.w1, "1 month", 3999, "month", 1, { coupon: "HALF", on: "price" })],
      [coupon("HALF", { percent_off: 50 })],
      BASE,
    );
    // 50% of $39.99 = $19.995 off, rounded to $20.00 like Stripe does
    expect(m1.introAmount).toBe(1999);
  });

  it("shows the full price with no strike when the coupon is missing or no longer valid", () => {
    const plans = toPlans(
      [
        product(PRODUCT_IDS.w4, "3 months", 7999, "month", 3, { coupon: "GONE", on: "price" }),
        product(PRODUCT_IDS.w12, "24 weeks", 14999, "week", 24, { coupon: "OLD", on: "product" }),
      ],
      [coupon("OLD", { amount_off: 6000, valid: false })],
      BASE,
    );
    for (const p of plans.slice(1))
      expect(p).toMatchObject({ introAmount: p.renewAmount, strikeAmount: null });
  });

  it("keeps a card's configured plan when its product is missing, archived or has no usable price", () => {
    expect(toPlans([], [], BASE)).toEqual(BASE);
    const archived = { ...product(PRODUCT_IDS.w1, "1 month", 3999, "month", 1), active: false };
    const oneOff = product(PRODUCT_IDS.w4, "3 months", 7999, "month", 3) as Record<string, unknown>;
    oneOff.default_price = { ...(oneOff.default_price as object), recurring: null };
    const euro = product(PRODUCT_IDS.w12, "24 weeks", 14999, "week", 24);
    euro.default_price.currency = "eur";
    expect(toPlans([archived, oneOff, euro], [], BASE)).toEqual(BASE);
  });
});

describe("loadStripePlans", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("returns the configured plans without calling Stripe when no key is set", async () => {
    const f = vi.fn();
    vi.stubGlobal("fetch", f);
    expect(await loadStripePlans(undefined, BASE)).toEqual(BASE);
    expect(f).not.toHaveBeenCalled();
  });

  it("reads each product with its default price, then the coupons, with the secret key server-side", async () => {
    const f = vi.fn(async (url: string) => {
      const body =
        OWNER_PRODUCTS.find((p) => url.includes(`/v1/products/${p.id}?expand[]=default_price`)) ??
        (url.includes("/v1/coupons?") ? { data: OWNER_COUPONS } : undefined);
      return new Response(JSON.stringify(body), { status: body ? 200 : 404 });
    });
    vi.stubGlobal("fetch", f);
    const plans = await loadStripePlans("rk_test_123", BASE);
    expect(plans.map((p) => p.introAmount)).toEqual([1999, 3999, 14999]);
    const [, init] = f.mock.calls[0] as unknown as [string, RequestInit];
    expect((init.headers as Record<string, string>).Authorization).toBe("Bearer rk_test_123");
    // Three products, then one list of coupons with the products each applies to.
    expect(f).toHaveBeenCalledTimes(4);
    expect(String(f.mock.calls[3][0])).toContain("/v1/coupons?limit=100&expand[]=data.applies_to");
  });

  it("falls back only the card whose product fails; the others still come from Stripe", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        if (url.includes(PRODUCT_IDS.w4)) return new Response("{}", { status: 404 });
        const body =
          OWNER_PRODUCTS.find((p) => url.includes(`/v1/products/${p.id}`)) ??
          (url.includes("/v1/coupons?") ? { data: OWNER_COUPONS } : undefined);
        return new Response(JSON.stringify(body));
      }),
    );
    const plans = await loadStripePlans("rk_test_123", BASE);
    expect(plans[0].name).toBe("1 month");
    expect(plans[1]).toEqual(BASE[1]);
    expect(plans[2].name).toBe("24 weeks");
  });

  it("falls back to the configured plans when Stripe errors or returns something unexpected", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("{}", { status: 401 })),
    );
    expect(await loadStripePlans("rk_test_123", BASE)).toEqual(BASE);
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response('{"id":1}')),
    );
    expect(await loadStripePlans("rk_test_123", BASE)).toEqual(BASE);
  });
});

describe("stripeKey", () => {
  it("accepts secret and restricted keys, test or live", () => {
    for (const k of ["sk_test_abc", "sk_live_abc", "rk_test_abc", "rk_live_abc"])
      expect(stripeKey(k)).toBe(k);
  });

  it("treats a missing, publishable or malformed key as unset", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    for (const k of [undefined, "", "pk_live_abc", "sk_abc", "whsec_abc"])
      expect(stripeKey(k)).toBeUndefined();
  });
});
