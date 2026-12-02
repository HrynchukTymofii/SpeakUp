import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const css = readFileSync(join(__dirname, "ConsentBanner.module.css"), "utf8")
  .split("\r\n")
  .join("\n");
const block = (sel: string) => {
  const at = css.indexOf(`\n${sel} {`);
  return at < 0 ? "" : css.slice(at, css.indexOf("}", at));
};

describe("floating consent card", () => {
  // .banner rises in with f-rise (fill: both), which animates transform and so overrides any transform the card
  // sets. A translateX(-50%) centring was dropped and the card hung off the right edge, Accept out of reach.
  it("rises in with an animation that owns transform", () => {
    expect(block(".banner")).toContain("var(--f-rise)");
  });

  it("is centred without transform, so the rise animation can't move it off-screen", () => {
    const f = block(".floating");
    expect(f).not.toMatch(/transform\s*:/);
    expect(f).toMatch(/left:\s*10px/);
    expect(f).toMatch(/right:\s*10px/);
    expect(f).toMatch(/margin-inline:\s*auto/);
  });
});
