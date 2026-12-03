// @vitest-environment jsdom
import { DEFAULT_FUNNEL_THEME, isScreenNode, type FunnelScreenNodeDef } from "@speakup/shared";
import { render, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { TEST_THEME, blockFunnel } from "./block-test-funnel";
import { testFunnel } from "./graph-test-funnel";
import { ScreenThumb } from "./screen-thumb";

function screenOf(def: ReturnType<typeof blockFunnel>, id: string): FunnelScreenNodeDef {
  const node = def.nodes[id];
  if (!node || !isScreenNode(node)) throw new Error(id);
  return node;
}

describe("ScreenThumb", () => {
  it("draws a block screen with the renderer, in the theme it's given", () => {
    const def = blockFunnel();
    const { container } = render(
      <ScreenThumb slug="s" id="hello" node={screenOf(def, "hello")} theme={def.theme} />,
    );
    const thumb = within(container).getByTestId("screen-thumb");
    expect(thumb).toHaveAttribute("inert");
    expect(thumb).toHaveTextContent("Speak up today");
    expect(thumb).toHaveTextContent("Let's go");
    const themed = within(thumb).getByTestId("block-theme");
    expect(themed.style.getPropertyValue("--fb-color-accent")).toBe(TEST_THEME.colors.accent);
  });

  it("draws a block screen's variation, and the default theme without one given", () => {
    const def = blockFunnel();
    const { container } = render(
      <ScreenThumb slug="s" id="hello" node={screenOf(def, "hello")} variantId="warm" />,
    );
    expect(container).toHaveTextContent("Welcome back");
    expect(
      within(container).getByTestId("block-theme").style.getPropertyValue("--fb-color-accent"),
    ).toBe(DEFAULT_FUNNEL_THEME.colors.accent);
  });

  it("draws a template screen as its placeholder", () => {
    const { container } = render(
      <ScreenThumb slug="s" id="intro" node={screenOf(testFunnel(), "intro")} />,
    );
    expect(within(container).getByTestId("template-placeholder")).toHaveTextContent("Let's start");
    expect(within(container).queryByTestId("block-theme")).toBeNull();
  });
});
