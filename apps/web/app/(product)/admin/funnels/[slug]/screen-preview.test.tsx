// @vitest-environment jsdom
import { DEFAULT_FUNNEL_DEFINITION, type FunnelStepDef } from "@speakup/shared";
import { render, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FRAME_SIZE } from "./device-frame";
import { fitScale } from "./fit-scale";
import { ScreenPreview } from "./screen-preview";

vi.hoisted(() => {
  process.env.NEXT_PUBLIC_API_URL ??= "http://localhost:4000";
});
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  usePathname: () => "/admin/funnels/spring",
}));

const steps = DEFAULT_FUNNEL_DEFINITION.steps;
const goal = steps.find((s) => s.id === "goal") as FunnelStepDef;
const GOAL_HEADING = "What do you most want to improve?";

/** The size jsdom reports for every element: it has no layout, so the box is stubbed. */
const BOX = { width: 400, height: 600 };

beforeEach(() => {
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(BOX.width);
  vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(BOX.height);
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
});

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

  it("draws the web at real size, not scaled", () => {
    const { container } = render(
      <ScreenPreview slug="spring" steps={steps} step={goal} device="web" fitHeight />,
    );
    expect(container.querySelector("[style*='scale(']")).toBeNull();
    expect(container.querySelector("[style*='transform']")).toBeNull();
  });

  it.each(["phone", "web"] as const)(
    "keeps the visitor header sticky at the top of the %s viewport",
    (device) => {
      const { container } = render(
        <ScreenPreview slug="spring" steps={steps} step={goal} device={device} fitHeight />,
      );
      const header = viewport(container).firstElementChild as HTMLElement;
      expect(header.className).toMatch(/\bsticky\b/);
      expect(header.className).toMatch(/\btop-0\b/);
      expect(header).toHaveAttribute("inert");
      expect(within(header).getByText("Sign up")).toBeInTheDocument();
    },
  );
});
