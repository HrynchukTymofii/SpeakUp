import { describe, expect, it } from "vitest";
import { PATH_UNITS } from "@speakup/shared";
import { unitProblems } from "./check-unit.js";
import { unit5 } from "./unit-5.js";

describe("path unit 5", () => {
  it("unit 5 content is complete and well-formed", () => {
    const unit = PATH_UNITS[4];
    if (!unit) throw new Error("unit 5 is missing from the catalog");
    expect(unitProblems(unit5, unit)).toEqual([]);
  });
});
