// @vitest-environment jsdom
import {
  PATH_UNITS,
  type AttemptResult,
  type CoursesResponse,
  type Feedback,
} from "@speakup/shared";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { BigExerciseResult, bigExerciseResultFor } from "./big-exercise-result";

// Unit 1's big exercise passes on the mean of pace and pauses, bar 60.
const UNIT_1 = "big-introduce-yourself-take";
const UNIT_1_LESSON = "/app/lessons/big-introduce-yourself";
// Unit 8 is the last one: content and fillers, bar 70.
const UNIT_8 = "big-explain-your-job-take";

type Subscores = NonNullable<Feedback["subscores"]>;

const issues: Feedback["issues"] = [
  {
    category: "fillers",
    severity: "medium",
    evidence: "You said um six times.",
    tip: "Close your mouth and pause instead.",
  },
  {
    category: "pauses",
    severity: "medium",
    evidence: "You ran three sentences together without a breath.",
    tip: "Stop for one beat at every full stop.",
  },
];

const result = (
  subscores: Subscores | undefined,
  overallScore = 50,
): Pick<AttemptResult, "overallScore" | "feedback"> => ({
  overallScore,
  feedback: {
    overallScore,
    summary: "A steady take.",
    strengths: ["Clear opening line"],
    issues,
    nextStep: "Record it again.",
    subscores,
  },
});

const passing = result([
  { skill: "pace", score: 80 },
  { skill: "pauses", score: 70 },
]);
const failing = result([
  { skill: "pace", score: 70 },
  { skill: "pauses", score: 40 },
]);

const report = <p>The full report</p>;

function show(exerciseSlug: string, take: typeof passing, next?: string, courses?: Courses) {
  const view = bigExerciseResultFor(exerciseSlug, take, next, courses);
  if (!view) throw new Error(`${exerciseSlug} is not a big exercise`);
  return render(<BigExerciseResult view={view}>{report}</BigExerciseResult>);
}

type Courses = CoursesResponse["courses"];

/** The Path's lessons as the API lists them for a plan that holds `openUnits` units. */
function pathCourses(openUnits: number): Courses {
  return PATH_UNITS.map((unit) => ({
    slug: unit.courseSlug,
    title: unit.title,
    summary: "",
    lessons: [...unit.lessons, unit.big].map((lesson, index) => ({
      slug: lesson.slug,
      title: lesson.slug,
      order: index + 1,
      isFree: unit.number <= openUnits,
      locked: unit.number > openUnits,
      exerciseSlugs: [],
    })),
  }));
}

describe("BigExerciseResult", () => {
  it("on a plan without the next unit, a pass is celebrated and the unit is offered as Pro", () => {
    show(UNIT_1, passing, `${UNIT_1_LESSON}?step=3`, pathCourses(1));

    const block = screen.getByRole("region", { name: "Unit 1 complete" });
    expect(within(block).getByText("You scored 75. You needed 60.")).toBeInTheDocument();
    expect(within(block).getByText("Unit 2 is part of SpeakUp Pro.")).toBeInTheDocument();
    // Nothing promises a unit the plan does not open.
    expect(screen.queryByText(/now open/)).toBeNull();
    expect(screen.queryByRole("link", { name: /Continue to Unit/ })).toBeNull();

    const plans = screen.getByRole("link", { name: "See Pro plans" });
    expect(plans).toHaveAttribute("href", "/pricing");
    expect(plans).toHaveClass("btn-primary");
    const back = screen.getByRole("link", { name: "Back to the path" });
    expect(back).toHaveAttribute("href", "/app");
    expect(back).toHaveClass("btn-secondary");
  });

  it("on a plan with the next unit, a pass says it is open and continues there", () => {
    show(UNIT_1, passing, `${UNIT_1_LESSON}?step=3`, pathCourses(8));

    expect(screen.getByText("Unit 2 is now open on your path.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Continue to Unit 2" })).toHaveAttribute(
      "href",
      "/app",
    );
    expect(screen.queryByRole("link", { name: "See Pro plans" })).toBeNull();
  });

  it("a passing score shows Unit 1 complete and Continue", () => {
    show(UNIT_1, passing, `${UNIT_1_LESSON}?step=3`, pathCourses(8));

    const block = screen.getByRole("region", { name: "Unit 1 complete" });
    expect(within(block).getByRole("heading", { level: 1 })).toHaveTextContent("Unit 1 complete");
    // The score against the bar, in one line.
    expect(within(block).getByText("You scored 75. You needed 60.")).toBeInTheDocument();

    const next = screen.getByRole("link", { name: "Continue to Unit 2" });
    expect(next).toHaveAttribute("href", "/app");
    expect(next).toHaveClass("btn-primary");
    expect(screen.queryByRole("link", { name: "Try again" })).toBeNull();
  });

  it("without the course list, a pass says nothing about the next unit", () => {
    // The list failed to load, so the plan's locks are unknown.
    show(UNIT_1, passing, `${UNIT_1_LESSON}?step=3`);

    const block = screen.getByRole("region", { name: "Unit 1 complete" });
    expect(within(block).getByText("You scored 75. You needed 60.")).toBeInTheDocument();
    expect(screen.queryByText(/Unit 2/)).toBeNull();
    expect(screen.queryByRole("link", { name: "See Pro plans" })).toBeNull();

    const links = screen.getAllByRole("link");
    expect(links).toHaveLength(1);
    expect(links[0]).toHaveAccessibleName("Back to the path");
    expect(links[0]).toHaveAttribute("href", "/app");
    expect(links[0]).toHaveClass("btn-primary");
  });

  it("after unit 8 the button goes back to the path", () => {
    show(
      UNIT_8,
      result([
        { skill: "content", score: 90 },
        { skill: "fillers", score: 80 },
      ]),
    );
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Unit 8 complete");
    expect(screen.getByRole("link", { name: "Back to the path" })).toHaveAttribute("href", "/app");
    expect(screen.queryByRole("link", { name: /Continue to Unit/ })).toBeNull();
  });

  it("a failing score names the weakest skill, its score and the bar, and offers Try again", () => {
    show(UNIT_1, failing, `${UNIT_1_LESSON}?step=3`);

    const block = screen.getByRole("region", { name: "Not yet" });
    expect(within(block).getByText("You scored 55. You need 60 to pass.")).toBeInTheDocument();
    expect(within(block).getByText("Pauses: 40 out of 100")).toBeInTheDocument();
    // The report's issue about that skill, not simply its first issue.
    expect(
      within(block).getByText("You ran three sentences together without a breath."),
    ).toBeInTheDocument();
    expect(within(block).getByText("Stop for one beat at every full stop.")).toBeInTheDocument();
    expect(within(block).queryByText("You said um six times.")).toBeNull();

    // Back to the step the exercise is on: `next` is the step after it.
    const retry = screen.getByRole("link", { name: "Try again" });
    expect(retry).toHaveAttribute("href", `${UNIT_1_LESSON}?step=2`);
    expect(retry).toHaveClass("btn-primary");
    const back = screen.getByRole("link", { name: "Back to the path" });
    expect(back).toHaveAttribute("href", "/app");
    expect(back).toHaveClass("btn-secondary");
    expect(screen.queryByRole("link", { name: /Continue/ })).toBeNull();
  });

  it("details stay available", async () => {
    show(UNIT_1, failing);

    expect(screen.queryByText("The full report")).not.toBeInTheDocument();
    const toggle = screen.getByRole("button", { name: "See details" });
    expect(toggle).toHaveAttribute("aria-expanded", "false");

    await userEvent.click(toggle);
    expect(screen.getByText("The full report")).toBeVisible();
    expect(screen.getByRole("button", { name: "Hide details" })).toHaveAttribute(
      "aria-expanded",
      "true",
    );
    // The verdict stays on top of the report.
    expect(screen.getByRole("region", { name: "Not yet" })).toBeInTheDocument();
  });

  it("has one page heading and no emoji, passed or not", () => {
    for (const take of [passing, failing]) {
      const { container, unmount } = show(UNIT_1, take);
      expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
      expect(container.textContent).not.toMatch(/\p{Extended_Pictographic}/u);
      unmount();
    }
  });
});

describe("bigExerciseResultFor", () => {
  it("is null for an exercise that is not a unit's big exercise", () => {
    expect(bigExerciseResultFor("find-your-pace-read", passing, undefined)).toBeNull();
  });

  it("knows the next unit's lock only from the course list", () => {
    const access = (courses?: Courses) =>
      bigExerciseResultFor(UNIT_1, passing, undefined, courses)?.nextUnitAccess;
    expect(access(pathCourses(8))).toBe("open");
    expect(access(pathCourses(1))).toBe("locked");
    expect(access(undefined)).toBe("unknown");
  });

  it("passes at the bar and fails one below", () => {
    const at = result([
      { skill: "pace", score: 60 },
      { skill: "pauses", score: 60 },
    ]);
    const below = result([
      { skill: "pace", score: 60 },
      { skill: "pauses", score: 58 },
    ]);
    expect(bigExerciseResultFor(UNIT_1, at, undefined)?.passed).toBe(true);
    expect(bigExerciseResultFor(UNIT_1, below, undefined)?.passed).toBe(false);
  });

  it("retries from the lesson start when the page was opened without a way back", () => {
    expect(bigExerciseResultFor(UNIT_1, failing, undefined)?.retryHref).toBe(UNIT_1_LESSON);
    // A `next` that belongs to another lesson says nothing about this one's steps.
    expect(
      bigExerciseResultFor(UNIT_1, failing, "/app/lessons/find-your-pace?step=3")?.retryHref,
    ).toBe(UNIT_1_LESSON);
  });

  it("without skill scores it judges the overall score and points at the report's top issue", () => {
    const view = bigExerciseResultFor(UNIT_1, result(undefined, 52), undefined);
    expect(view).toMatchObject({ passed: false, score: 52, bar: 60, weakest: null });
    expect(view?.issue).toEqual({
      label: "Filler words",
      evidence: "You said um six times.",
      tip: "Close your mouth and pause instead.",
    });
  });

  it("a content miss also takes the report's note on structure", () => {
    const take = result([
      { skill: "content", score: 50 },
      { skill: "fillers", score: 90 },
    ]);
    take.feedback.issues = [
      { category: "structure", severity: "high", evidence: "No clear point.", tip: "Point first." },
    ];
    expect(bigExerciseResultFor(UNIT_8, take, undefined)?.issue?.tip).toBe("Point first.");
  });
});
