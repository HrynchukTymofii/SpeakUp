import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { LEAVE_MS, screenClass } from "./motion";
import v from "./screens/v1.module.css";

const css = readFileSync(join(__dirname, "screens/v1.module.css"), "utf8").split("\r\n").join("\n");
const block = (sel: string) => {
  const at = css.indexOf(`\n${sel} {`);
  if (at < 0) return "";
  const body = css.slice(at);
  return body.slice(body.indexOf("{") + 1, body.indexOf("}"));
};

describe("v1 screen motion (like the web funnel)", () => {
  it("plays the exit while leaving, then slides the next screen in by direction", () => {
    expect(screenClass("fwd", 3, true)).toBe(v.leaving);
    expect(screenClass("fwd", 3, false)).toBe(v.enterFwd);
    expect(screenClass("back", 2, false)).toBe(v.enterBack);
  });

  it("does not animate the very first screen in", () => {
    expect(screenClass("fwd", 0, false)).toBeUndefined();
  });

  it("uses the web funnel's 24px / 0.32s slide and a short exit", () => {
    expect(block(".enterFwd")).toMatch(/v1-in-right 320ms/);
    expect(block(".enterBack")).toMatch(/v1-in-left 320ms/);
    expect(css).toMatch(
      /@keyframes v1-in-right \{\n {2}from \{\n {4}opacity: 0;\n {4}transform: translateX\(24px\);/,
    );
    expect(block(".leaving")).toMatch(new RegExp(`v1-out ${LEAVE_MS}ms`));
    expect(LEAVE_MS).toBeLessThanOrEqual(200);
  });
});
