import type { FunnelRule } from "@speakup/shared";
import { describe, expect, it } from "vitest";
import {
  condition,
  conditionValues,
  describeRule,
  editableRule,
  opsFor,
  ruleOf,
  valuesFor,
} from "./routing";

describe("router rules in the form", () => {
  it("reads a condition, or an all/any of conditions; deeper rules stay JSON", () => {
    const goal: FunnelRule = { answer: "goal", op: "equals", value: "pitching" };
    const time: FunnelRule = { answer: "time", op: "answered" };
    expect(editableRule(goal)).toEqual({ match: "all", conditions: [goal] });
    expect(editableRule({ any: [goal, time] })).toEqual({ match: "any", conditions: [goal, time] });
    expect(editableRule({ not: goal })).toBeNull();
    expect(editableRule({ all: [goal, { any: [time] }] })).toBeNull();
  });

  it("writes one condition on its own, more in an all or any", () => {
    const goal = condition("goal", "equals", ["pitching"]);
    const time = condition("time", "answered");
    expect(ruleOf({ match: "any", conditions: [goal] })).toEqual(goal);
    expect(ruleOf({ match: "any", conditions: [goal, time] })).toEqual({ any: [goal, time] });
    expect(ruleOf({ match: "all", conditions: [goal, time] })).toEqual({ all: [goal, time] });
  });

  it("offers the tests a field can take, and keeps a condition valid when the field changes", () => {
    expect(opsFor("symptoms")).toEqual(["includes", "answered", "notAnswered"]);
    expect(opsFor("goal")).toContain("in");
    // "is" on a list field becomes "includes", with that field's first value.
    expect(condition("symptoms", "equals")).toEqual({
      answer: "symptoms",
      op: "includes",
      value: valuesFor("symptoms")[0]?.value,
    });
    expect(condition("self-rating", "in", ["2", "4"])).toEqual({
      answer: "self-rating",
      op: "in",
      values: [2, 4],
    });
    expect(conditionValues(condition("self-rating", "equals", ["3"]))).toEqual(["3"]);
  });

  it("says a rule in words, for the board", () => {
    expect(describeRule({ answer: "goal", op: "equals", value: "pitching" })).toMatch(
      /^Goal is Pitching/,
    );
    expect(describeRule({ answer: "self-rating", op: "notEquals", value: 3 })).toBe(
      "Self-rating is not 3",
    );
    expect(
      describeRule({
        all: [
          { answer: "goal", op: "in", values: ["pitching", "job-interviews"] },
          { answer: "reminders", op: "notAnswered" },
        ],
      }),
    ).toMatch(/^Goal is one of Pitching.* or .+ and Reminders isn.t answered$/);
    expect(describeRule({ not: { answer: "goal", op: "answered" } })).toBe("Custom rule");
  });
});
