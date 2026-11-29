import { describe, expect, it } from "vitest";
import { periodText, planTerms, scheduleText } from "./plan-terms";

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
