// @vitest-environment jsdom
import { render, screen, within } from "@testing-library/react";
import type { PathNodeView, PathUnitView } from "@speakup/shared";
import { describe, expect, it } from "vitest";
import { ContinueBar } from "./continue-bar";
import { PathNode } from "./path-node";
import { PathTopBar } from "./path-top-bar";
import { UnitSection } from "./unit-section";

function node(over: Partial<PathNodeView> = {}): PathNodeView {
  return {
    slug: "find-your-pace",
    title: "Find your pace",
    kind: "new_skill",
    minutes: 4,
    state: "current",
    unit: 1,
    position: 3,
    ...over,
  };
}

const done = node({ slug: "breathe-low", title: "Breathe low", state: "done", position: 1 });
const current = node();
const locked = node({ slug: "steady-start", title: "Steady start", state: "locked", position: 4 });
const big = node({
  slug: "big-introduce-yourself",
  title: "Introduce yourself",
  kind: "big",
  state: "locked",
  position: 6,
  minutes: 5,
});

/** Unit 1 with two lessons done, the third up next and the rest locked. */
const unit: PathUnitView = {
  number: 1,
  name: "Your baseline",
  title: "Unit 1 · Your baseline",
  open: true,
  passed: false,
  doneCount: 2,
  total: 6,
  nodes: [
    done,
    node({ slug: "warm-up-your-voice", title: "Warm up your voice", state: "done", position: 2 }),
    current,
    locked,
    node({ slug: "first-hello", title: "First hello", state: "locked", position: 5 }),
    big,
  ],
};

describe("PathNode", () => {
  it("done, current and locked nodes have the right accessible names; a locked node is not a link", () => {
    const { container } = render(
      <>
        <PathNode node={done} />
        <PathNode node={current} />
        <PathNode node={locked} />
      </>,
    );

    expect(screen.getByRole("link", { name: "1. Breathe low (done)" })).toHaveAttribute(
      "href",
      "/app/lessons/breathe-low",
    );
    // The visible "Start" label leads the name, so "click Start" works with voice control.
    expect(
      screen.getByRole("link", { name: "Start, 3. Find your pace (up next)" }),
    ).toHaveAttribute("href", "/app/lessons/find-your-pace");

    expect(screen.getAllByRole("link")).toHaveLength(2);
    const lockedNode = screen.getByText("4. Steady start (locked)").closest("[aria-disabled]");
    expect(lockedNode).toHaveAttribute("aria-disabled", "true");
    expect(lockedNode?.closest("a")).toBeNull();
    // Each node draws exactly one button face.
    expect(container.querySelectorAll('svg[viewBox="0 0 72 72"]')).toHaveLength(3);
  });

  it("the current node shows Start and the mascot", () => {
    const { container, rerender } = render(<PathNode node={current} />);
    expect(screen.getByText("Start")).toBeVisible();
    expect(screen.getByText("4 min")).toBeInTheDocument();
    expect(container.querySelectorAll("svg.mascot")).toHaveLength(1);
    // The screen scrolls to this node when it opens.
    expect(container.querySelector("#path-current")).not.toBeNull();

    rerender(<PathNode node={done} />);
    expect(screen.queryByText("Start")).toBeNull();
    expect(container.querySelector("svg.mascot")).toBeNull();
    expect(container.querySelector("#path-current")).toBeNull();
  });

  it("the big node is labelled Big exercise", () => {
    const { rerender } = render(<PathNode node={big} />);
    expect(screen.getByText("Big exercise: Introduce yourself (locked)")).toBeInTheDocument();
    expect(screen.queryByRole("link")).toBeNull();

    rerender(<PathNode node={{ ...big, state: "current" }} />);
    expect(
      screen.getByRole("link", { name: "Start, Big exercise: Introduce yourself (up next)" }),
    ).toHaveAttribute("href", "/app/lessons/big-introduce-yourself");

    rerender(<PathNode node={{ ...big, state: "done" }} />);
    expect(
      screen.getByRole("link", { name: "Big exercise: Introduce yourself (done)" }),
    ).toBeInTheDocument();
  });

  it("a pro current node offers the upgrade", () => {
    const pro = node({ slug: "cut-the-filler", title: "Cut the filler", state: "pro", unit: 2 });
    const { container } = render(
      <>
        <PathNode node={{ ...pro, position: 1 }} />
        <ContinueBar current={pro} />
      </>,
    );

    expect(screen.getByRole("link", { name: "1. Cut the filler (locked, Pro)" })).toHaveAttribute(
      "href",
      "/pricing",
    );
    // A locked lesson is not "Start", and the mascot waits for a lesson you can do.
    expect(screen.queryByText("Start")).toBeNull();
    expect(container.querySelector("svg.mascot")).toBeNull();

    const upgrade = screen.getByRole("link", { name: "Unlock Unit 2 with Pro" });
    expect(upgrade).toHaveAttribute("href", "/pricing");
    expect(upgrade).toHaveClass("btn", "btn-peach");
  });
});

describe("UnitSection", () => {
  it("shows the unit's number, name, progress and its six nodes in order", () => {
    render(<UnitSection unit={unit} />);

    const section = screen.getByRole("region", { name: "Unit 1 · Your baseline" });
    expect(within(section).getByRole("heading", { level: 2 })).toHaveTextContent(
      "Unit 1Your baseline",
    );
    expect(within(section).getByText("2 of 6")).toBeInTheDocument();

    const items = within(section).getAllByRole("listitem");
    expect(items).toHaveLength(6);
    expect(items[2]).toHaveTextContent("Find your pace");
    expect(items[5]).toHaveTextContent("Big exercise");
  });

  it("keeps every zig-zag offset within 80 px, so the path fits a 375 px screen", () => {
    for (const number of [1, 2]) {
      const { unmount } = render(<UnitSection unit={{ ...unit, number }} />);
      for (const item of screen.getAllByRole("listitem")) {
        const offset = Number(/translateX\((-?\d+)px\)/.exec(item.style.transform)?.[1] ?? 0);
        expect(Math.abs(offset)).toBeLessThanOrEqual(80);
      }
      unmount();
    }
  });

  it("says how a unit that is not open yet opens", () => {
    const closed: PathUnitView = {
      ...unit,
      number: 2,
      name: "Fillers into pauses",
      title: "Unit 2 · Fillers into pauses",
      open: false,
      doneCount: 0,
      nodes: unit.nodes.map((n) => ({ ...n, unit: 2, state: "locked" })),
    };
    render(<UnitSection unit={closed} />);
    expect(screen.getByText("Pass the Unit 1 big exercise to open it.")).toBeInTheDocument();
    expect(screen.queryByRole("link")).toBeNull();
  });
});

describe("PathTopBar", () => {
  it("the top bar announces streak and minutes", () => {
    render(<PathTopBar streakDays={3} minutes={6} goalMinutes={10} />);
    const link = screen.getByRole("link", {
      name: "3 day streak. 6 of 10 minutes today. Change your daily goal",
    });
    expect(link).toHaveAttribute("href", "/app/profile#daily-goal");
    expect(within(link).getByText("6 / 10 min")).toBeInTheDocument();
  });

  it("says when today's goal is met, and never shows more than a full bar", () => {
    const { container } = render(<PathTopBar streakDays={1} minutes={14} goalMinutes={10} />);
    expect(
      screen.getByRole("link", {
        name: "1 day streak. 14 of 10 minutes today, goal met. Change your daily goal",
      }),
    ).toBeInTheDocument();
    expect(container.querySelector("[data-progress]")).toHaveStyle({ width: "100%" });
  });
});

describe("ContinueBar", () => {
  it("the continue bar reads Continue: Find your pace, 4 min and links to the lesson", () => {
    render(<ContinueBar current={current} />);
    const link = screen.getByRole("link", { name: "Continue: Find your pace, 4 min" });
    expect(link).toHaveAttribute("href", "/app/lessons/find-your-pace");
    expect(link).toHaveClass("btn", "btn-primary");
  });

  it("offers free practice when the path is finished", () => {
    render(<ContinueBar current={null} />);
    expect(screen.getByRole("link", { name: "Practice a topic" })).toHaveAttribute(
      "href",
      "/app/practice",
    );
  });
});
