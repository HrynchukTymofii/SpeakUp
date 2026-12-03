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
});
