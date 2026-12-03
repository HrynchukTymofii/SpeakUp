// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { UNIT_ILLUSTRATION } from "./units";

const UNITS = [1, 2, 3, 4, 5, 6, 7, 8];

describe("unit illustrations", () => {
  it("every unit 1..8 has an illustration that renders one svg", () => {
    expect(
      Object.keys(UNIT_ILLUSTRATION)
        .map(Number)
        .sort((a, b) => a - b),
    ).toEqual(UNITS);

    for (const unit of UNITS) {
      const Illustration = UNIT_ILLUSTRATION[unit];
      if (!Illustration) throw new Error(`unit ${unit} has no illustration`);
      const { container, unmount } = render(<Illustration size={64} className="mx-auto" />);
      const svgs = container.querySelectorAll("svg");
      expect(svgs, `unit ${unit}`).toHaveLength(1);
      // The swap contract: same canvas for every picture, sized by the caller.
      expect(svgs[0]).toHaveAttribute("viewBox", "0 0 120 120");
      expect(svgs[0]).toHaveAttribute("width", "64");
      expect(svgs[0]).toHaveClass("mx-auto");
      unmount();
    }
  });

  it("decorative by default, announced when labelled", () => {
    for (const unit of UNITS) {
      const Illustration = UNIT_ILLUSTRATION[unit];
      if (!Illustration) throw new Error(`unit ${unit} has no illustration`);

      const plain = render(<Illustration />);
      const svg = plain.container.querySelector("svg");
      expect(svg, `unit ${unit}`).toHaveAttribute("aria-hidden", "true");
      expect(svg, `unit ${unit}`).not.toHaveAttribute("role");
      plain.unmount();

      const labelled = render(<Illustration label={`Unit ${unit} picture`} />);
      expect(screen.getByRole("img", { name: `Unit ${unit} picture` })).toBeInTheDocument();
      labelled.unmount();
    }
  });

  it("gives every instance its own gradient ids, so two pictures on a page don't clash", () => {
    for (const unit of UNITS) {
      const Illustration = UNIT_ILLUSTRATION[unit];
      if (!Illustration) throw new Error(`unit ${unit} has no illustration`);
      const { container, unmount } = render(
        <>
          <Illustration />
          <Illustration />
        </>,
      );
      const ids = [...container.querySelectorAll("[id]")].map((el) => el.id);
      expect(new Set(ids).size, `unit ${unit}`).toBe(ids.length);
      unmount();
    }
  });
});
