import { PATH_UNITS, type CoursesResponse, type PathResponse } from "@speakup/shared";
import { describe, expect, it, vi } from "vitest";
import { ApiClientError } from "@/lib/api";
import { pathStatus, toPathModel } from "./use-path-data";

// `lib/env` validates the public env at import; these tests never call the API.
vi.hoisted(() => {
  process.env.NEXT_PUBLIC_API_URL ??= "http://localhost:4000";
});
// The hook's client needs Clerk; only the pure functions are tested here.
vi.mock("@/lib/use-api", () => ({ useApi: () => ({}) }));

const exercisesOf = (lessonSlug: string) => [`${lessonSlug}-a`, `${lessonSlug}-b`];

/** Every catalog lesson and big lesson as the API lists them; units 2-8 are locked (Free plan). */
function seededCourses(): CoursesResponse {
  return {
    courses: PATH_UNITS.map((unit) => ({
      slug: unit.courseSlug,
      title: unit.title,
      summary: "",
      lessons: [
        ...unit.lessons.map((lesson, index) => ({
          slug: lesson.slug,
          title: `Lesson ${lesson.slug}`,
          order: index + 1,
          isFree: unit.number === 1,
          locked: unit.number !== 1,
          exerciseSlugs: exercisesOf(lesson.slug),
        })),
        {
          slug: unit.big.slug,
          title: `Big ${unit.number}`,
          order: 6,
          isFree: unit.number === 1,
          locked: unit.number !== 1,
          exerciseSlugs: [unit.big.exerciseSlug],
        },
      ],
    })),
  };
}

function progress(overrides: Partial<PathResponse> = {}): PathResponse {
  return {
    dailyGoal: { minutes: 5, chosen: false },
    today: { minutes: 3, goalMet: false },
    streakDays: 2,
    completedExerciseSlugs: [],
    bigExercises: PATH_UNITS.map((unit) => ({
      unit: unit.number,
      exerciseSlug: unit.big.exerciseSlug,
      passed: false,
      tries: 0,
      best: null,
    })),
    ...overrides,
  };
}

const unit1 = PATH_UNITS[0]!;

describe("toPathModel", () => {
  it("maps courses and progress to units with one current node", () => {
    const first = unit1.lessons[0]!;
    const second = unit1.lessons[1]!;
    const path = progress({ completedExerciseSlugs: exercisesOf(first.slug) });

    const model = toPathModel(seededCourses(), path, "free");

    expect(model.view.contentReady).toBe(true);
    expect(model.view.units).toHaveLength(PATH_UNITS.length);
    const nodes = model.view.units.flatMap((unit) => unit.nodes);
    expect(nodes.filter((node) => node.state === "current" || node.state === "pro")).toHaveLength(
      1,
    );
    expect(nodes[0]).toMatchObject({ slug: first.slug, state: "done" });
    expect(model.view.current).toMatchObject({
      slug: second.slug,
      title: `Lesson ${second.slug}`,
      state: "current",
    });
    // Everything the screens show comes along, so they never fetch again.
    expect(model.dailyGoal).toEqual({ minutes: 5, chosen: false });
    expect(model.today).toEqual({ minutes: 3, goalMet: false });
    expect(model.streakDays).toBe(2);
    expect(model.plan).toBe("free");
    expect(model.bigExercises).toBe(path.bigExercises);
  });

  it("is unavailable when a catalog lesson is missing from the courses", () => {
    const courses = seededCourses();
    courses.courses[2]!.lessons.pop(); // unit 3's big lesson is not seeded yet

    const model = toPathModel(courses, progress(), "pro");

    expect(model.view.contentReady).toBe(false);
    expect(pathStatus(model, null)).toBe("unavailable");
  });

  it("passed units come from bigExercises", () => {
    const path = progress();
    path.bigExercises[0] = { ...path.bigExercises[0]!, passed: true, tries: 2 };

    const model = toPathModel(seededCourses(), path, "free");

    const [first, second, third] = model.view.units;
    expect(first).toMatchObject({ passed: true, open: true });
    expect(first!.nodes.at(-1)).toMatchObject({ kind: "big", state: "done" });
    expect(second).toMatchObject({ open: true, passed: false });
    expect(third!.open).toBe(false);
    // Unit 1's lessons are still not done, so the next node is there, not in the Pro unit.
    expect(model.view.current).toMatchObject({ unit: 1, position: 1, state: "current" });
  });

  it("offers a locked lesson as pro when it is the user's turn", () => {
    const path = progress({
      completedExerciseSlugs: unit1.lessons.flatMap((lesson) => exercisesOf(lesson.slug)),
    });
    path.bigExercises[0] = { ...path.bigExercises[0]!, passed: true };

    const model = toPathModel(seededCourses(), path, "free");

    expect(model.view.current).toMatchObject({ unit: 2, position: 1, state: "pro" });
  });
});

describe("pathStatus", () => {
  const ready = toPathModel(seededCourses(), progress(), "free");

  it("is loading until there is a model, then ready", () => {
    expect(pathStatus(null, null)).toBe("loading");
    expect(pathStatus(ready, null)).toBe("ready");
  });

  it("is unavailable when /v1/path answers 404 (API not deployed yet)", () => {
    const notFound = new ApiClientError(404, "NOT_FOUND", "Route not found");
    expect(pathStatus(null, notFound)).toBe("unavailable");
  });

  it("is error for any other failure", () => {
    expect(pathStatus(null, new ApiClientError(500, "INTERNAL", "boom"))).toBe("error");
    expect(pathStatus(null, new Error("offline"))).toBe("error");
  });

  it("keeps showing a loaded Path when a later request fails", () => {
    // A phone that resumes offline refetches and fails: the Path on screen is still good.
    expect(pathStatus(ready, new Error("offline"))).toBe("ready");
    expect(pathStatus(ready, new ApiClientError(500, "INTERNAL", "boom"))).toBe("ready");
    expect(pathStatus(ready, new ApiClientError(404, "NOT_FOUND", "Route not found"))).toBe(
      "ready",
    );
  });
});
