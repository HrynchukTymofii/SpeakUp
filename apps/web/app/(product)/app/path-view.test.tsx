// @vitest-environment jsdom
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { buildPathView, PATH_UNITS, type PathLessonInfo } from "@speakup/shared";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { PathData, PathModel } from "@/learn/use-path-data";
import { PathView } from "./path-view";

const path = vi.hoisted(() => ({ current: { status: "loading", model: null } as unknown }));
vi.mock("@/learn/use-path-data", () => ({ usePathData: () => path.current }));
// The Library content has its own data hook and tests; here it only has to be the fallback.
vi.mock("./learn-view", () => ({ LearnView: () => <p>Library content</p> }));

/** "breathe-low" → "Breathe low", so the expected names can be read off the catalog. */
const titleOf = (slug: string) => {
  const words = slug.replaceAll("-", " ");
  return words.charAt(0).toUpperCase() + words.slice(1);
};

/** Every catalog lesson seeded, with one exercise each. */
function seededLessons(): Record<string, PathLessonInfo> {
  const lessons: Record<string, PathLessonInfo> = {};
  for (const unit of PATH_UNITS) {
    for (const lesson of unit.lessons) {
      lessons[lesson.slug] = {
        title: titleOf(lesson.slug),
        locked: unit.number > 1,
        exerciseSlugs: [`${lesson.slug}-take`],
      };
    }
    lessons[unit.big.slug] = {
      title: titleOf(unit.big.slug),
      locked: unit.number > 1,
      exerciseSlugs: [unit.big.exerciseSlug],
    };
  }
  return lessons;
}

function model(completed: string[] = [], passedUnits: number[] = []): PathModel {
  return {
    view: buildPathView({
      lessons: seededLessons(),
      completed: new Set(completed),
      passedUnits: new Set(passedUnits),
    }),
    dailyGoal: { minutes: 10, chosen: false },
    today: { minutes: 6, goalMet: false },
    streakDays: 3,
    plan: "free",
    bigExercises: [],
  };
}

const refetch = vi.fn();

type PathState = Pick<PathData, "status" | "model">;

/** What `usePathData` answers: the state under test, with nothing on its way unless said. */
const answer = (state: PathState, isFetching = false) => {
  path.current = { ...state, isFetching, refetch };
};

const show = (state: PathState, isFetching = false) => {
  answer(state, isFetching);
  return render(<PathView />);
};

const scrollIntoView = vi.fn();
let reducedMotion = false;

beforeEach(() => {
  scrollIntoView.mockClear();
  refetch.mockClear();
  reducedMotion = false;
  // jsdom has neither of these.
  Element.prototype.scrollIntoView = scrollIntoView;
  window.matchMedia = ((query: string) => ({
    matches: reducedMotion && query.includes("prefers-reduced-motion"),
  })) as typeof window.matchMedia;
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("PathView", () => {
  it("ready: shows the top bar, unit 1 and Continue: <first lesson>", () => {
    show({ status: "ready", model: model() });

    expect(screen.getByRole("heading", { level: 1, name: "Your path" })).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: /3 day streak\. 6 of 10 minutes today/ }),
    ).toHaveAttribute("href", "/app/profile#daily-goal");

    // All eight units are on the screen, each as its own section.
    expect(screen.getByRole("heading", { level: 2, name: "Unit 1 · Your baseline" })).toBeVisible();
    expect(screen.getAllByRole("heading", { level: 2 })).toHaveLength(8);

    expect(screen.getByRole("link", { name: "Continue: Breathe low, 4 min" })).toHaveAttribute(
      "href",
      "/app/lessons/breathe-low",
    );
    expect(screen.queryByText("Library content")).not.toBeInTheDocument();
  });

  it("the warm-up and the Library are linked", () => {
    show({ status: "ready", model: model() });

    const shortcuts = screen.getByRole("navigation", { name: "More practice" });
    expect(within(shortcuts).getByRole("link", { name: /Pitch coming up/ })).toHaveAttribute(
      "href",
      "/app/warm-up",
    );
    expect(within(shortcuts).getByRole("link", { name: "Library" })).toHaveAttribute(
      "href",
      "/app/library",
    );
  });

  it("the Continue bar is the last thing in the page, after every unit", () => {
    const { container } = show({ status: "ready", model: model() });

    const links = [...container.querySelectorAll("a")];
    expect(links.at(-1)).toHaveAccessibleName("Continue: Breathe low, 4 min");
  });

  it("scrolls the node whose turn it is into view once, smoothly", () => {
    // Unit 1 passed, so the current node is the first lesson of unit 2, far down the page.
    const unit1 = PATH_UNITS[0]!;
    const done = unit1.lessons.map((lesson) => `${lesson.slug}-take`);
    const { rerender } = show({ status: "ready", model: model(done, [1]) });

    expect(scrollIntoView).toHaveBeenCalledTimes(1);
    expect(scrollIntoView).toHaveBeenCalledWith({ block: "center", behavior: "smooth" });
    expect(scrollIntoView.mock.contexts[0]).toBe(document.getElementById("path-current"));

    // A refetch (new model object) must not pull the screen back while the user is scrolling.
    answer({ status: "ready", model: model(done, [1]) });
    rerender(<PathView />);
    expect(scrollIntoView).toHaveBeenCalledTimes(1);
  });

  it("back from a lesson: waits for the fresh Path, then scrolls to the node that is now up next", () => {
    const [first, second] = PATH_UNITS[0]!.lessons;
    const before = [`${first!.slug}-take`];
    // The Path in the cache is from before the lesson, and the fresh one is on its way.
    const { rerender } = show({ status: "ready", model: model(before) }, true);
    const staleNode = document.getElementById("path-current");

    expect(scrollIntoView).not.toHaveBeenCalled();

    answer({ status: "ready", model: model([...before, `${second!.slug}-take`]) });
    rerender(<PathView />);

    const freshNode = document.getElementById("path-current");
    expect(freshNode).not.toBe(staleNode);
    expect(scrollIntoView).toHaveBeenCalledTimes(1);
    expect(scrollIntoView.mock.contexts[0]).toBe(freshNode);

    // And still only once: a later refetch leaves the screen where the user put it.
    answer({ status: "ready", model: model([...before, `${second!.slug}-take`]) }, true);
    rerender(<PathView />);
    answer({ status: "ready", model: model([...before, `${second!.slug}-take`]) });
    rerender(<PathView />);
    expect(scrollIntoView).toHaveBeenCalledTimes(1);
  });

  it("a new user's Path stays at the top through a refetch that changes nothing", () => {
    const { rerender } = show({ status: "ready", model: model() }, true);
    answer({ status: "ready", model: model() });
    rerender(<PathView />);

    expect(scrollIntoView).not.toHaveBeenCalled();
  });

  it("a new user's Path opens at the top: no scroll while the first node of unit 1 is up next", () => {
    show({ status: "ready", model: model() });

    expect(document.getElementById("path-current")).not.toBeNull();
    expect(scrollIntoView).not.toHaveBeenCalled();
  });

  it("scrolls once the first lesson is done", () => {
    const first = PATH_UNITS[0]!.lessons[0]!;
    show({ status: "ready", model: model([`${first.slug}-take`]) });

    expect(scrollIntoView).toHaveBeenCalledTimes(1);
  });

  it("jumps there without animation under reduced motion", () => {
    reducedMotion = true;
    const first = PATH_UNITS[0]!.lessons[0]!;
    show({ status: "ready", model: model([`${first.slug}-take`]) });

    expect(scrollIntoView).toHaveBeenCalledWith({ block: "center", behavior: "auto" });
  });

  it("loading: shows a quiet placeholder, not the Library", () => {
    show({ status: "loading", model: null });

    expect(screen.getByRole("status")).toHaveTextContent("Loading your path");
    expect(screen.queryByText("Library content")).not.toBeInTheDocument();
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
  });

  it("unavailable: shows the Library content instead", () => {
    show({ status: "unavailable", model: null });

    expect(screen.getByText("Library content")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /Continue:/ })).not.toBeInTheDocument();
    expect(scrollIntoView).not.toHaveBeenCalled();
  });

  it("error: says so in an alert", () => {
    show({ status: "error", model: null });

    expect(screen.getByRole("alert")).toHaveTextContent("Couldn’t load your path");
    expect(screen.queryByText("Library content")).not.toBeInTheDocument();
  });

  it("error: Try again asks for the Path again", async () => {
    show({ status: "error", model: null });

    await userEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(refetch).toHaveBeenCalledTimes(1);
  });

  it("error: the button waits while the Path is being asked for again", () => {
    show({ status: "error", model: null }, true);

    expect(screen.getByRole("button", { name: "Trying again…" })).toBeDisabled();
  });

  it("error: the Library stays one tap away, so a lesson can always be reached", () => {
    show({ status: "error", model: null });

    expect(screen.getByRole("link", { name: "Open the Library" })).toHaveAttribute(
      "href",
      "/app/library",
    );
  });
});
