import { describe, expect, it } from "vitest";
import { FRAME_SIZE } from "./device-frame";
import { fitScale } from "./fit-scale";

const phone = FRAME_SIZE.phone;

describe("fitScale", () => {
  it("fits the phone by height in a short box", () => {
    expect(fitScale({ width: 400, height: 600 }, phone)).toBeCloseTo(600 / 868);
  });

  it("fits by width in a narrow box", () => {
    expect(fitScale({ width: 207, height: 2000 }, phone)).toBeCloseTo(0.5);
  });

  it("never scales up", () => {
    expect(fitScale({ width: 2000, height: 2000 }, phone)).toBe(1);
  });

  it("fits by width only when the box has no height", () => {
    expect(fitScale({ width: 207 }, phone)).toBeCloseTo(0.5);
    expect(fitScale({ width: 2000 }, phone)).toBe(1);
  });

  it("returns a sane value for empty or negative sizes", () => {
    expect(fitScale({ width: 0, height: 600 }, phone)).toBe(0);
    expect(fitScale({ width: -10 }, phone)).toBe(0);
    expect(fitScale({ width: 400, height: -1 }, phone)).toBe(0);
    expect(fitScale({ width: 400, height: 600 }, { width: 0, height: 0 })).toBe(1);
    expect(fitScale({ width: Number.NaN }, phone)).toBe(0);
  });
});
