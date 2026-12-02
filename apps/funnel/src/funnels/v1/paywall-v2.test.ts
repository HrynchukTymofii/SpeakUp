import { describe, expect, it } from "vitest";
import type { PricePlan } from "@/services/types";
import {
  PW2,
  goalLine,
  legalText,
  fineText,
  includeCards,
  planLength,
  planRows,
  starburst,
} from "./paywall-v2";

const plan = (over: Partial<PricePlan>): PricePlan => ({
  id: "w4",
  stripePriceId: "price_x",
  name: "x",
  introAmount: 2999,
  introLabel: "for 12 weeks",
  strikeAmount: 5999,
  renewAmount: 5999,
  renewLabel: "every 12 weeks",
  perDay: 36,
  bestValue: false,
  currency: "usd",
  ...over,
});

/** The owner's plans: 4 / 12 / 24 weeks, each with an intro price (example amounts; live ones come from Stripe). */
const PLANS: PricePlan[] = [
  plan({
    id: "w1",
    introAmount: 1799,
    strikeAmount: 2999,
    renewAmount: 2999,
    introLabel: "for 4 weeks",
    renewLabel: "every 4 weeks",
    perDay: 64,
  }),
  plan({ id: "w4" }),
  plan({
    id: "w12",
    introAmount: 4499,
    strikeAmount: 8999,
    renewAmount: 8999,
    introLabel: "for 24 weeks",
    renewLabel: "every 24 weeks",
    perDay: 27,
    bestValue: true,
  }),
];

describe("new paywall: plans", () => {
  it("names each plan by its length, as on the boards", () => {
    expect(PLANS.map((p) => planLength(p).name)).toEqual(["4 weeks", "12 weeks", "24 weeks"]);
    expect(planLength(PLANS[1]).short).toBe("12-week");
  });

  it("a plan whose intro period differs from its renewal (a trial) keeps its Stripe name, not the renewal length", () => {
    const trial = plan({
      id: "w1",
      name: "1-week trial",
      introAmount: 699,
      strikeAmount: null,
      introLabel: "for 7 days",
      renewAmount: 2999,
      renewLabel: "every 4 weeks",
    });
    expect(planLength(trial).name).toBe("1-week trial");
    const [row] = planRows([trial], "w4", "g", false);
    expect(row.name).toBe("1-week trial");
    expect(planRows([trial], "w4", "f", false)[0].label).toBe("");
    expect(legalText(trial)).toContain("After the first 7 days, it renews at $29.99 every 4 weeks");
  });

  it("shows today's price, the old price struck through and the price per day split for the big figure", () => {
    const [, mid] = planRows(PLANS, "w4", "f", false);
    expect(mid).toMatchObject({
      on: true,
      today: "$29.99",
      strike: "$59.99",
      dayInt: "0",
      dayCents: "36",
    });
  });

  it("F: every plan carries a label: Most popular / Best value with the saving, else the intro offer", () => {
    expect(planRows(PLANS, "w4", "f", false).map((r) => r.label)).toEqual([
      "Intro offer · 40% off",
      "Most popular 50% off",
      "Best value 50% off",
    ]);
  });

  it("G: a label bar only on the popular and best-value plans, which also say what they save", () => {
    const rows = planRows(PLANS, "w4", "g", false);
    expect(rows.map((r) => r.label)).toEqual(["", "Most popular", "Best value"]);
    expect(rows.map((r) => r.name)).toEqual([
      "4 weeks",
      "12 weeks & save 50%",
      "24 weeks & save 50%",
    ]);
  });

  it("H: a badge only on the popular and best-value plans", () => {
    expect(planRows(PLANS, "w4", "h", false).map((r) => r.label)).toEqual([
      "",
      "Most popular",
      "Best value",
    ]);
  });

  it("once the timer ends: regular prices, nothing struck through, no saving claimed", () => {
    const expired = PLANS.map((p) => ({ ...p, introAmount: p.strikeAmount!, strikeAmount: null }));
    const f = planRows(expired, "w4", "f", true);
    // Owner: the featured plans keep their names, only the saving goes; the plain plan reads "Regular price".
    expect(f.map((r) => r.label)).toEqual(["Regular price", "Most popular", "Best value"]);
    // G's bars and H's badges stay on the featured plans too.
    expect(planRows(expired, "w4", "g", true).map((r) => r.label)).toEqual([
      "",
      "Most popular",
      "Best value",
    ]);
    expect(planRows(expired, "w4", "h", true).map((r) => r.label)).toEqual([
      "",
      "Most popular",
      "Best value",
    ]);
    expect(f.every((r) => r.strike === "")).toBe(true);
    expect(planRows(expired, "w4", "g", true).map((r) => r.name)).toEqual([
      "4 weeks",
      "12 weeks",
      "24 weeks",
    ]);
  });

  it("spells out the first payment and the renewal under the button and in the legal text", () => {
    expect(fineText(PLANS[1], "f")).toBe(
      "You pay $29.99 today, then $59.99 every 12 weeks. Cancel anytime.",
    );
    expect(fineText(PLANS[1], "h")).toBe(
      "$29.99 today, then $59.99 every 12 weeks until you cancel. 30-day money-back guarantee.",
    );
    expect(legalText(PLANS[1])).toBe(
      "Your 12-week plan starts at an intro price of $29.99. After the first 12 weeks, it renews at $59.99 every 12 weeks until you cancel. You can cancel anytime in your account settings. Deleting the app does not cancel your subscription.",
    );
  });

  it("H's button names the chosen plan", () => {
    expect(PW2.cta.h(PLANS[1])).toBe("Start my 12-week plan");
    expect(PW2.cta.f(PLANS[1])).toBe("Get my plan");
    expect(PW2.cta.g(PLANS[1])).toBe("Continue");
  });
});

describe("new paywall: built from the answers", () => {
  const answers = {
    situation: "presentation",
    difficulties: ["fast", "nervous"],
    voice_now: ["fast", "nervous"],
    voice_goal: ["calm", "confident"],
    minutes_per_day: "10",
  };

  it("heads the plan box with the goal voice and the daily minutes", () => {
    expect(goalLine(answers)).toBe("Calm & confident · 10 min/day");
  });

  it("makes four cards: daily time, what we'll work on, the moment, the new voice", () => {
    const cards = includeCards(answers);
    expect(cards.map((c) => c.title)).toEqual([
      "10 min a day",
      "Speaking too fast",
      "Your presentation",
      "Calm & confident",
    ]);
    expect(cards[1].points).toEqual(["Speaking too fast", "Nerves"]);
    expect(cards[3].points).toEqual(["From fast & nervous", "To calm & confident"]);
  });

  it("still makes sense for someone who skipped questions", () => {
    const cards = includeCards({});
    expect(goalLine({})).toBe("Clear & confident · 10 min/day");
    expect(cards).toHaveLength(4);
    for (const c of cards) {
      expect(c.title).toBeTruthy();
      expect(c.text).not.toMatch(/undefined|NaN|\bfrom\s*\./i);
      expect(c.points.length).toBeGreaterThan(0);
    }
  });

  it("uses the dating moment's own copy", () => {
    expect(includeCards({ situation: "dating" })[2].title).toBe("Dates");
  });
});

describe("guarantee seal", () => {
  it("is a closed starburst centred on the seal's circle (the board's path sat 11 units high)", () => {
    const d = starburst(50, 50, 48, 42, 24);
    const pts = [...d.matchAll(/(-?\d+(?:\.\d+)?) (-?\d+(?:\.\d+)?)/g)].map((m) => [+m[1], +m[2]]);
    expect(pts).toHaveLength(48);
    const xs = pts.map((p) => p[0]);
    const ys = pts.map((p) => p[1]);
    expect((Math.min(...xs) + Math.max(...xs)) / 2).toBeCloseTo(50, 0);
    expect((Math.min(...ys) + Math.max(...ys)) / 2).toBeCloseTo(50, 0);
    expect(Math.max(...ys) - Math.min(...ys)).toBeCloseTo(96, 0);
    expect(d.endsWith("Z")).toBe(true);
  });
});
