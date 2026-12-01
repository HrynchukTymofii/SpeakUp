import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// The friend's photo (684×724, a photo with its own background) must fill its box: no strip of backdrop on top.
const css = readFileSync(join(__dirname, "Chips.module.css"), "utf8").split("\r\n").join("\n");
const rule = (sel: string) => {
  const at = css.indexOf(`\n${sel} {`);
  if (at < 0) return "";
  const body = css.slice(at);
  return body.slice(body.indexOf("{") + 1, body.indexOf("}"));
};

describe("friend picture (voice_now)", () => {
  it("covers its box instead of sitting at a fixed width", () => {
    const img = rule(".friendPic img");
    expect(img).toMatch(/inset: 0/);
    expect(img).toMatch(/width: 100%/);
    expect(img).toMatch(/height: 100%/);
    expect(img).toMatch(/object-fit: cover/);
  });

  it("is a little smaller than before, in the photo's proportions", () => {
    const box = rule(".friendPic");
    const w = Number(box.match(/width: (\d+)px/)?.[1]);
    const h = Number(box.match(/height: (\d+)px/)?.[1]);
    expect(w).toBeLessThan(104);
    expect(Math.abs(h / w - 724 / 684)).toBeLessThan(0.03);
  });
});
