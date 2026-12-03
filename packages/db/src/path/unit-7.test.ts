import { describe, expect, it } from "vitest";
import { PATH_UNITS } from "@speakup/shared";
import { unitProblems } from "./check-unit.js";
import { unit7 } from "./unit-7.js";

describe("path unit 7", () => {
  it("unit 7 content is complete and well-formed", () => {
    const unit = PATH_UNITS[6];
    if (!unit) throw new Error("unit 7 is missing from the catalog");
    expect(unitProblems(unit7, unit)).toEqual([]);
  });
});
