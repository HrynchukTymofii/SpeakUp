/**
 * Paywall plans from Stripe (server only: it uses the secret key). Read-only: Prices and Coupons, nothing else.
 *
 * Stripe setup: one recurring Price per paywall slot, found by its lookup key (LOOKUP_KEYS); its intro discount is a
 * Coupon whose id sits in the Price's metadata as `intro_coupon` (duration "once" = off the first invoice only).
 * The paywall then shows: crossed-out = price, today = price − coupon, renews at the price.
 *
 * Anything missing or unexpected falls back to the configured plan, so the paywall always renders.
 */
import { z } from "zod";
import type { PlanId, PricePlan } from "@/services/types";

/** Paywall slot → Stripe lookup key. The slot ids are internal (short, middle, long); names come from Stripe. */
export const LOOKUP_KEYS: Record<PlanId, string> = {
  w1: "unmuted_1m",
  w4: "unmuted_3m",
  w12: "unmuted_6m",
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
const Coupon = z.object({
  id: z.string(),
  valid: z.boolean(),
  percent_off: z.number().nullable(),
  amount_off: z.number().int().nullable(),
  currency: z.string().nullable(),
});
type Price = z.infer<typeof Price>;
type Coupon = z.infer<typeof Coupon>;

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

/** Pure: Stripe Prices + Coupons → paywall plans, slot by slot, keeping the configured plan where Stripe has none. */
export function toPlans(prices: unknown[], coupons: unknown[], base: PricePlan[]): PricePlan[] {
  const ps = prices.map((p) => Price.parse(p));
  const cs = coupons.map((c) => Coupon.parse(c));
  return base.map((plan) => {
    const p = ps.find((x) => x.active && x.lookup_key === LOOKUP_KEYS[plan.id]);
    if (!p) return plan;
    const { interval, interval_count: n } = p.recurring;
    const off = discount(
      p.unit_amount,
      cs.find((c) => c.id === p.metadata.intro_coupon),
    );
    const intro = p.unit_amount - off;
    return {
      ...plan,
      stripePriceId: p.id,
      name: p.nickname ?? `${n}-${interval} plan`,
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
    const q = Object.values(LOOKUP_KEYS)
      .map((k) => `lookup_keys[]=${encodeURIComponent(k)}`)
      .join("&");
    const list = z
      .object({ data: z.array(z.unknown()) })
      .parse(await get(`/prices?active=true&limit=10&${q}`, key));
    const prices = list.data.map((p) => Price.parse(p));
    const ids = [...new Set(prices.map((p) => p.metadata.intro_coupon).filter(Boolean))];
    const coupons = await Promise.all(
      ids.map((id) =>
        get(`/coupons/${encodeURIComponent(id!)}`, key).catch((e: unknown) => {
          // A missing coupon only drops that plan's discount; the price still shows.
          console.error("[stripe-plans] coupon", id, e);
          return null;
        }),
      ),
    );
    return toPlans(
      prices,
      coupons.filter((c) => c !== null),
      base,
    );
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
