import { readFileSync } from "node:fs";
import { join } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { getV1 } from "../state";
import type { ScreenId } from "../types";
import { Frame } from "./parts";

const header = (cur: ScreenId) =>
  renderToStaticMarkup(
    <Frame st={{ ...getV1(), cur, hist: ["hero", "age"] }}>
      <p>body</p>
    </Frame>,
  );

describe("header logo", () => {
  it.each(["email", "plan", "commit", "paywall"] as const)(
    "shows the Unmuted logo on %s (no chapter header there)",
    (id) => {
      expect(header(id)).toContain("unmuted-logo");
    },
  );

  it("keeps the chapter title instead on question screens", () => {
    expect(header("situation")).not.toContain("unmuted-logo");
  });

  it("turns the logo white on dark screens (its wordmark is dark navy)", () => {
    const css = readFileSync(join(__dirname, "v1.module.css"), "utf8");
    expect(css).toMatch(
      /\.dark header img\[src\*="unmuted-logo"\] \{\s*filter: brightness\(0\) invert\(1\);/,
    );
  });
});
