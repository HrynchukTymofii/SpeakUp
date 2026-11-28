import { describe, expect, it } from "vitest";
import {
  PREVIEW_WIDTH,
  clampPreviewWidth,
  parseStoredWidth,
  previewWidthMax,
} from "./preview-width";

describe("preview panel width", () => {
  it("keeps the list at least 480 px wide, and the panel at least 360 px", () => {
    expect(PREVIEW_WIDTH).toEqual({ min: 360, default: 480, listMin: 480, splitter: 40 });
    // The row holds the list, the splitter (w-6 + mx-2 = 40 px) and the panel: what the list
    // really gets at the widest panel, for a few row widths.
    const listAtMax = (row: number) => row - 24 - 16 - previewWidthMax(row);
    // A 1024-wide row, and a 1024 px window on Windows: 17 px scrollbar, 2 × 32 px page padding.
    expect(previewWidthMax(1024)).toBe(504);
    expect(listAtMax(1024)).toBe(480);
    expect(previewWidthMax(1024 - 17 - 64)).toBe(423);
    expect(listAtMax(1024 - 17 - 64)).toBe(480);
    expect(previewWidthMax(1280)).toBe(760);
    expect(listAtMax(1280)).toBe(480);
    // A row too narrow for both still lets the panel keep its minimum; the list (min-w-0) shrinks.
    expect(previewWidthMax(800)).toBe(360);
    expect(listAtMax(800)).toBe(400);
  });

  it("clamps a width to the limits for this row", () => {
    expect(clampPreviewWidth(500, 1440)).toBe(500);
    expect(clampPreviewWidth(100, 1440)).toBe(360);
    expect(clampPreviewWidth(2000, 1440)).toBe(920);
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
