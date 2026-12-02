import { describe, expect, it } from "vitest";
import {
  PREVIEW_WIDTH,
  clampPreviewWidth,
  parseStoredWidth,
  previewWidthMax,
} from "./preview-width";

describe("preview panel width", () => {
  it("keeps the canvas and side panel at least 560 px wide, and the preview at least 320 px", () => {
    expect(PREVIEW_WIDTH).toEqual({ min: 320, default: 400, listMin: 560, splitter: 40 });
    // The row holds the canvas and side panel, the splitter (w-6 + mx-2 = 40 px) and the
    // preview: what the editor's left part really gets at the widest preview, for a few rows.
    const listAtMax = (row: number) => row - 24 - 16 - previewWidthMax(row);
    // A 1024-wide row, and a 1024 px window on Windows: 17 px scrollbar, 2 × 32 px page padding.
    expect(previewWidthMax(1024)).toBe(424);
    expect(listAtMax(1024)).toBe(560);
    expect(previewWidthMax(1024 - 17 - 64)).toBe(343);
    expect(listAtMax(1024 - 17 - 64)).toBe(560);
    expect(previewWidthMax(1280)).toBe(680);
    expect(listAtMax(1280)).toBe(560);
    // A row too narrow for both still lets the preview keep its minimum; the rest (min-w-0) shrinks.
    expect(previewWidthMax(800)).toBe(320);
    expect(listAtMax(800)).toBe(440);
  });

  it("clamps a width to the limits for this row", () => {
    expect(clampPreviewWidth(500, 1440)).toBe(500);
    expect(clampPreviewWidth(100, 1440)).toBe(320);
    expect(clampPreviewWidth(2000, 1440)).toBe(840);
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
