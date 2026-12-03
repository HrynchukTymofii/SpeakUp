import { describe, expect, it } from "vitest";
import { PATH_UNITS } from "@speakup/shared";
import { unitProblems } from "./check-unit.js";
import { unit1 } from "./unit-1.js";

describe("path unit 1", () => {
  it("unit 1 content is complete and well-formed", () => {
    const unit = PATH_UNITS[0];
    if (!unit) throw new Error("unit 1 is missing from the catalog");
    expect(unitProblems(unit1, unit)).toEqual([]);
  });
});
