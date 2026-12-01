import { afterEach, describe, expect, it, vi } from "vitest";
import { PRICE_SETS } from "@/config/funnel";
import { LOOKUP_KEYS, loadStripePlans, stripeKey, toPlans } from "./stripe-plans";

const BASE = PRICE_SETS.control;

// The owner's real Stripe setup (Dec 2026): monthly prices, a fixed-amount coupon off the first invoice.
const price = (key: string, amount: number, count: number, coupon?: string) => ({
  id: `price_${key}`,
  active: true,
  currency: "usd",
  unit_amount: amount,
  lookup_key: key,
  nickname: null,
  recurring: { interval: "month", interval_count: count },
  metadata: coupon ? { intro_coupon: coupon } : {},
});
const coupon = (id: string, c: { percent_off?: number; amount_off?: number; valid?: boolean }) => ({
  id,
  valid: c.valid ?? true,
  percent_off: c.percent_off ?? null,
  amount_off: c.amount_off ?? null,
  currency: c.amount_off ? "usd" : null,
});
const OWNER_PRICES = [
  price("unmuted_1m", 3999, 1, "FIRST_MONTH"),
  price("unmuted_3m", 7999, 3, "FIRST_12W"),
  price("unmuted_6m", 14999, 6, "FIRST_24W"),
];
const OWNER_COUPONS = [
  coupon("FIRST_MONTH", { amount_off: 2000 }),
  coupon("FIRST_12W", { amount_off: 4000 }),
  coupon("FIRST_24W", { amount_off: 6000 }),
];

describe("toPlans", () => {
  it("maps the three paywall slots to the 1-, 3- and 6-month lookup keys", () => {
    expect(LOOKUP_KEYS).toEqual({ w1: "unmuted_1m", w4: "unmuted_3m", w12: "unmuted_6m" });
  });

  it("prices each plan from its Stripe Price minus its first-invoice coupon", () => {
    const [m1, m3, m6] = toPlans(OWNER_PRICES, OWNER_COUPONS, BASE);
    expect(m1).toMatchObject({
      id: "w1",
      stripePriceId: "price_unmuted_1m",
      name: "1-month plan",
      strikeAmount: 3999,
      introAmount: 1999,
      introLabel: "for 1 month",
      renewAmount: 3999,
      renewLabel: "every month",
      currency: "usd",
    });
    expect(m3).toMatchObject({
      name: "3-month plan",
      strikeAmount: 7999,
      introAmount: 3999,
      introLabel: "for 3 months",
      renewLabel: "every 3 months",
    });
    expect(m6).toMatchObject({
      name: "6-month plan",
      strikeAmount: 14999,
      introAmount: 8999,
      renewAmount: 14999,
      renewLabel: "every 6 months",
      bestValue: true,
    });
    // $89.99 over ~182.6 days
    expect(m6.perDay).toBe(49);
  });

  it("handles a percent-off coupon", () => {
    const [m1] = toPlans(
      [price("unmuted_1m", 3999, 1, "HALF")],
      [coupon("HALF", { percent_off: 50 })],
      BASE,
    );
    // 50% of $39.99 = $19.995 off, rounded to $20.00 like Stripe does
    expect(m1.introAmount).toBe(1999);
  });

  it("shows the full price with no strike when the coupon is missing or no longer valid", () => {
    const plans = toPlans(
      [price("unmuted_3m", 7999, 3, "GONE"), price("unmuted_6m", 14999, 6, "OLD")],
      [coupon("OLD", { amount_off: 6000, valid: false })],
      BASE,
    );
    for (const p of plans.slice(1))
      expect(p).toMatchObject({ introAmount: p.renewAmount, strikeAmount: null });
  });

  it("keeps the configured plan when Stripe has no price for it", () => {
    expect(toPlans([], [], BASE)).toEqual(BASE);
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

  it("reads prices by lookup key, then their coupons, with the secret key server-side", async () => {
    const f = vi.fn(async (url: string) => {
      const body = url.includes("/v1/prices")
        ? { data: OWNER_PRICES }
        : OWNER_COUPONS.find((c) => url.endsWith(`/v1/coupons/${c.id}`));
      return new Response(JSON.stringify(body), { status: 200 });
    });
    vi.stubGlobal("fetch", f);
    const plans = await loadStripePlans("rk_test_123", BASE);
    expect(plans.map((p) => p.introAmount)).toEqual([1999, 3999, 8999]);
    const [pricesUrl, init] = f.mock.calls[0] as unknown as [string, RequestInit];
    for (const key of Object.values(LOOKUP_KEYS))
      expect(pricesUrl).toContain(`lookup_keys[]=${key}`);
    expect((init.headers as Record<string, string>).Authorization).toBe("Bearer rk_test_123");
    expect(f).toHaveBeenCalledTimes(4);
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
      vi.fn(async () => new Response('{"data":[{"id":1}]}')),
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
