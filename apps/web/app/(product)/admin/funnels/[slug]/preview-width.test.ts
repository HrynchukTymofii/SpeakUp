import { describe, expect, it } from "vitest";
import {
  PREVIEW_WIDTH,
  clampPreviewWidth,
  parseStoredWidth,
  previewWidthMax,
} from "./preview-width";

describe("preview panel width", () => {
  it("keeps the list at least 480 px wide, and the panel at least 360 px", () => {
    expect(PREVIEW_WIDTH).toEqual({ min: 360, default: 480, listMin: 480 });
    expect(previewWidthMax(1440)).toBe(960);
    // A window too narrow for both still lets the panel keep its minimum.
    expect(previewWidthMax(700)).toBe(360);
  });

  it("clamps a width to the limits for this window", () => {
    expect(clampPreviewWidth(500, 1440)).toBe(500);
    expect(clampPreviewWidth(100, 1440)).toBe(360);
    expect(clampPreviewWidth(2000, 1440)).toBe(960);
    expect(clampPreviewWidth(500.4, 1440)).toBe(500);
  });

  it("reads only a finite number back from storage", () => {
    expect(parseStoredWidth("640")).toBe(640);
    expect(parseStoredWidth(null)).toBeNull();
    expect(parseStoredWidth("")).toBeNull();
    expect(parseStoredWidth("wide")).toBeNull();
    expect(parseStoredWidth("Infinity")).toBeNull();
    expect(parseStoredWidth("NaN")).toBeNull();
  });
});
