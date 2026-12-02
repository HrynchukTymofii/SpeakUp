import { describe, expect, it } from "vitest";
import { PRICE_SETS } from "./funnel";

/**
 * Owner (2026-12-02): 4 / 12 / 24-week plans at $39.99 / $84.99 / $149.99, each with a once-only intro coupon of
 * $20 / $40 / $60 off the first payment, no trial. The fallback shown without Stripe uses the same numbers.
 */
describe("fallback plans", () => {
  const plans = PRICE_SETS.control;

  it("are the 4, 12 and 24-week plans in the Stripe slots w1, w4, w12", () => {
    expect(plans.map((p) => [p.id, p.introLabel, p.renewLabel])).toEqual([
      ["w1", "for 4 weeks", "every 4 weeks"],
      ["w4", "for 12 weeks", "every 12 weeks"],
      ["w12", "for 24 weeks", "every 24 weeks"],
    ]);
  });

  it("cost $39.99 / $84.99 / $149.99, the first payment $20 / $40 / $70 less", () => {
    expect(plans.map((p) => p.renewAmount)).toEqual([3999, 8499, 14999]);
    expect(plans.map((p) => p.strikeAmount)).toEqual([3999, 8499, 14999]);
    expect(plans.map((p) => p.renewAmount - p.introAmount)).toEqual([2000, 4000, 7000]);
  });

  it("make 'Best value' true: the 24-week plan is the cheapest per day", () => {
    const [w4, w12, w24] = plans.map((p) => p.perDay);
    expect(w24).toBeLessThan(w12);
    expect(w12).toBeLessThan(w4);
  });

  it("show the first payment per day, rounded to the cent", () => {
    const days = [28, 84, 168];
    expect(plans.map((p) => p.perDay)).toEqual(
      plans.map((p, i) => Math.round(p.introAmount / days[i])),
    );
  });
});
