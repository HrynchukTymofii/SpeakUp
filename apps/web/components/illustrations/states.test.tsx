// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import type { ComponentType } from "react";
import { describe, expect, it } from "vitest";
import { PathNodeBig } from "./path-node-big";
import { PathNodeCurrent } from "./path-node-current";
import { PathNodeDone } from "./path-node-done";
import { PathNodeLocked } from "./path-node-locked";
import { StreakMilestone } from "./streak-milestone";
import { TryAgain } from "./try-again";
import type { IllustrationProps } from "./types";
import { UnitComplete } from "./unit-complete";

/**
 * The viewBox is part of each picture's contract: the screens size a picture by its width and rely
 * on the shape (square nodes, 4:3 scenes), so replacement art must keep it.
 */
const STATES: [name: string, Picture: ComponentType<IllustrationProps>, viewBox: string][] = [
  ["PathNodeLocked", PathNodeLocked, "0 0 72 72"],
  ["PathNodeCurrent", PathNodeCurrent, "0 0 72 72"],
  ["PathNodeDone", PathNodeDone, "0 0 72 72"],
  ["PathNodeBig", PathNodeBig, "0 0 72 72"],
  ["UnitComplete", UnitComplete, "0 0 160 120"],
  ["StreakMilestone", StreakMilestone, "0 0 120 120"],
  ["TryAgain", TryAgain, "0 0 160 120"],
];

describe.each(STATES)("%s", (_name, Picture, viewBox) => {
  it("renders one svg and is decorative by default", () => {
    const { container } = render(<Picture />);
    const svgs = container.querySelectorAll("svg");
    expect(svgs).toHaveLength(1);
    expect(svgs[0]).toHaveAttribute("aria-hidden", "true");
    expect(svgs[0]).not.toHaveAttribute("role");
    expect(svgs[0]).toHaveAttribute("viewBox", viewBox);
  });

  it("is announced as an image when it gets a label", () => {
    render(<Picture label="Unit complete" />);
    const image = screen.getByRole("img", { name: "Unit complete" });
    expect(image).not.toHaveAttribute("aria-hidden");
  });

  it("takes its width from size, keeps the viewBox's proportions and passes className on", () => {
    const { container } = render(<Picture size={80} className="mx-auto" />);
    const svg = container.querySelector("svg");
    const [, , boxWidth, boxHeight] = viewBox.split(" ").map(Number);
    expect(svg).toHaveAttribute("width", "80");
    expect(svg).toHaveAttribute("height", String((80 * (boxHeight ?? 1)) / (boxWidth ?? 1)));
    expect(svg).toHaveClass("mx-auto");
  });

  it("gives every instance its own gradient ids and does not animate", () => {
    const { container } = render(
      <>
        <Picture />
        <Picture />
      </>,
    );
    const ids = [...container.querySelectorAll("[id]")].map((node) => node.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(container.querySelector("animate, animateTransform, animateMotion, set")).toBeNull();
  });
});
