import { describe, expect, it } from "vitest";
import { PATH_UNITS } from "@speakup/shared";
import { unitProblems } from "./check-unit.js";
import { unit6 } from "./unit-6.js";

describe("path unit 6", () => {
  it("unit 6 content is complete and well-formed", () => {
    const unit = PATH_UNITS[5];
    if (!unit) throw new Error("unit 6 is missing from the catalog");
    expect(unitProblems(unit6, unit)).toEqual([]);
  });
});
