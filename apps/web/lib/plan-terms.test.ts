import { describe, expect, it } from "vitest";
import { periodText, planTerms, scheduleText, stripePlanTerms } from "./plan-terms";

const week = { interval: "week" as const, frequency: 1 };

describe("periodText", () => {
  it("names one period plainly and several with their count", () => {
    expect(periodText(week)).toBe("week");
    expect(periodText({ interval: "month", frequency: 3 })).toBe("3 months");
    expect(periodText({ interval: "day", frequency: 1 })).toBe("day");
  });
});

describe("planTerms", () => {
  it("is the price per billing period", () => {
    expect(planTerms({ price: "$9.99", billing: week, trial: null, intro: null })).toEqual({
      price: "$9.99",
      per: "week",
      note: null,
    });
  });

  it("says when a free trial comes first", () => {
    const terms = planTerms({
      price: "$9.99",
      billing: week,
      trial: { interval: "day", frequency: 3 },
      intro: null,
    });
    expect(terms.note).toBe("3 days free, then $9.99 per week");
  });

  it("says what a paid intro costs and for how long, then the regular price", () => {
    const once = { total: "$1.00", recur: false, maxIntervals: null };
    expect(planTerms({ price: "$9.99", billing: week, trial: null, intro: once }).note).toBe(
      "$1.00 for the first week, then $9.99 per week",
    );
    const twice = { total: "$4.99", recur: true, maxIntervals: 2 };
    expect(
      planTerms({
        price: "$9.99",
        billing: { interval: "month", frequency: 1 },
        trial: null,
        intro: twice,
      }).note,
    ).toBe("$4.99 for the first 2 months, then $9.99 per month");
  });

  it("shows a discount that never ends as the price itself", () => {
    const forever = { total: "$7.99", recur: true, maxIntervals: null };
    expect(planTerms({ price: "$9.99", billing: week, trial: null, intro: forever })).toEqual({
      price: "$7.99",
      per: "week",
      note: null,
    });
  });
});

describe("scheduleText", () => {
  it("says how often a plan bills and its free trial", () => {
    expect(scheduleText(week, null)).toBe("Every week");
    expect(
      scheduleText({ interval: "year", frequency: 1 }, { interval: "day", frequency: 7 }),
    ).toBe("Every year · 7 days free");
  });
});

describe("stripePlanTerms", () => {
  const base = {
    currency: "usd",
    amount: 2999,
    introAmount: null,
    billing: { interval: "week" as const, frequency: 4 },
    trial: null,
  };

  it("the price per period", () => {
    expect(stripePlanTerms(base)).toEqual({ price: "$29.99", per: "4 weeks", note: null });
  });

  it("an intro for the first period", () => {
    expect(stripePlanTerms({ ...base, introAmount: 1999 }).note).toBe(
      "$19.99 for the first 4 weeks, then $29.99 per 4 weeks",
    );
  });

  it("a paid trial says what it costs", () => {
    expect(stripePlanTerms({ ...base, trial: { days: 7, fee: 699 } }).note).toBe(
      "7 days for $6.99, then $29.99 per 4 weeks",
    );
    expect(stripePlanTerms({ ...base, trial: { days: 3, fee: 0 } }).note).toBe(
      "3 days free, then $29.99 per 4 weeks",
    );
  });
});
