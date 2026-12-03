// @vitest-environment jsdom
import type { AttemptResult, Exercise, Feedback } from "@speakup/shared";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { ResultsReport } from "./results-report";
import { ResultsAction } from "./results-summary";

const exercise = {
  prompt: "Introduce yourself in one minute.",
} as Exercise;

const feedback: Feedback = {
  overallScore: 72,
  summary:
    "You kept a steady pace of 148 words per minute. A few filler words crept in near the end.",
  strengths: ["Steady pace throughout", "Clear opening line"],
  issues: [
    {
      category: "fillers",
      severity: "medium",
      evidence: "You said um six times in the last twenty seconds.",
      tip: "Close your mouth and pause instead.",
    },
    {
      category: "voice",
      severity: "low",
      evidence: "Your pitch stayed flat in the middle.",
      tip: "Stress one word per sentence.",
    },
  ],
  nextStep: "Record it again and swap every um for a pause.",
  subscores: [
    { skill: "pace", score: 90 },
    { skill: "fillers", score: 48 },
  ],
};

const result = (over: Partial<Feedback> = {}): AttemptResult =>
  ({
    overallScore: 72,
    feedback: { ...feedback, ...over },
    transcript: {
      text: "Hello um my name is Sam",
      words: ["Hello", "um", "my", "name", "is", "Sam"].map((word, i) => ({
        word: word.toLowerCase(),
        punctuated: word,
        start: i * 0.4,
        end: i * 0.4 + 0.3,
        confidence: 0.99,
      })),
    },
    metrics: {
      durationSec: 50,
      totalSec: 55,
      wordCount: 120,
      wpm: 148,
      wpmTarget: { min: 130, max: 160 },
      pauses: { count: 3, longCount: 1, longestSec: 1.8, list: [] },
      fillers: { count: 6, perMinute: 7.2, list: [] },
      lowConfidenceWords: [],
      readAloud: null,
      voice: null,
      language: {
        hedges: { count: 2, list: [] },
        repeatedPhrases: [{ phrase: "you know", count: 3 }],
        restarts: [],
      },
    },
  }) as unknown as AttemptResult;

describe("ResultsReport", () => {
  it("first screen shows the score, one sentence, one issue with evidence and tip, one strength and one next step", () => {
    render(<ResultsReport exercise={exercise} result={result()} />);

    const summary = screen.getByRole("region", { name: "Summary" });
    expect(within(summary).getByText("72")).toBeInTheDocument();
    expect(within(summary).getByText("out of 100")).toBeInTheDocument();
    expect(
      within(summary).getByText("You kept a steady pace of 148 words per minute."),
    ).toBeInTheDocument();
    expect(screen.queryByText(/crept in near the end/)).toBeNull();

    expect(within(summary).getByText("Filler words")).toBeInTheDocument();
    expect(
      within(summary).getByText("You said um six times in the last twenty seconds."),
    ).toBeInTheDocument();
    expect(within(summary).getByText("Close your mouth and pause instead.")).toBeInTheDocument();

    expect(within(summary).getByText("Steady pace throughout")).toBeInTheDocument();
    expect(
      within(summary).getByText("Record it again and swap every um for a pause."),
    ).toBeInTheDocument();
  });

  it("owns the page heading by default, and steps down to h2 under another result block", () => {
    const { unmount } = render(<ResultsReport exercise={exercise} result={result()} />);
    expect(screen.getByRole("heading", { level: 1, name: "Your result" })).toBeInTheDocument();
    unmount();

    render(
      <>
        <h1>Not yet</h1>
        <ResultsReport exercise={exercise} result={result()} headingLevel={2} />
      </>,
    );
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    expect(screen.getByRole("heading", { level: 2, name: "Your result" })).toBeInTheDocument();
  });

  it("says there is nothing major to fix when the report has no issues", () => {
    render(<ResultsReport exercise={exercise} result={result({ issues: [] })} />);
    expect(screen.getByText("Nothing major to fix")).toBeInTheDocument();
  });

  it("links the next step to the lesson that fixes the problem, when given one", () => {
    render(
      <ResultsReport
        exercise={exercise}
        result={result()}
        nextLesson={{ href: "/app/lessons/cut-the-filler", title: "Cut the filler" }}
      />,
    );
    expect(screen.getByRole("link", { name: "Lesson: Cut the filler" })).toHaveAttribute(
      "href",
      "/app/lessons/cut-the-filler",
    );
  });

  it("the transcript, metric cards and other issues are hidden until See details is pressed, then all present", async () => {
    const user = userEvent.setup();
    render(
      <ResultsReport
        exercise={exercise}
        result={result()}
        detailsExtra={<p>Fix it with a lesson</p>}
      />,
    );

    const toggle = screen.getByRole("button", { name: "See details" });
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    expect(toggle).toHaveClass("btn");
    const details = document.getElementById(toggle.getAttribute("aria-controls") ?? "");
    expect(details).not.toBeNull();
    expect(details).not.toBeVisible();

    // Nothing from the long report is on the first screen.
    expect(screen.queryByRole("heading", { name: "Transcript" })).toBeNull();
    expect(screen.queryByRole("region", { name: "Metrics" })).toBeNull();
    expect(screen.queryByRole("list", { name: "Skill scores" })).toBeNull();
    expect(screen.queryByText("Your pitch stayed flat in the middle.")).toBeNull();
    expect(screen.queryByText("Clear opening line")).toBeNull();
    expect(screen.queryByText("Fix it with a lesson")).toBeNull();

    await user.click(toggle);

    expect(screen.getByRole("button", { name: "Hide details" })).toHaveAttribute(
      "aria-expanded",
      "true",
    );
    expect(details).toBeVisible();
    const open = within(details as HTMLElement);
    // Skill bars and the full summary.
    expect(open.getByRole("list", { name: "Skill scores" })).toBeInTheDocument();
    expect(open.getByText(feedback.summary)).toBeInTheDocument();
    expect(open.getByText("Introduce yourself in one minute.")).toBeInTheDocument();
    // Every metric card.
    const metrics = open.getByRole("region", { name: "Metrics" });
    for (const title of ["Pace", "Hesitations", "Wording", "Filler words", "Unclear words"]) {
      expect(within(metrics).getByRole("heading", { name: title })).toBeInTheDocument();
    }
    // All strengths, all issues, the next step.
    expect(open.getByText("Steady pace throughout")).toBeInTheDocument();
    expect(open.getByText("Clear opening line")).toBeInTheDocument();
    expect(open.getByText("You said um six times in the last twenty seconds.")).toBeInTheDocument();
    expect(open.getByText("Your pitch stayed flat in the middle.")).toBeInTheDocument();
    expect(open.getByText("Stress one word per sentence.")).toBeInTheDocument();
    expect(open.getByText("Record it again and swap every um for a pause.")).toBeInTheDocument();
    // Wording details, the transcript and whatever the page adds.
    expect(open.getByRole("heading", { name: "Wording details" })).toBeInTheDocument();
    expect(open.getByRole("heading", { name: "Transcript" })).toBeInTheDocument();
    expect(open.getByText("Sam")).toBeInTheDocument();
    expect(open.getByText("Fix it with a lesson")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Hide details" }));
    expect(screen.queryByRole("heading", { name: "Transcript" })).toBeNull();
  });
});

describe("ResultsAction", () => {
  it("is one primary link in a bottom bar that clears the home indicator", () => {
    render(<ResultsAction href="/app/lessons/cut-the-filler" label="Fix it: Cut the filler" />);
    const link = screen.getByRole("link", { name: "Fix it: Cut the filler" });
    expect(link).toHaveAttribute("href", "/app/lessons/cut-the-filler");
    expect(link).toHaveClass("btn", "btn-primary");
    const bar = link.parentElement;
    expect(bar?.className).toContain("sticky");
    expect(bar?.className).toContain("bottom-0");
    expect(bar?.className).toContain("env(safe-area-inset-bottom)");
  });
});
