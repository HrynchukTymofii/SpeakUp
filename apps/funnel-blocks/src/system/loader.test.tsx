// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { SystemScreenProps } from "@speakup/funnel-renderer/custom";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LOADER_COPY } from "./copy";
import { LOADER_ASK_AT, LOADER_STEP_MS, Loader, MicroQuestionBody, ReviewMarquee } from "./Loader";
import css from "./loader.module.css";

function session(over: Partial<SystemScreenProps> = {}): SystemScreenProps {
  return {
    answers: {},
    setAnswer: vi.fn(),
    next: vi.fn(),
    sessionId: "session-1",
    onEvent: vi.fn(),
    nodeId: "loader",
    node: { template: "loader_with_questions" } as SystemScreenProps["node"],
    ...over,
  };
}

describe("loader", () => {
  it("runs 1.82s a step and asks at 53%, as v1 does", () => {
    expect(LOADER_STEP_MS).toBe(1820);
    expect(LOADER_ASK_AT).toBe(0.53);
  });

  it("starts with only the first step showing; the others appear in turn", () => {
    const out = renderToStaticMarkup(<Loader {...session()} />);
    expect(out).toContain(LOADER_COPY.steps[0]);
    expect(out).not.toContain(LOADER_COPY.stepNoMoment);
  });
});

describe("loader questions (jsdom)", () => {
  beforeEach(() => {
    vi.useFakeTimers({
      toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval", "performance"],
    });
  });
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  // In slices, so React re-runs the loader's effects (a new step's timer) between them, as a browser
  // would. 200 ms is five of the loader's 40 ms ticks per act(): a step's end can wait up to one
  // slice for the next step's timer, which the waits below leave room for, and the whole run takes
  // ~90 act() calls instead of ~440 (CI timed out at 40 ms slices).
  const SLICE_MS = 200;
  const advance = (ms: number) => {
    for (let left = ms; left > 0; left -= SLICE_MS)
      act(() => {
        vi.advanceTimersByTime(Math.min(SLICE_MS, left));
      });
  };

  // This one plays the whole loader (~13 s of fake time, ~90 renders): about 1.5 s locally but past
  // vitest's 5 s default on shared CI runners, so it gets its own limit.
  const FULL_RUN_TIMEOUT_MS = 20_000;

  it(
    "pauses at LOADER_ASK_AT, stores the picked option under the question's key, then finishes",
    () => {
      const props = session();
      render(<Loader {...props} />);
      const [first, second, third] = LOADER_COPY.questions;

      advance(LOADER_ASK_AT * LOADER_STEP_MS - 100);
      expect(screen.queryByRole("radiogroup")).toBeNull();

      advance(200);
      expect(screen.getByRole("radiogroup", { name: first.q })).toBeTruthy();
      expect(screen.getByText("53%")).toBeTruthy();

      // It waits for the answer: nothing moves on while the sheet is open.
      advance(LOADER_STEP_MS * 3);
      expect(props.next).not.toHaveBeenCalled();

      fireEvent.click(screen.getByRole("radio", { name: first.options[0].label }));
      expect(props.setAnswer).toHaveBeenCalledWith(first.key, first.options[0].value);
      advance(300);
      expect(screen.queryByRole("radiogroup")).toBeNull();

      for (const q of [second, third]) {
        advance(LOADER_STEP_MS * 2);
        fireEvent.click(screen.getByRole("radio", { name: q.options[1].label }));
        expect(props.setAnswer).toHaveBeenCalledWith(q.key, q.options[1].value);
        advance(300);
      }

      advance(LOADER_STEP_MS + 1000);
      expect(props.next).toHaveBeenCalledTimes(1);
      expect(props.next).toHaveBeenCalledWith();
    },
    FULL_RUN_TIMEOUT_MS,
  );

  it("shows an earlier answer as picked when the visitor comes back", () => {
    const [first] = LOADER_COPY.questions;
    render(<Loader {...session({ answers: { [first.key]: first.options[1].value } })} />);
    advance(LOADER_ASK_AT * LOADER_STEP_MS + 100);
    expect(
      screen.getByRole("radio", { name: first.options[1].label }).getAttribute("aria-checked"),
    ).toBe("true");
  });
});

describe("review marquee", () => {
  it("loops the reviews (each twice, for a seamless scroll)", () => {
    const out = renderToStaticMarkup(<ReviewMarquee show />);
    for (const [text] of LOADER_COPY.reviews) expect(out.split(text).length - 1, text).toBe(2);
  });

  it("is hidden where draft reviews must not show (production)", () => {
    expect(renderToStaticMarkup(<ReviewMarquee show={false} />)).toBe("");
  });

  it("gives each review five star boxes and a heading over the marquee", () => {
    const out = renderToStaticMarkup(<ReviewMarquee show />);
    expect(out).toContain(LOADER_COPY.reviewsTitle);
    const cards = LOADER_COPY.reviews.length * 2;
    expect(out.split(`class="${css.starBox}"`).length - 1).toBe(cards * 5);
  });
});

describe("loader question sheet", () => {
  const renderBody = (options: { value: string; label: string }[]) =>
    renderToStaticMarkup(<MicroQuestionBody q="Q?" options={options} onPick={() => {}} />);
  const three = ["Often", "Sometimes", "Rarely"].map((l) => ({ value: l.toLowerCase(), label: l }));
  const two = ["Yes", "No"].map((l) => ({ value: l.toLowerCase(), label: l }));

  it("stacks three answers in a column (the replay question)", () => {
    expect(renderBody(three)).toContain(css.microCol);
  });

  it("gives yes / no answers taller buttons", () => {
    const out = renderBody(two);
    expect(out).toContain(css.microBig);
    expect(out).not.toContain(css.microCol);
  });

  it("heads the sheet with a small grey hint", () => {
    expect(renderBody(two)).toContain(`<span class="${css.microHint}">${LOADER_COPY.quick}</span>`);
  });
});
