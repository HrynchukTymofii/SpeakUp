// @vitest-environment jsdom
import { FUNNEL_OPTIONS, type FunnelTemplateContent } from "@speakup/shared";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { track } from "../analytics";
import { FUNNEL_STEPS } from "../config";
import { FunnelStillContext } from "../preview";
import { useFunnelStore } from "../store";
import type { FunnelContext, FunnelStep } from "../types";
import { FunnelScreen } from "./index";
import { lineProgress } from "./loader-step";

/**
 * Characterization tests for the step components: each renders through the public contract
 * (`step`, `ctx`, `onNext`) with the real config entries, so the wording and payloads users see
 * stay the same while the funnel definition moves from code to data.
 */

// `lib/env` validates the public env at import; the steps only need a valid API URL to load.
vi.hoisted(() => {
  process.env.NEXT_PUBLIC_API_URL ??= "http://localhost:4000";
});

vi.mock("../analytics", () => ({ track: vi.fn() }));

afterEach(() => vi.clearAllMocks());

function stepById(id: string): FunnelStep {
  const found = FUNNEL_STEPS.find((s) => s.id === id);
  if (!found) throw new Error(`no step ${id}`);
  return found;
}

function renderStep(id: string, ctx: Partial<FunnelContext> = {}) {
  const step = stepById(id);
  const onNext = vi.fn();
  const view = render(
    <FunnelScreen
      step={step}
      ctx={{ answers: {}, questionAnswers: {}, topIssues: [], ...ctx }}
      onNext={onNext}
    />,
  );
  return { ...view, onNext };
}

describe("reflection steps", () => {
  it("reflection-1 shows the goal's wording, and the default without a goal", () => {
    const withGoal = renderStep("reflection-1", { answers: { goal: "job-interviews" } });
    expect(
      screen.getByRole("heading", {
        name: "Interviews reward clear, structured answers more than perfect English.",
      }),
    ).toBeInTheDocument();
    expect(
      screen.getByText("That’s a trainable skill — and we’ll start training it today."),
    ).toBeInTheDocument();
    withGoal.unmount();

    renderStep("reflection-1");
    expect(
      screen.getByRole("heading", {
        name: "Speaking with confidence is a skill, not a personality trait.",
      }),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Like any skill, it gets better with focused practice."),
    ).toBeInTheDocument();
  });

  it("reflection-2 follows the first selected symptom", async () => {
    const { onNext } = renderStep("reflection-2", {
      answers: { symptoms: ["too-fast", "fillers"] },
    });
    expect(
      screen.getByRole("heading", { name: "Speeding up is a nerves habit, not a skill gap." }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        "Your first exercise will measure your pace, so we can work from real numbers.",
      ),
    ).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Continue" }));
    expect(onNext).toHaveBeenCalledWith();
  });
});

describe("single choice steps", () => {
  it("focus offers the top 2 issues + Overall confidence, in order", async () => {
    const { onNext } = renderStep("focus", { topIssues: ["fillers", "pace", "pauses"] });
    expect(
      screen.getByRole("heading", { name: "What should we work on first?" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Based on your speaking check.")).toBeInTheDocument();
    expect(screen.getAllByRole("button").map((b) => b.textContent)).toEqual([
      "Filler words",
      "Pace",
      "Overall confidence",
    ]);

    await userEvent.click(screen.getByRole("button", { name: "Filler words" }));
    expect(onNext).toHaveBeenCalledExactlyOnceWith({ focus: "fillers" });
    expect(track).toHaveBeenCalledExactlyOnceWith("funnel_answer", {
      step: "focus",
      value: "fillers",
    });
  });

  it("goal step renders every FUNNEL_OPTIONS.goal label as a button, title and no subtitle", () => {
    renderStep("goal");
    const heading = screen.getByRole("heading", { name: "What do you most want to improve?" });
    // StepHeading renders the subtitle as a <p> next to the title only when one is configured.
    expect(heading.parentElement?.querySelector("p")).toBeNull();
    expect(screen.getAllByRole("button").map((b) => b.textContent)).toEqual(
      FUNNEL_OPTIONS.goal.map((o) => o.label),
    );
  });
});

describe("multi choice steps", () => {
  it('situations (multi) shows title + "Choose all that apply." and Continue sends the picked array', async () => {
    const { onNext } = renderStep("situations");
    expect(
      screen.getByRole("heading", { name: "When do you feel least confident speaking?" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Choose all that apply.")).toBeInTheDocument();
    const continueButton = screen.getByRole("button", { name: "Continue" });
    expect(continueButton).toBeDisabled();

    await userEvent.click(screen.getByRole("button", { name: "In meetings" }));
    await userEvent.click(screen.getByRole("button", { name: "Small talk with strangers" }));
    await userEvent.click(continueButton);

    expect(onNext).toHaveBeenCalledExactlyOnceWith({ situations: ["meetings", "small-talk"] });
    expect(track).toHaveBeenCalledExactlyOnceWith("funnel_answer", {
      step: "situations",
      value: ["meetings", "small-talk"],
    });
  });
});

describe("self-rating slider", () => {
  it("self-rating slider keeps its keyboard/aria contract and uses the 44 px range style", async () => {
    const { onNext } = renderStep("self-rating");
    const slider = screen.getByRole("slider", {
      name: "How would you rate your speaking confidence today?",
    });
    expect(slider).toHaveAttribute("type", "range");
    expect(slider).toHaveAttribute("min", "1");
    expect(slider).toHaveAttribute("max", "5");
    expect(slider).toHaveAttribute("step", "1");
    expect(slider).toHaveAttribute("aria-valuetext", "3 out of 5");
    // `.range` (globals.css) gives the 44 px touch target and the large thumb; the old
    // `h-2` made the whole input 8 px tall.
    expect(slider).toHaveClass("range");
    expect(slider).not.toHaveClass("h-2");
    // WebKit paints the filled part of the track from --range-fill: (value - 1) / 4 of the width.
    expect(slider.style.getPropertyValue("--range-fill")).toBe("50%");

    // user-event can't step a native range with arrow keys in jsdom (no slider default action),
    // so set the value the way the browser reports it after a key press or drag.
    fireEvent.change(slider, { target: { value: "5" } });
    expect(slider).toHaveAttribute("aria-valuetext", "5 out of 5");
    expect(slider.style.getPropertyValue("--range-fill")).toBe("100%");

    await userEvent.click(screen.getByRole("button", { name: /continue/i }));
    expect(onNext).toHaveBeenCalledWith({ "self-rating": 5 });
  });
});

describe("configured content", () => {
  it("self-rating, mini-lesson and plan-loader show their configured titles and labels", () => {
    const rating = renderStep("self-rating");
    expect(
      screen.getByRole("heading", { name: "How would you rate your speaking confidence today?" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("slider", { name: "How would you rate your speaking confidence today?" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Not confident")).toBeInTheDocument();
    expect(screen.getByText("Very confident")).toBeInTheDocument();
    rating.unmount();

    const lesson = renderStep("mini-lesson");
    expect(
      screen.getByRole("heading", { name: "How we’ll measure your speaking" }),
    ).toBeInTheDocument();
    expect(screen.getAllByRole("listitem").map((li) => li.textContent)).toEqual([
      "Pace and pauses — how fast you speak, and where you stop or hesitate",
      "Your voice — whether pitch and volume move, or stay flat",
      "Filler words and wording — “um”, “like”, “I think”, repeated phrases",
    ]);
    expect(screen.getByRole("button", { name: "Continue in 10s" })).toBeDisabled();
    lesson.unmount();

    renderStep("plan-loader");
    expect(
      screen.getByRole("heading", { name: "Building your personal plan" }),
    ).toBeInTheDocument();
    expect(screen.getAllByRole("listitem").map((li) => li.textContent)).toEqual([
      "Analyzing your recording",
      "Matching lessons to your goal",
      "Setting your daily practice",
    ]);
  });
});

/** Renders a hand-built step (not from FUNNEL_STEPS), so templates can be tested in isolation. */
function renderDef(step: FunnelStep, ctx: Partial<FunnelContext> = {}) {
  const onNext = vi.fn();
  const view = render(
    <FunnelScreen
      step={step}
      ctx={{ answers: {}, questionAnswers: {}, topIssues: [], ...ctx }}
      onNext={onNext}
    />,
  );
  return { ...view, onNext };
}

describe("{{answer:…}} placeholders in configured copy", () => {
  const timeStep: FunnelStep = {
    id: "time",
    template: "single_choice",
    content: {
      question: { key: "time", savesTo: { field: "time" } },
      heading: "Practice for {{answer:goal|your goal}}?",
      options: [{ id: "5", value: "5", label: "5 minutes" }],
    },
  };

  it("single choice title shows the goal's label, or the fallback without a goal", () => {
    const withGoal = renderDef(timeStep, { answers: { goal: "job-interviews" } });
    expect(
      screen.getByRole("heading", { name: "Practice for Job interviews?" }),
    ).toBeInTheDocument();
    withGoal.unmount();

    renderDef(timeStep);
    expect(screen.getByRole("heading", { name: "Practice for your goal?" })).toBeInTheDocument();
  });

  it("reflection with inline content fills the title and the body", () => {
    renderDef(
      {
        id: "reflect",
        template: "statement",
        content: {
          heading: "Ready for {{answer:goal|anything}}",
          body: "You rated yourself {{answer:self-rating|unrated}}.",
        },
      },
      { answers: { goal: "pitching", "self-rating": 3 } },
    );
    expect(
      screen.getByRole("heading", {
        name: "Ready for Pitching (investors, clients, demo day)",
      }),
    ).toBeInTheDocument();
    expect(screen.getByText("You rated yourself 3.")).toBeInTheDocument();
  });

  it("loader fills its title and checklist items", () => {
    renderDef(
      {
        id: "loader",
        template: "loader_with_questions",
        content: {
          heading: "Planning for {{answer:goal|you}}",
          checklist: ["Lessons for {{answer:goal|your goal}}"],
          durationMs: 60_000,
          questions: [],
        },
      },
      { answers: { goal: "meetings" } },
    );
    expect(
      screen.getByRole("heading", { name: "Planning for Meetings & calls at work" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("listitem")).toHaveTextContent("Lessons for Meetings & calls at work");
  });
});

describe("loader questions", () => {
  // jsdom's rAF timestamps don't share performance.now()'s origin (browsers' do), which would
  // send the loader's progress negative; drive frames from performance.now() instead.
  beforeEach(() => {
    vi.stubGlobal("requestAnimationFrame", (cb: FrameRequestCallback) =>
      window.setTimeout(() => cb(performance.now()), 16),
    );
    vi.stubGlobal("cancelAnimationFrame", (id: number) => window.clearTimeout(id));
  });
  afterEach(() => vi.unstubAllGlobals());

  it("fills {{q:…}} placeholders in its copy: the answer's label, else the fallback, never the raw text", () => {
    renderDef(
      {
        id: "loader",
        template: "loader_with_questions",
        content: {
          heading: "Building your plan for {{q:main-goal|you}}",
          checklist: [
            "Picking practice for {{q:main-goal|your goal}}",
            "Planning {{q:moment|ahead}}",
          ],
          durationMs: 9000,
          fact: "Built around {{q:main-goal|your goal}}.",
          questions: [],
        },
      },
      {
        questionAnswers: { "main-goal": "interviews" },
        labels: { "main-goal": { interviews: "Job interviews" } },
      },
    );
    expect(screen.getByText("Picking practice for Job interviews")).toBeInTheDocument();
    expect(screen.getByText("Planning ahead")).toBeInTheDocument();
    expect(screen.getByText("Built around Job interviews.")).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: "Building your plan for Job interviews" }),
    ).toBeInTheDocument();
    expect(document.body.textContent).not.toContain("{{");
  });

  it("a question's title sees the answer given to an earlier question in the same loader", async () => {
    renderDef({
      id: "loader",
      template: "loader_with_questions",
      content: {
        heading: "Building your plan",
        checklist: [],
        durationMs: 200,
        questions: [
          {
            atPct: 1,
            question: { key: "practice-now", savesTo: { field: "practice-now" } },
            heading: "Practice right after this?",
          },
          {
            atPct: 2,
            question: { key: "reminders", savesTo: { field: "reminders" } },
            heading: "You said {{answer:practice-now|nothing}}. Want reminders?",
          },
        ],
      },
    });
    await userEvent.click(
      within(await screen.findByRole("dialog", { name: "Practice right after this?" })).getByRole(
        "button",
        { name: "Yes" },
      ),
    );
    expect(
      await screen.findByRole("dialog", { name: "You said Yes. Want reminders?" }),
    ).toBeInTheDocument();
  });

  it("outside the editor preview, finishes once: marks the step done and moves on", async () => {
    useFunnelStore.setState({ completed: [] });
    const { onNext } = renderDef({
      id: "loader",
      template: "loader_with_questions",
      content: { heading: "Building your plan", checklist: [], durationMs: 100, questions: [] },
    });
    await waitFor(() => expect(onNext).toHaveBeenCalledTimes(1));
    expect(useFunnelStore.getState().completed).toContain("loader");
  });

  it("keeps the question sheet's buttons above the home indicator", async () => {
    renderDef({
      id: "loader",
      template: "loader_with_questions",
      content: {
        heading: "Building your plan",
        checklist: [],
        durationMs: 200,
        questions: [
          {
            atPct: 1,
            question: { key: "practice-now", savesTo: { field: "practice-now" } },
            heading: "Practice right after this?",
          },
        ],
      },
    });
    const sheet = await screen.findByRole("dialog", { name: "Practice right after this?" });
    expect(sheet.className).toContain("env(safe-area-inset-bottom)");
  });
});

describe("look slots", () => {
  it("draws a content's image (and nothing without one) above the heading", () => {
    const pick = (extra: object): FunnelStep => ({
      id: "pick",
      template: "single_choice",
      content: {
        heading: "Pick one",
        question: { key: "pick" },
        options: [{ id: "a", value: "a", label: "A" }],
        ...extra,
      },
    });
    const plain = renderDef(pick({}));
    expect(screen.queryByRole("img")).not.toBeInTheDocument();
    plain.unmount();

    renderDef(pick({ image: { src: "/funnel/stage.webp", alt: "An empty stage" } }));
    expect(screen.getByRole("img", { name: "An empty stage" })).toHaveAttribute(
      "src",
      "/funnel/stage.webp",
    );
  });
});

describe("answer drawers", () => {
  const quote: FunnelStep = {
    id: "write-vs-talk",
    template: "single_choice",
    content: {
      question: { key: "write-vs-talk" },
      heading: "I sound smarter when I write than when I talk.",
      options: [
        {
          id: "me",
          value: "me",
          label: "That's me",
          reaction: {
            heading: "You're not alone.",
            body: "It's a speaking skill, and it can be trained.",
          },
        },
        { id: "not", value: "not", label: "Not really" },
      ],
    },
  };

  it("opens the option's drawer and moves on only from it", async () => {
    const { onNext } = renderDef(quote);
    await userEvent.click(screen.getByRole("button", { name: "That's me" }));
    const drawer = screen.getByRole("dialog", { name: "You're not alone." });
    expect(within(drawer).getByText("It's a speaking skill, and it can be trained.")).toBeVisible();
    expect(onNext).not.toHaveBeenCalled();
    await userEvent.click(within(drawer).getByRole("button", { name: "Continue" }));
    expect(onNext).toHaveBeenCalledWith({ "write-vs-talk": "me" });
  });

  it("an option without a drawer moves on at once", async () => {
    const { onNext } = renderDef(quote);
    await userEvent.click(screen.getByRole("button", { name: "Not really" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(onNext).toHaveBeenCalledWith({ "write-vs-talk": "not" });
  });
});

describe("Unmuted v1 question looks", () => {
  it("fills {{q:…}} placeholders in a question's heading, subtitle and drawer", async () => {
    renderDef(
      {
        id: "talked-over",
        template: "single_choice",
        content: {
          heading: "For {{q:main-goal|your goal}}",
          subtitle: "About {{q:main-goal|it}}",
          question: { key: "talked-over" },
          options: [
            {
              id: "stop",
              value: "stop",
              label: "I stop talking",
              reaction: { body: "It's in your {{q:main-goal|goal}} plan." },
            },
          ],
        },
      },
      {
        questionAnswers: { "main-goal": "interviews" },
        labels: { "main-goal": { interviews: "Job interviews" } },
      },
    );
    expect(screen.getByRole("heading", { name: "For Job interviews" })).toBeInTheDocument();
    expect(screen.getByText("About Job interviews")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "I stop talking" }));
    expect(screen.getByText("It's in your Job interviews plan.")).toBeInTheDocument();
  });

  it("photo cards in a grid, with hints, move on at a tap", async () => {
    const { onNext } = renderDef({
      id: "gender",
      template: "single_choice",
      content: {
        heading: "You're smarter than you sound.",
        layout: "grid",
        question: { key: "gender" },
        options: [
          {
            id: "man",
            value: "man",
            label: "Man",
            image: { src: "/funnel/man.png", alt: "A man" },
          },
          { id: "woman", value: "woman", label: "Woman", hint: "Photo soon" },
        ],
      },
    });
    expect(screen.getByRole("img", { name: "A man" })).toBeInTheDocument();
    expect(screen.getByText("Photo soon")).toBeVisible();
    await userEvent.click(screen.getByRole("button", { name: /Man/ }));
    expect(onNext).toHaveBeenCalledWith({ gender: "man" });
  });

  it.each(["single_choice_bottom", "multi_choice_bottom"] as const)(
    "%s puts the options in the lower part of the screen, in thumb reach (spec §1 rule 1)",
    (template) => {
      const { container } = renderDef({
        id: "repeat",
        template,
        content: {
          heading: "Is this you?",
          // Only a single choice has a quote card.
          ...(template === "single_choice_bottom" && { quote: "People ask me to repeat myself." }),
          question: { key: "repeat" },
          options: [
            { id: "yes", value: "yes", label: "Yes" },
            { id: "no", value: "no", label: "No" },
          ],
        },
      } as FunnelStep);
      // The screen fills the column, and the options' group is pushed down to its bottom.
      expect(container.firstElementChild).toHaveClass("flex-1", "flex-col");
      const options = screen.getByRole("button", { name: "Yes" }).parentElement;
      const bottom = options?.closest(".mt-auto");
      expect(bottom).not.toBeNull();
      expect(bottom).not.toContainElement(screen.getByRole("heading", { name: "Is this you?" }));
      const quote = screen.queryByRole("blockquote");
      if (quote) expect(bottom).not.toContainElement(quote);
    },
  );

  it.each(["single_choice", "multi_choice"] as const)(
    "%s keeps the options right under the question",
    (template) => {
      renderDef({
        id: "repeat",
        template,
        content: {
          heading: "Is this you?",
          question: { key: "repeat" },
          options: [{ id: "yes", value: "yes", label: "Yes" }],
        },
      } as FunnelStep);
      expect(screen.getByRole("button", { name: "Yes" }).closest(".mt-auto")).toBeNull();
    },
  );

  it("a bottom single choice moves on at a tap, like the top one", async () => {
    const { onNext } = renderDef({
      id: "repeat",
      template: "single_choice_bottom",
      content: {
        heading: "Is this you?",
        question: { key: "repeat" },
        options: [{ id: "yes", value: "yes", label: "Yes" }],
      },
    });
    await userEvent.click(screen.getByRole("button", { name: "Yes" }));
    expect(onNext).toHaveBeenCalledWith({ repeat: "yes" });
  });

  it("shows the quote card", () => {
    renderDef({
      id: "repeat",
      template: "single_choice",
      content: {
        heading: "Is this you?",
        quote: "People ask me to repeat myself.",
        question: { key: "repeat" },
        options: [{ id: "yes", value: "yes", label: "Yes" }],
      },
    });
    expect(screen.getByRole("blockquote")).toHaveTextContent("People ask me to repeat myself.");
  });

  it("chips stop at the limit", async () => {
    const { onNext } = renderDef({
      id: "voice-now",
      template: "multi_choice",
      content: {
        heading: "How would a friend describe your voice?",
        layout: "chips",
        max: 2,
        question: { key: "voice-now" },
        options: ["quiet", "fast", "flat"].map((v) => ({ id: v, value: v, label: v })),
      },
    });
    await userEvent.click(screen.getByRole("button", { name: "quiet" }));
    await userEvent.click(screen.getByRole("button", { name: "fast" }));
    expect(screen.getByRole("button", { name: "flat" })).toBeDisabled();
    await userEvent.click(screen.getByRole("button", { name: "Continue" }));
    expect(onNext).toHaveBeenCalledWith({ "voice-now": ["quiet", "fast"] });
  });

  it("the date option asks for a date and saves it beside the pick", async () => {
    const { onNext } = renderDef({
      id: "moment-date",
      template: "single_choice",
      content: {
        heading: "When is it?",
        question: { key: "moment-date" },
        options: [
          { id: "week", value: "week", label: "This week" },
          { id: "date", value: "date", label: "Pick a date", pickDate: true },
        ],
      },
    });
    await userEvent.click(screen.getByRole("button", { name: "Pick a date" }));
    const sheet = screen.getByRole("dialog", { name: "Pick a date" });
    const save = within(sheet).getByRole("button", { name: "Continue" });
    expect(save).toBeDisabled();
    fireEvent.change(within(sheet).getByLabelText("Date"), { target: { value: "2026-12-24" } });
    await userEvent.click(save);
    expect(onNext).toHaveBeenCalledWith({
      "moment-date": "date",
      "moment-date-date": "2026-12-24",
    });
  });
});

describe("loader_ring (the plan loader with a ring)", () => {
  const ring = (questions: FunnelTemplateContent<"loader_ring">["questions"] = []) =>
    render(
      <FunnelStillContext.Provider value>
        <FunnelScreen
          step={{
            id: "loader",
            template: "loader_ring",
            content: {
              heading: "Building your plan",
              checklist: ["Checking your habits", "Picking practice", "Planning ahead"],
              durationMs: 9000,
              reviews: [{ quote: "I stopped rushing.", author: "Anna, 31" }],
              fact: "Practice out loud.",
              questions,
            },
          }}
          ctx={{ answers: {}, questionAnswers: {}, topIssues: [] }}
          onNext={vi.fn()}
        />
      </FunnelStillContext.Provider>,
    );

  it("shows the overall progress in a ring and fills each line's bar in turn", () => {
    ring();
    // Held still at 60 %: of three lines, the first is done, the second 80 % and the third 0 %.
    expect(screen.getByRole("progressbar", { name: "Building your plan" })).toHaveAttribute(
      "aria-valuenow",
      "60",
    );
    expect(screen.getByText("60%")).toBeInTheDocument();
    expect(screen.getAllByLabelText("Done")).toHaveLength(1);
    expect(screen.getByText("80%")).toBeInTheDocument();
    expect(screen.getByText("0%")).toBeInTheDocument();
    expect(screen.getByRole("img", { name: "5 out of 5 stars" })).toBeInTheDocument();
    expect(screen.getByText(/I stopped rushing/)).toBeInTheDocument();
    expect(screen.getByText("Practice out loud.")).toBeInTheDocument();
  });

  it("stops for its questions like the classic loader", () => {
    ring([{ atPct: 30, heading: "Do you replay talks?", question: { key: "replay" } }]);
    expect(screen.getByRole("dialog", { name: "Do you replay talks?" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Yes" })).toBeInTheDocument();
  });

  it("splits the progress across the lines", () => {
    expect([0, 1, 2].map((i) => lineProgress(50, i, 3))).toEqual([1, 0.5, 0]);
    expect(lineProgress(100, 2, 3)).toBe(1);
    expect(lineProgress(0, 0, 3)).toBe(0);
  });
});
