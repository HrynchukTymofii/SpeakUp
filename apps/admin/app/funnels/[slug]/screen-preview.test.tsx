// @vitest-environment jsdom
import {
  DEFAULT_FUNNEL_DEFINITION,
  DEFAULT_FUNNEL_THEME,
  type FunnelDefinitionV2,
  type FunnelStepDef,
} from "@speakup/shared";
import { act, render, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FRAME_SIZE } from "./device-frame";
import { fitScale } from "./fit-scale";
import { TEST_THEME, blockFunnel } from "./graph/block-test-funnel";
import { testFunnel } from "./graph/graph-test-funnel";
import { ScreenPreview } from "./screen-preview";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  usePathname: () => "/funnels/spring",
}));

const steps = DEFAULT_FUNNEL_DEFINITION.steps;
const goal = steps.find((s) => s.id === "goal") as FunnelStepDef;
const GOAL_HEADING = "What do you most want to improve?";

/** The size jsdom reports for every element: it has no layout, so the box is stubbed. */
const BOX = { width: 400, height: 600 };

/** The stub ResizeObserver's last callback, and how often it was asked to observe and stop. */
const observers = { callback: null as ResizeObserverCallback | null, observe: 0, disconnect: 0 };
let clientWidth = BOX.width;
let clientHeight = BOX.height;

beforeEach(() => {
  clientWidth = BOX.width;
  clientHeight = BOX.height;
  Object.assign(observers, { callback: null, observe: 0, disconnect: 0 });
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockImplementation(() => clientWidth);
  vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockImplementation(() => clientHeight);
  vi.stubGlobal(
    "ResizeObserver",
    class {
      constructor(callback: ResizeObserverCallback) {
        observers.callback = callback;
      }
      observe() {
        observers.observe += 1;
      }
      unobserve() {}
      disconnect() {
        observers.disconnect += 1;
      }
    },
  );
});

/** Asserts the scaled phone takes up exactly the frame at the scale that fits `box`. */
function expectPhoneFits(container: HTMLElement, box: { width: number; height?: number }) {
  const scale = fitScale(box, FRAME_SIZE.phone);
  const el = scaledBox(container);
  expect(parseFloat(el.style.width)).toBeCloseTo(FRAME_SIZE.phone.width * scale);
  expect(parseFloat(el.style.height)).toBeCloseTo(FRAME_SIZE.phone.height * scale);
}

/**
 * Asserts the web window is staged as a 1280 px wide browser, as tall as the box at this scale,
 * and that the scaled window takes up exactly the box.
 */
function expectWebFits(
  container: HTMLElement,
  box: { width: number; height: number },
  scale: number,
) {
  const outer = scaledBox(container);
  const stage = outer.firstElementChild as HTMLElement;
  expect(viewport(container)).toHaveAttribute("data-device", "web");
  expect(stage.style.transform).toBe(`scale(${scale})`);
  expect(stage.style.transformOrigin).toBe("top left");
  expect(parseFloat(stage.style.width)).toBe(1280);
  expect(parseFloat(stage.style.height)).toBeCloseTo(box.height / scale);
  expect(parseFloat(outer.style.width)).toBeCloseTo(box.width);
  expect(parseFloat(outer.style.height)).toBeCloseTo(box.height);
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

/** The scroll container: the element marked with the device it draws. */
function viewport(container: HTMLElement) {
  const el = container.querySelector<HTMLElement>("[data-device]");
  if (!el) throw new Error("no viewport");
  return el;
}

/** The box the scaled phone takes up in the layout: the parent of the scaled stage. */
function scaledBox(container: HTMLElement) {
  const stage = container.querySelector<HTMLElement>("[style*='scale(']");
  if (!stage?.parentElement) throw new Error("no scaled stage");
  return stage.parentElement;
}

describe("ScreenPreview", () => {
  it("draws the selected screen in the chosen device", () => {
    const { container } = render(
      <ScreenPreview slug="spring" steps={steps} step={goal} device="web" fitHeight />,
    );
    const el = viewport(container);
    expect(el).toHaveAttribute("data-device", "web");
    expect(within(container).getByText("/f/spring")).toBeInTheDocument();
    const content = within(container).getByTestId("live-preview");
    expect(content).toHaveAttribute("inert");
    expect(el).toContainElement(content);
    expect(within(content).getByRole("heading", { name: GOAL_HEADING })).toBeInTheDocument();
  });

  it("scales the phone to fit the box's width and height", () => {
    const { container } = render(
      <ScreenPreview slug="spring" steps={steps} step={goal} fitHeight />,
    );
    expect(viewport(container)).toHaveAttribute("data-device", "phone");
    const scale = fitScale(BOX, FRAME_SIZE.phone);
    expect(scale).toBeLessThan(BOX.width / FRAME_SIZE.phone.width);
    const box = scaledBox(container);
    expect(parseFloat(box.style.width)).toBeCloseTo(FRAME_SIZE.phone.width * scale);
    expect(parseFloat(box.style.height)).toBeCloseTo(FRAME_SIZE.phone.height * scale);
  });

  it("fits the phone to the width only by default (the gallery)", () => {
    const { container } = render(<ScreenPreview slug="spring" steps={steps} step={goal} />);
    const scale = fitScale({ width: BOX.width }, FRAME_SIZE.phone);
    const box = scaledBox(container);
    expect(parseFloat(box.style.width)).toBeCloseTo(FRAME_SIZE.phone.width * scale);
    expect(parseFloat(box.style.height)).toBeCloseTo(FRAME_SIZE.phone.height * scale);
  });

  it("draws the web as a 1280 px laptop window scaled down to fill the box", () => {
    clientWidth = 480;
    clientHeight = 700;
    const { container } = render(
      <ScreenPreview slug="spring" steps={steps} step={goal} device="web" fitHeight />,
    );
    expectWebFits(container, { width: 480, height: 700 }, 0.375);
    // The whole window is scaled, browser bar included.
    const stage = scaledBox(container).firstElementChild as HTMLElement;
    expect(stage).toContainElement(within(container).getByTestId("browser-bar"));
  });

  it("draws the web window bigger in a wider box, never above real size", () => {
    clientWidth = 480;
    clientHeight = 700;
    const { container } = render(
      <ScreenPreview slug="spring" steps={steps} step={goal} device="web" fitHeight />,
    );
    clientWidth = 960;
    act(() => observers.callback?.([], {} as ResizeObserver));
    expectWebFits(container, { width: 960, height: 700 }, 0.75);

    clientWidth = 2000;
    act(() => observers.callback?.([], {} as ResizeObserver));
    const stage = scaledBox(container).firstElementChild as HTMLElement;
    expect(stage.style.transform).toBe("scale(1)");
    expect(parseFloat(stage.style.width)).toBe(1280);
    expect(parseFloat(stage.style.height)).toBeCloseTo(700);
  });

  it("draws nothing for the web while its box has no width, then fits once it has one", () => {
    // Below `lg` the panel is display: none, so the box measures 0 wide: no Infinity height.
    clientWidth = 0;
    const { container } = render(
      <ScreenPreview slug="spring" steps={steps} step={goal} device="web" fitHeight />,
    );
    const stage = scaledBox(container).firstElementChild as HTMLElement;
    expect(stage.style.transform).toBe("scale(0)");
    expect(stage.style.height).toBe("0px");
    expect(scaledBox(container).style.height).toBe("0px");

    clientWidth = 480;
    act(() => observers.callback?.([], {} as ResizeObserver));
    expectWebFits(container, { width: 480, height: BOX.height }, 0.375);
  });

  it.each(["phone", "web"] as const)(
    "draws no site header in the %s viewport, as the live funnel hides it",
    (device) => {
      const { container } = render(
        <ScreenPreview slug="spring" steps={steps} step={goal} device={device} fitHeight />,
      );
      expect(viewport(container).querySelector("header")).toBeNull();
      expect(within(viewport(container)).queryByText("Sign up")).toBeNull();
    },
  );

  it("measures the box again when the device switches to the phone", () => {
    const { container, rerender } = render(
      <ScreenPreview slug="spring" steps={steps} step={goal} device="web" fitHeight />,
    );
    clientHeight = 500;
    rerender(<ScreenPreview slug="spring" steps={steps} step={goal} device="phone" fitHeight />);
    expectPhoneFits(container, { width: BOX.width, height: 500 });
    expect(observers.disconnect).toBe(observers.observe - 1);
  });

  it("measures the box again when the device switches to the web", () => {
    const { container, rerender } = render(
      <ScreenPreview slug="spring" steps={steps} step={goal} fitHeight />,
    );
    expectPhoneFits(container, BOX);
    rerender(<ScreenPreview slug="spring" steps={steps} step={goal} device="web" fitHeight />);
    expectWebFits(container, BOX, BOX.width / 1280);
    expect(observers.disconnect).toBe(observers.observe - 1);
  });

  it("re-fits the phone when its box is resized", () => {
    const { container } = render(
      <ScreenPreview slug="spring" steps={steps} step={goal} fitHeight />,
    );
    expectPhoneFits(container, BOX);
    clientHeight = 300;
    act(() => observers.callback?.([], {} as ResizeObserver));
    expectPhoneFits(container, { width: BOX.width, height: 300 });
  });

  it("stops observing the box when it unmounts", () => {
    const { unmount } = render(<ScreenPreview slug="spring" steps={steps} step={goal} fitHeight />);
    expect(observers.disconnect).toBe(0);
    unmount();
    expect(observers.disconnect).toBe(1);
  });
});

describe("ScreenPreview of a graph", () => {
  it("draws a template screen of the graph as its placeholder", () => {
    const { container } = render(
      <ScreenPreview slug="spring" definition={testFunnel()} nodeId="intro" fitHeight />,
    );
    const content = within(container).getByTestId("live-preview");
    expect(content).toHaveAttribute("inert");
    expect(within(content).getByRole("heading", { name: "Let's start" })).toBeInTheDocument();
    expect(within(content).getByTestId("template-placeholder")).toHaveTextContent("Statement");
  });

  it("shows the variant asked for, else the screen's own copy", () => {
    const { container, rerender } = render(
      <ScreenPreview slug="spring" definition={testFunnel()} nodeId="intro" variant="pitch" />,
    );
    const content = () => within(container).getByTestId("live-preview");
    expect(within(content()).getByRole("heading", { name: "Pitch time" })).toBeInTheDocument();
    rerender(
      <ScreenPreview slug="spring" definition={testFunnel()} nodeId="intro" variant={null} />,
    );
    expect(within(content()).getByRole("heading", { name: "Let's start" })).toBeInTheDocument();
  });

  it("draws a block screen as visitors see it, in the funnel's theme", () => {
    const { container } = render(
      <ScreenPreview slug="spring" definition={blockFunnel()} nodeId="kind" fitHeight />,
    );
    const content = within(container).getByTestId("live-preview");
    expect(content).toHaveAttribute("inert");
    expect(within(content).queryByTestId("template-placeholder")).toBeNull();
    expect(within(content).getByRole("heading", { name: "Which one are you?" })).toBeVisible();
    expect(within(content).getByRole("radio", { name: "Introvert" })).toBeInTheDocument();
    const themed = within(content).getByTestId("block-theme");
    expect(themed.style.getPropertyValue("--fb-color-accent")).toBe(TEST_THEME.colors.accent);
  });

  it("draws a block screen in the default theme when the funnel has none", () => {
    const { theme: _theme, ...plain } = blockFunnel();
    void _theme;
    const { container } = render(
      <ScreenPreview slug="spring" definition={plain} nodeId="kind" fitHeight />,
    );
    const themed = within(container).getByTestId("block-theme");
    expect(themed.style.getPropertyValue("--fb-color-accent")).toBe(
      DEFAULT_FUNNEL_THEME.colors.accent,
    );
  });

  it("shows a block screen's variation merged over its blocks; one that changes nothing is the base", () => {
    const def = blockFunnel();
    const { container, rerender } = render(
      <ScreenPreview slug="spring" definition={def} nodeId="hello" variant="warm" />,
    );
    const content = () => within(container).getByTestId("live-preview");
    expect(within(content()).getByRole("heading", { name: "Welcome back" })).toBeInTheDocument();
    const hello = def.nodes.hello;
    if (hello?.template !== "blocks") throw new Error("hello");
    const fresh: FunnelDefinitionV2 = {
      ...def,
      nodes: {
        ...def.nodes,
        hello: { ...hello, variants: [...(hello.variants ?? []), { id: "new", content: {} }] },
      },
    };
    rerender(<ScreenPreview slug="spring" definition={fresh} nodeId="hello" variant="new" />);
    expect(within(content()).getByRole("heading", { name: "Speak up today" })).toBeInTheDocument();
  });

  it("draws nothing for a screen the graph doesn't have", () => {
    const { container } = render(
      <ScreenPreview slug="spring" definition={testFunnel()} nodeId="gone" />,
    );
    expect(within(container).queryByTestId("live-preview")).toBeNull();
  });
});

/** Type-level only, never run: a browser window always fills its box, so it needs `fitHeight`. */
export function webNeedsFitHeight() {
  // @ts-expect-error -- web without fitHeight
  return <ScreenPreview slug="spring" steps={steps} step={goal} device="web" />;
}
