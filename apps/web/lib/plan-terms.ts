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
