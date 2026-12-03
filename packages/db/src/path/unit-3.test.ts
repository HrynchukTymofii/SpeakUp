import { describe, expect, it } from "vitest";
import { PATH_UNITS } from "@speakup/shared";
import { unitProblems } from "./check-unit.js";
import { unit3 } from "./unit-3.js";

describe("path unit 3", () => {
  it("unit 3 content is complete and well-formed", () => {
    const unit = PATH_UNITS[2];
    if (!unit) throw new Error("unit 3 is missing from the catalog");
    expect(unitProblems(unit3, unit)).toEqual([]);
  });
});
