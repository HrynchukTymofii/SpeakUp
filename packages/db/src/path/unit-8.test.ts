import { describe, expect, it } from "vitest";
import { PATH_UNITS } from "@speakup/shared";
import { unitProblems } from "./check-unit.js";
import { unit8 } from "./unit-8.js";

describe("path unit 8", () => {
  it("unit 8 content is complete and well-formed", () => {
    const unit = PATH_UNITS[7];
    if (!unit) throw new Error("unit 8 is missing from the catalog");
    expect(unitProblems(unit8, unit)).toEqual([]);
  });
});
