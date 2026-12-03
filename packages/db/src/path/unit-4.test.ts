import { describe, expect, it } from "vitest";
import { PATH_UNITS } from "@speakup/shared";
import { unitProblems } from "./check-unit.js";
import { unit4 } from "./unit-4.js";

describe("path unit 4", () => {
  it("unit 4 content is complete and well-formed", () => {
    const unit = PATH_UNITS[3];
    if (!unit) throw new Error("unit 4 is missing from the catalog");
    expect(unitProblems(unit4, unit)).toEqual([]);
  });
});
