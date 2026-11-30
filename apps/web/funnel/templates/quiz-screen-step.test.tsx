// @vitest-environment jsdom
import { QUIZ_SCREEN_IDS, type QuizScreenId } from "@speakup/shared";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ORDER } from "@/funnel/quiz/content/quiz";
import { resetQuiz, setAnswer } from "@/funnel/quiz/lib/store";
import { FunnelPreviewContext } from "../preview";
import { useSlideDirection } from "../slide-direction";
import { useFunnelStore } from "../store";
import type { FunnelContext, FunnelStep } from "../types";
import { FunnelScreen } from "./index";

vi.hoisted(() => {
  process.env.NEXT_PUBLIC_API_URL ??= "http://localhost:4000";
});
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }) }));

const ctx: FunnelContext = { answers: {}, questionAnswers: {}, topIssues: [] };
const node = (screenId: QuizScreenId): FunnelStep => ({
  id: screenId.toLowerCase(),
  template: "quiz_screen",
  content: { screen: screenId },
});

beforeEach(() => {
  resetQuiz();
  useFunnelStore.setState({ completed: [] });
  useSlideDirection.getState().set("forward");
});
afterEach(() => vi.useRealTimers());

describe("quiz_screen", () => {
  it("covers the quiz from the opener to the dated goals, in its order", () => {
    expect([...QUIZ_SCREEN_IDS]).toEqual(ORDER);
  });

  it.each(QUIZ_SCREEN_IDS)("draws %s in the editor's preview, touching nothing", (id) => {
    const onNext = vi.fn();
    const { container } = render(
      <FunnelPreviewContext.Provider value={true}>
        <FunnelScreen step={node(id)} ctx={ctx} onNext={onNext} />
      </FunnelPreviewContext.Provider>,
    );
    // The quiz's own look, scoped to its wrapper.
    expect(container.querySelector(".uq")?.textContent).not.toBe("");
    expect(onNext).not.toHaveBeenCalled();
    expect(useFunnelStore.getState().completed).toEqual([]);
  });

  it("marks the screen done and goes on when the visitor picks an answer", () => {
    vi.useFakeTimers();
    const onNext = vi.fn();
    render(<FunnelScreen step={node("Q2")} ctx={ctx} onNext={onNext} />);
    fireEvent.click(screen.getByRole("radio", { name: "25–34" }));
    act(() => vi.runAllTimers());
    expect(useFunnelStore.getState().completed).toEqual(["q2"]);
    expect(onNext).toHaveBeenCalledTimes(1);
  });

  it("passes straight on through a screen the answers skip", () => {
    // A native speaker isn't asked which language they speak.
    setAnswer("Q6", "yes");
    const onNext = vi.fn();
    const { container } = render(<FunnelScreen step={node("Q6a")} ctx={ctx} onNext={onNext} />);
    expect(container.querySelector(".uq")).toBeNull();
    expect(useFunnelStore.getState().completed).toEqual(["q6a"]);
    expect(onNext).toHaveBeenCalledTimes(1);
  });

  it("passes straight back through a skipped screen when the visitor goes back", () => {
    setAnswer("Q6", "yes");
    useSlideDirection.getState().set("back");
    const back = vi.spyOn(window.history, "back").mockImplementation(() => {});
    const onNext = vi.fn();
    render(<FunnelScreen step={node("Q6a")} ctx={ctx} onNext={onNext} />);
    expect(back).toHaveBeenCalledTimes(1);
    expect(onNext).not.toHaveBeenCalled();
  });
});
