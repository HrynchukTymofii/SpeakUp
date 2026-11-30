// @vitest-environment jsdom
import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { FunnelContext, FunnelStep } from "../types";
import { FunnelScreen } from "./index";

vi.hoisted(() => {
  process.env.NEXT_PUBLIC_API_URL ??= "http://localhost:4000";
});
vi.mock("../analytics", () => ({ track: vi.fn() }));

afterEach(() => {
  vi.useRealTimers();
});

const show = (content: object, questionAnswers: FunnelContext["questionAnswers"] = {}) => {
  const onNext = vi.fn();
  const step = { id: "r", template: "reflection", content } as FunnelStep;
  const view = render(
    <FunnelScreen
      step={step}
      ctx={{ answers: {}, questionAnswers, topIssues: [], labels: { age: { "25-34": "25–34" } } }}
      onNext={onNext}
    />,
  );
  return { ...view, onNext };
};

describe("reflection", () => {
  it("turns the whole page its tone while it's shown", () => {
    const { unmount } = show({ tone: "navy", heading: "Same words. Different result." });
    expect(document.documentElement.dataset.funnelTone).toBe("navy");
    unmount();
    expect(document.documentElement.dataset.funnelTone).toBeUndefined();
  });

  it("fills answers and the counter into the copy, and moves on", () => {
    const { onNext } = show(
      {
        heading: "{{count}} times a year at {{q:age}}",
        counter: { answer: "quiet", values: { "4-10": 7 }, times: 12 },
        source: "Schroeder & Epley, 2015",
      },
      { quiet: "4-10", age: "25-34" },
    );
    expect(screen.getByRole("heading", { name: "84 times a year at 25–34" })).toBeVisible();
    expect(screen.getByText("Schroeder & Epley, 2015")).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    expect(onNext).toHaveBeenCalledWith();
  });

  it("changing lines take turns, and Continue shows after the last", () => {
    vi.useFakeTimers();
    show({ lines: ["Louder wins the moment.", "Calm and clear wins the room."] });
    expect(screen.getByRole("heading", { name: "Louder wins the moment." })).toBeVisible();
    expect(screen.queryByRole("button", { name: "Continue" })).toBeNull();
    act(() => vi.advanceTimersByTime(1600));
    expect(screen.getByRole("heading", { name: "Calm and clear wins the room." })).toBeVisible();
    expect(screen.getByRole("button", { name: "Continue" })).toBeVisible();
  });

  it("draws the two compare cards", () => {
    show({
      heading: "You've never really heard your own voice.",
      compare: [{ title: "What you hear", body: "Deeper, fuller" }, { title: "What they hear" }],
    });
    expect(screen.getByText("What you hear")).toBeVisible();
    expect(screen.getByText("What they hear")).toBeVisible();
  });
});
