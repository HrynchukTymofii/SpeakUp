import type { PlanPricing } from "@speakup/shared";
/*
 * What a plan costs, in words, from Paddle's price preview (components/plan-options.tsx): the
 * visitor reads exactly what Paddle will charge. Free trials are the price's own trial period; a
 * paid intro is the plan's Paddle discount (brief §3.6b).
 */

export type Period = { interval: "day" | "week" | "month" | "year"; frequency: number };

/** "week", "3 months". */
export function periodText({ interval, frequency }: Period): string {
  return frequency === 1 ? interval : `${frequency} ${interval}s`;
}

/** A paid intro: the discounted first payment(s), from a preview with the plan's discount. */
export type Intro = { total: string; recur: boolean; maxIntervals: number | null };

export type PlanTerms = {
  /** The regular price, formatted for the visitor (currency, tax). */
  price: string;
  /** What `price` is for: "week". */
  per: string;
  /** What comes before the regular price, if anything: "3 days free, then $9.99 per week". */
  note: string | null;
};

export function planTerms({
  price,
  billing,
  trial,
  intro,
}: {
  price: string;
  billing: Period;
  trial: Period | null;
  intro: Intro | null;
}): PlanTerms {
  const per = periodText(billing);
  // A discount on every payment, for ever, is simply the price.
  if (intro && intro.recur && intro.maxIntervals === null) {
    return { price: intro.total, per, note: null };
  }
  const steps: string[] = [];
  if (trial) steps.push(`${periodText(trial).replace(/^(day|week|month|year)$/, "1 $1")} free`);
  if (intro) {
    const periods = intro.recur && intro.maxIntervals ? intro.maxIntervals : 1;
    const span = periodText({ interval: billing.interval, frequency: billing.frequency * periods });
    steps.push(`${intro.total} for the first ${span}`);
  }
  if (steps.length === 0) return { price, per, note: null };
  return { price, per, note: `${steps.join(", then ")}, then ${price} per ${per}` };
}

/**
 * A catalog plan's schedule as the admin pages say it, from what Paddle said when it was saved:
 * "Every week · 3 days free".
 */
export function scheduleText(billing: Period, trial: Period | null): string {
  const every = `Every ${periodText(billing)}`;
  if (!trial) return every;
  return `${every} · ${periodText(trial).replace(/^(day|week|month|year)$/, "1 $1")} free`;
}

/** Money in minor units as the visitor reads it: 699 USD → "$6.99". */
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
