import { readFileSync } from "node:fs";
import { join } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { getV1 } from "../state";
import { Commit } from "./Reflections";
import v from "./v1.module.css";

const css = readFileSync(join(__dirname, "v1.module.css"), "utf8").split("\r\n").join("\n");
const keyframes = (name: string) => {
  const at = css.indexOf(`@keyframes ${name} {`);
  return at < 0 ? "" : css.slice(at, css.indexOf("\n}\n", at));
};

describe("appearing-text screen (before the paywall)", () => {
  it("has no sound-wave graphic on top", () => {
    const out = renderToStaticMarkup(<Commit st={{ ...getV1(), cur: "commit" }} next={() => {}} />);
    expect(out).not.toContain(v.loopWave);
  });

  it("brings each line in by fading and growing, not only fading", () => {
    const kf = keyframes("changeIn");
    expect(kf).toMatch(/opacity: 0/);
    expect(kf).toMatch(/scale\(0\.85\)/);
  });
});
