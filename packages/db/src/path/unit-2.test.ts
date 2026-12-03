import { describe, expect, it } from "vitest";
import { PATH_UNITS } from "@speakup/shared";
import { unitProblems } from "./check-unit.js";
import { unit2 } from "./unit-2.js";

describe("path unit 2", () => {
  it("unit 2 content is complete and well-formed", () => {
    const unit = PATH_UNITS[1];
    if (!unit) throw new Error("unit 2 is missing from the catalog");
    expect(unitProblems(unit2, unit)).toEqual([]);
  });

  it("the big lesson says how many fillers its pass bar really allows", () => {
    const unit = PATH_UNITS[1];
    if (!unit) throw new Error("unit 2 is missing from the catalog");
    // The worker's rule (`fillerScore` in apps/worker/src/scoring.ts): the first filler a minute
    // is free and each one after it costs 10 points, so the count at the bar is this:
    const fillersAtBar = 1 + (100 - unit.big.rule.bar) / 10;
    expect(unit.big.rule.skills).toEqual(["fillers"]);
    expect(fillersAtBar).toBe(3);

    const big = unit2.lessons.find((lesson) => lesson.slug === unit.big.slug);
    const texts = [big?.body ?? "", ...(big?.exercises.map((exercise) => exercise.prompt) ?? [])];
    expect(texts).toHaveLength(2);
    for (const text of texts) {
      expect(text).toContain("about three fillers in the whole minute");
      expect(text).not.toMatch(/two fillers/i);
    }
  });
});
