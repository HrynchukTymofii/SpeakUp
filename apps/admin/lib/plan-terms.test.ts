import { describe, expect, it } from "vitest";
import { periodText, scheduleText, stripePlanTerms } from "./plan-terms";

const week = { interval: "week" as const, frequency: 1 };

describe("periodText", () => {
  it("names one period plainly and several with their count", () => {
    expect(periodText(week)).toBe("week");
    expect(periodText({ interval: "month", frequency: 3 })).toBe("3 months");
    expect(periodText({ interval: "day", frequency: 1 })).toBe("day");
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
