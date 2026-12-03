import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { KeyedClip, keyOutBlack } from "./KeyedClip";

const px = (...rgba: number[]) => new Uint8ClampedArray(rgba);

describe("clip on a black background, shown on any theme colour", () => {
  it("turns the black background fully transparent", () => {
    const d = px(0, 0, 0, 255, 8, 6, 10, 255);
    keyOutBlack(d);
    expect([d[3], d[7]]).toEqual([0, 0]);
  });

  it("leaves her colours untouched: no tint from the page behind", () => {
    const d = px(232, 102, 98, 255, 70, 40, 35, 255, 30, 40, 70, 255);
    const before = [...d];
    keyOutBlack(d);
    expect([...d]).toEqual(before);
  });

  it("softens the edge between her and the background instead of a hard cut", () => {
    const d = px(30, 20, 20, 255);
    keyOutBlack(d);
    expect(d[3]).toBeGreaterThan(0);
    expect(d[3]).toBeLessThan(255);
  });

  it("draws onto a canvas from a muted looping inline video (so it can autoplay on phones)", () => {
    const out = renderToStaticMarkup(<KeyedClip src="/video/voice.mp4" className="c" />);
    expect(out).toContain("<canvas");
    expect(out).toMatch(/<video[^>]*src="\/video\/voice\.mp4"/);
    for (const a of ["autoplay", "muted", "loop", "playsinline"])
      expect(out.toLowerCase()).toContain(a);
  });
});
