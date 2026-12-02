/**
 * Paywall plans from Stripe (server only: it uses the secret key). Read-only: Products, Prices and Coupons.
 *
 * Stripe setup: one Product per paywall card (PRODUCT_IDS), charged at the Product's default Price, which must be
 * recurring and in USD. Its intro discount is a one-time ("once" = off the first invoice only) Coupon restricted to
 * that Product in Stripe ("Apply to specific products"), or one whose id sits in the Price's or the Product's
 * metadata as `intro_coupon` (that one wins). The paywall then shows: crossed-out = price,
 * today = price − coupon, renews at the price. The card's name is the Price's nickname, else the Product's name.
 *
 * Anything missing or unexpected falls back to that card's configured plan, so the paywall always renders.
 */
import { z } from "zod";
import type { PlanId, PricePlan } from "@/services/types";

/**
 * Paywall card → Stripe Product (the owner's, Dec 2026). The slot ids are internal (short, middle, long); names
 * and periods come from Stripe. Product ids differ between Stripe's test and live mode: they must match the key.
 */
export const PRODUCT_IDS: Record<PlanId, string> = {
  w1: "prod_VizTEVyx8fuYzA", // 1 month
  w4: "prod_VizY9e6j5tRpX5", // 3 months
  w12: "prod_VizZkTQlMldl9k", // 6 months
};

const DAYS: Record<string, number> = { day: 1, week: 7, month: 365.25 / 12, year: 365.25 };

const Price = z.object({
  id: z.string(),
  active: z.boolean(),
  currency: z.literal("usd"),
  unit_amount: z.number().int().positive(),
  lookup_key: z.string().nullable(),
  nickname: z.string().nullable(),
  recurring: z.object({
    interval: z.enum(["day", "week", "month", "year"]),
    interval_count: z.number().int().positive(),
  }),
  metadata: z.record(z.string(), z.string()),
});
const Product = z.object({
  id: z.string(),
  active: z.boolean(),
  name: z.string(),
  metadata: z.record(z.string(), z.string()),
  // Expanded; anything that isn't a usable recurring USD price drops that card back to its configured plan.
  default_price: z.unknown(),
});
const Coupon = z.object({
  id: z.string(),
  valid: z.boolean(),
  duration: z.enum(["once", "repeating", "forever"]),
  applies_to: z.object({ products: z.array(z.string()) }).nullish(),
  percent_off: z.number().nullable(),
  amount_off: z.number().int().nullable(),
  currency: z.string().nullable(),
});
type Price = z.infer<typeof Price>;
type Coupon = z.infer<typeof Coupon>;
type Product = z.infer<typeof Product>;

function period(interval: string, n: number): string {
  if (interval === "day" && n === 7) return "7 days";
  if (interval === "week" && n === 1) return "7 days";
  return `${n} ${interval}${n === 1 ? "" : "s"}`;
}

function discount(amount: number, c: Coupon | undefined): number {
  if (!c?.valid) return 0;
  if (c.amount_off != null) return c.currency === "usd" ? Math.min(c.amount_off, amount) : 0;
  if (c.percent_off != null) return Math.round((amount * c.percent_off) / 100);
  return 0;
}

/** The coupon id named in the metadata: on the price first, else on the product. */
function introCoupon(p: Product, price: Price): string | undefined {
  return price.metadata.intro_coupon ?? p.metadata.intro_coupon;
}

/**
 * A product's intro coupon: the one named in its metadata, else a valid one-time coupon restricted to it in Stripe.
 * Only "once" coupons qualify on their own, since the card says the price goes back up after the first payment.
 */
function couponFor(p: Product, price: Price, cs: Coupon[]): Coupon | undefined {
  const named = introCoupon(p, price);
  if (named) return cs.find((c) => c.id === named);
  return cs.find((c) => c.valid && c.duration === "once" && c.applies_to?.products.includes(p.id));
}

/** A product's default price, if it is one the paywall can show (active, recurring, USD). */
function defaultPrice(p: Product): Price | undefined {
  const r = Price.safeParse(p.default_price);
  return r.success && r.data.active ? r.data : undefined;
}

/** Pure: Stripe Products (default price expanded) + Coupons → paywall plans, card by card, keeping the configured
 * plan where Stripe has nothing usable. */
export function toPlans(products: unknown[], coupons: unknown[], base: PricePlan[]): PricePlan[] {
  const ps = products.flatMap((p) => {
    const r = Product.safeParse(p);
    return r.success ? [r.data] : [];
  });
  const cs = coupons.flatMap((c) => {
    const r = Coupon.safeParse(c);
    return r.success ? [r.data] : [];
  });
  return base.map((plan) => {
    const prod = ps.find((x) => x.active && x.id === PRODUCT_IDS[plan.id]);
    const p = prod && defaultPrice(prod);
    if (!prod || !p) return plan;
    const { interval, interval_count: n } = p.recurring;
    const off = discount(p.unit_amount, couponFor(prod, p, cs));
    const intro = p.unit_amount - off;
    return {
      ...plan,
      stripePriceId: p.id,
      name: p.nickname ?? prod.name,
      introAmount: intro,
      introLabel: `for ${period(interval, n)}`,
      strikeAmount: off > 0 ? p.unit_amount : null,
      renewAmount: p.unit_amount,
      renewLabel: n === 1 ? `every ${interval}` : `every ${n} ${interval}s`,
      perDay: Math.round(intro / (DAYS[interval] * n)),
      currency: "usd",
    };
  });
}

const API = "https://api.stripe.com/v1";

async function get(path: string, key: string): Promise<unknown> {
  const res = await fetch(`${API}${path}`, {
    headers: { Authorization: `Bearer ${key}` },
    // Next caches this for 5 minutes, so the paywall does not call Stripe per visitor.
    next: { revalidate: 300 },
  } as RequestInit);
  if (!res.ok) throw new Error(`Stripe ${path.split("?")[0]} → HTTP ${res.status}`);
  return res.json();
}

/** Plans for the paywall: from Stripe when a key is set, otherwise (or on any error) the configured ones. */
export async function loadStripePlans(
  key: string | undefined,
  base: PricePlan[],
): Promise<PricePlan[]> {
  if (!key) return base;
  try {
    // One product per card; a product that fails only drops its own card back to the configured plan.
    const products = (
      await Promise.all(
        base.map((plan) =>
          get(
            `/products/${encodeURIComponent(PRODUCT_IDS[plan.id])}?expand[]=default_price`,
            key,
          ).catch((e: unknown) => {
            console.error("[stripe-plans] product", PRODUCT_IDS[plan.id], e);
            return null;
          }),
        ),
      )
    ).flatMap((p) => {
      const r = Product.safeParse(p);
      if (p && !r.success) console.error("[stripe-plans] unexpected product", r.error.message);
      return r.success ? [r.data] : [];
    });
    // One list call: it holds the coupons named in metadata and, expanded, the products each one applies to.
    const coupons = await get(`/coupons?limit=100&expand[]=data.applies_to`, key)
      .then((r) => z.object({ data: z.array(z.unknown()) }).parse(r).data)
      .catch((e: unknown) => {
        // No coupons only drops the discounts; the prices still show.
        console.error("[stripe-plans] coupons", e);
        return [];
      });
    return toPlans(products, coupons, base);
  } catch (e) {
    console.error("[stripe-plans] falling back to configured plans:", e);
    return base;
  }
}

/** STRIPE_SECRET_KEY if it looks like a secret (sk_) or restricted (rk_) key; anything else counts as unset. */
export function stripeKey(
  env: string | undefined = process.env.STRIPE_SECRET_KEY,
): string | undefined {
  const r = z
    .string()
    .regex(/^(sk|rk)_(test|live)_\w+$/)
    .safeParse(env);
  if (env && !r.success)
    console.error("[stripe-plans] STRIPE_SECRET_KEY is set but malformed; ignoring it");
  return r.success ? r.data : undefined;
}
