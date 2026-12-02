import type { BillingPeriod, PlanPricing } from "@speakup/shared";

/*
 * What a plan costs, in words: the Stripe parts of apps/web/lib/plan-terms.ts (keep the wording in
 * step). The admin app shows Stripe's terms as the API works them out (`SellablePlan.pricing`);
 * it never loads Paddle.
 */

/** "week", "3 months". */
export function periodText({ interval, frequency }: BillingPeriod): string {
  return frequency === 1 ? interval : `${frequency} ${interval}s`;
}

export type PlanTerms = {
  /** The regular price, formatted ("$9.99"). */
  price: string;
  /** What `price` is for: "week". */
  per: string;
  /** What comes before the regular price, if anything: "3 days free, then $9.99 per week". */
  note: string | null;
};

/**
 * A catalog plan's schedule as the admin pages say it, from what the provider said when it was
 * saved: "Every week · 3 days free".
 */
export function scheduleText(billing: BillingPeriod, trial: BillingPeriod | null): string {
  const every = `Every ${periodText(billing)}`;
  if (!trial) return every;
  return `${every} · ${periodText(trial).replace(/^(day|week|month|year)$/, "1 $1")} free`;
}

/** Money in minor units: 699 USD → "$6.99". */
const money = (amount: number, currency: string) =>
  new Intl.NumberFormat("en-US", { style: "currency", currency: currency.toUpperCase() }).format(
    amount / 100,
  );

/**
 * A Stripe plan's terms, from the price the API worked out (`SellablePlan.pricing`). A paid
 * trial says what it costs ("7 days for $6.99"), a free one "3 days free"; a coupon is an intro
 * for the first period.
 */
export function stripePlanTerms(pricing: PlanPricing): PlanTerms {
  const price = money(pricing.amount, pricing.currency);
  const per = periodText(pricing.billing);
  const steps: string[] = [];
  if (pricing.trial) {
    const days = `${pricing.trial.days} day${pricing.trial.days === 1 ? "" : "s"}`;
    steps.push(
      pricing.trial.fee > 0
        ? `${days} for ${money(pricing.trial.fee, pricing.currency)}`
        : `${days} free`,
    );
  }
  if (pricing.introAmount !== null) {
    steps.push(`${money(pricing.introAmount, pricing.currency)} for the first ${per}`);
  }
  if (steps.length === 0) return { price, per, note: null };
  return { price, per, note: `${steps.join(", then ")}, then ${price} per ${per}` };
}
