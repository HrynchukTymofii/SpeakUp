import { readFileSync } from "node:fs";
import { join } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it } from "vitest";
import { V2_VARIANTS } from "../keys";
import { bindV1Store, getV1 } from "../state";
import type { ScreenId } from "../types";
import { Frame } from "./parts";
import { PaywallV2 } from "./PaywallV2";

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

/**
 * Owner, 2026-12-02 (#166): the v2 family gets the one-colour logo, which keeps its waves when drawn white;
 * v1 (and the quiz) keep the colour one.
 */
describe("which logo each funnel shows", () => {
  afterEach(() => bindV1Store("v1"));

  it("v1 keeps the colour logo", () => {
    bindV1Store("v1");
    expect(header("email")).toContain("/img/brand/unmuted-logo.webp");
  });

  it.each(["v2", ...V2_VARIANTS] as const)("%s shows the one-colour logo", (f) => {
    bindV1Store(f);
    const html = header("email");
    expect(html).toContain("/img/brand/unmuted-logo-mono.svg");
    expect(html).not.toContain("unmuted-logo.webp");
  });

  it("the new paywall (v2 variants only) shows the one-colour logo", () => {
    bindV1Store("v2-blue");
    // No provider: the default (fallback) plans.
    const html = renderToStaticMarkup(
      <PaywallV2 st={{ ...getV1(), cur: "paywall" }} next={() => {}} look="f" />,
    );
    expect(html).toContain("/img/brand/unmuted-logo-mono.svg");
  });

  it("the one-colour logo is one colour (opacity aside), so the dark-screen filter keeps its details", () => {
    const svg = readFileSync(
      join(__dirname, "../../../../public/img/brand/unmuted-logo-mono.svg"),
      "utf8",
    );
    // Its file name still contains "unmuted-logo", so the .dark rule above whitens it too.
    expect(new Set(svg.match(/#[0-9a-f]{3,8}\b/gi))).toEqual(new Set(["#0a1433"]));
    expect(svg).not.toMatch(/<image|Gradient/);
  });
});
