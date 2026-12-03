// @vitest-environment jsdom
import { PATH_UNITS, type LessonResponse, type PathResponse } from "@speakup/shared";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { pathKey } from "@/learn/use-path-data";
import { ApiClientError } from "@/lib/api";
import { LessonView } from "./lesson-view";

// `lib/env` validates the public env at import; the view only needs a valid API URL to load.
vi.hoisted(() => {
  process.env.NEXT_PUBLIC_API_URL ??= "http://localhost:4000";
});

const api = vi.hoisted(() => ({ getLesson: vi.fn(), getPath: vi.fn() }));
vi.mock("@/lib/use-api", () => ({ useApi: () => api }));
const analytics = vi.hoisted(() => ({ track: vi.fn() }));
vi.mock("@/funnel/analytics", () => analytics);
// The recorder needs a microphone; these tests are about the step after the exercises.
vi.mock("@/components/exercise-recorder", () => ({
  ExerciseRecorder: ({ exercise }: { exercise: { slug: string } }) => (
    <p>Recorder for {exercise.slug}</p>
  ),
}));

const unit1 = PATH_UNITS[0]!;
const PATH_LESSON = unit1.lessons[0]!.slug;
const BIG = unit1.big;
/** Past the last step: the stepper clamps it to the done step. */
const DONE_STEP = 99;

function lesson(slug: string, exerciseSlugs: string[], courseSlug: string): LessonResponse {
  return {
    lesson: {
      slug,
      title: "Lesson title",
      body: "## Why it matters\n\nBecause.",
      videoUrl: null,
      course: { slug: courseSlug, title: "Course title" },
      exercises: exerciseSlugs.map((exerciseSlug, i) => ({
        id: `e${i}`,
        slug: exerciseSlug,
        type: "free_speech",
        prompt: `Prompt ${i + 1}`,
        referenceText: null,
        maxDurationSec: 60,
      })),
    },
  } as unknown as LessonResponse;
}

function progress(completed: string[], best: { score: number; bar: number } | null = null) {
  return {
    dailyGoal: { minutes: 5, chosen: false },
    today: { minutes: 0, goalMet: false },
    streakDays: 0,
    completedExerciseSlugs: completed,
    bigExercises: PATH_UNITS.map((unit) => ({
      unit: unit.number,
      exerciseSlug: unit.big.exerciseSlug,
      passed: false,
      tries: best ? 1 : 0,
      best: best && unit.number === 1 ? { attemptId: "a1", weakestSkill: null, ...best } : null,
    })),
  } satisfies PathResponse;
}

function show(slug: string) {
  const client = new QueryClient({ defaultOptions: { queries: { retryDelay: 0 } } });
  render(
    <QueryClientProvider client={client}>
      <LessonView slug={slug} startStep={DONE_STEP} />
    </QueryClientProvider>,
  );
  return client;
}

/**
 * A background refetch of the Path that is still on its way, as window focus or a reconnect
 * starts one. `answer` lets it finish.
 */
async function refetchPath(client: QueryClient, next: PathResponse) {
  let answer: () => void = () => {};
  api.getPath.mockReturnValue(
    new Promise<PathResponse>((resolve) => (answer = () => resolve(next))),
  );
  let done: Promise<void> = Promise.resolve();
  // React Query tells its observers on the next tick: wait for the screen to hear of the fetch.
  await act(async () => {
    done = client.refetchQueries({ queryKey: pathKey });
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
  return async () => {
    await act(async () => {
      answer();
      await done;
    });
  };
}

afterEach(() => {
  vi.resetAllMocks();
});

describe("LessonView: the step after the exercises", () => {
  it("a Path lesson with every exercise recorded is complete", async () => {
    api.getLesson.mockResolvedValue(lesson(PATH_LESSON, ["take-a", "take-b"], "path-unit-1"));
    api.getPath.mockResolvedValue(progress(["take-a", "take-b"]));
    show(PATH_LESSON);

    // The file's first render also pays for the cold imports, which took over the default 1 s
    // on CI: wait longer here.
    expect(
      await screen.findByRole("heading", { name: "Lesson complete!" }, { timeout: 10_000 }),
    ).toBeVisible();
    expect(analytics.track).toHaveBeenCalledWith("lesson_completed", {
      lesson: PATH_LESSON,
      course: "path-unit-1",
    });
  });

  it("a Path lesson with an exercise skipped says how many are left and leads to the first", async () => {
    api.getLesson.mockResolvedValue(
      lesson(PATH_LESSON, ["take-a", "take-b", "take-c"], "path-unit-1"),
    );
    api.getPath.mockResolvedValue(progress(["take-a"]));
    show(PATH_LESSON);

    expect(await screen.findByRole("heading", { name: "2 exercises left" })).toBeVisible();
    expect(screen.queryByText("Lesson complete!")).toBeNull();
    expect(screen.getByRole("link", { name: "Back to the path" })).toHaveAttribute("href", "/app");
    expect(analytics.track).not.toHaveBeenCalledWith("lesson_completed", expect.anything());

    // The first exercise still missing is the second one.
    await userEvent.click(screen.getByRole("button", { name: "Record exercise 2" }));
    expect(screen.getByText("Recorder for take-b")).toBeVisible();
  });

  it("counts one exercise in the singular", async () => {
    api.getLesson.mockResolvedValue(lesson(PATH_LESSON, ["take-a", "take-b"], "path-unit-1"));
    api.getPath.mockResolvedValue(progress(["take-a"]));
    show(PATH_LESSON);

    expect(await screen.findByRole("heading", { name: "1 exercise left" })).toBeVisible();
  });

  it("a big lesson that is not passed says so and offers Try again on its exercise", async () => {
    api.getLesson.mockResolvedValue(lesson(BIG.slug, [BIG.exerciseSlug], "path-unit-1"));
    api.getPath.mockResolvedValue(progress([BIG.exerciseSlug], { score: 55, bar: 60 }));
    show(BIG.slug);

    expect(await screen.findByRole("heading", { name: "Not passed yet" })).toBeVisible();
    expect(screen.getByText("Your best score is 55. You need 60 to pass.")).toBeVisible();
    expect(screen.queryByText("Lesson complete!")).toBeNull();
    expect(screen.getByRole("link", { name: "Back to the path" })).toHaveAttribute("href", "/app");
    expect(analytics.track).not.toHaveBeenCalledWith("lesson_completed", expect.anything());

    await userEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(screen.getByText(`Recorder for ${BIG.exerciseSlug}`)).toBeVisible();
  });

  it("a Library lesson is complete without asking the Path", async () => {
    api.getLesson.mockResolvedValue(lesson("library-lesson", ["take-a"], "speaking-basics"));
    show("library-lesson");

    expect(await screen.findByRole("heading", { name: "Lesson complete!" })).toBeVisible();
    expect(api.getPath).not.toHaveBeenCalled();
    expect(analytics.track).toHaveBeenCalledWith("lesson_completed", {
      lesson: "library-lesson",
      course: "speaking-basics",
    });
  });

  it("a Path lesson is complete as before when the Path can't be read", async () => {
    api.getLesson.mockResolvedValue(lesson(PATH_LESSON, ["take-a", "take-b"], "path-unit-1"));
    api.getPath.mockRejectedValue(new ApiClientError(404, "NOT_FOUND", "Route not found"));
    show(PATH_LESSON);

    expect(await screen.findByRole("heading", { name: "Lesson complete!" })).toBeVisible();
    expect(analytics.track).toHaveBeenCalledWith("lesson_completed", {
      lesson: PATH_LESSON,
      course: "path-unit-1",
    });
  });

  it("a background refetch after 'complete' neither checks again nor tracks twice", async () => {
    api.getLesson.mockResolvedValue(lesson(PATH_LESSON, ["take-a", "take-b"], "path-unit-1"));
    api.getPath.mockResolvedValue(progress(["take-a", "take-b"]));
    const client = show(PATH_LESSON);
    expect(await screen.findByRole("heading", { name: "Lesson complete!" })).toBeVisible();

    const answer = await refetchPath(client, progress(["take-a", "take-b"]));
    expect(client.isFetching({ queryKey: pathKey })).toBe(1);
    expect(screen.getByRole("heading", { name: "Lesson complete!" })).toBeVisible();
    expect(screen.queryByText("Checking your progress…")).toBeNull();

    await answer();
    expect(screen.getByRole("heading", { name: "Lesson complete!" })).toBeVisible();
    expect(analytics.track).toHaveBeenCalledTimes(1);
  });

  it("a background refetch keeps the button to the exercise that is left", async () => {
    api.getLesson.mockResolvedValue(lesson(PATH_LESSON, ["take-a", "take-b"], "path-unit-1"));
    api.getPath.mockResolvedValue(progress(["take-a"]));
    const client = show(PATH_LESSON);
    expect(await screen.findByRole("button", { name: "Record exercise 2" })).toBeVisible();

    const answer = await refetchPath(client, progress(["take-a"]));
    expect(client.isFetching({ queryKey: pathKey })).toBe(1);
    expect(screen.getByRole("button", { name: "Record exercise 2" })).toBeVisible();
    expect(screen.queryByText("Checking your progress…")).toBeNull();
    await answer();
  });

  it("checks first when the Path in the cache is older than this visit", async () => {
    api.getLesson.mockResolvedValue(lesson(PATH_LESSON, ["take-a", "take-b"], "path-unit-1"));
    // The cache still says one exercise is left; the last recording finished since.
    let answer: (value: PathResponse) => void = () => {};
    api.getPath.mockReturnValue(new Promise<PathResponse>((resolve) => (answer = resolve)));
    const client = new QueryClient({ defaultOptions: { queries: { retryDelay: 0 } } });
    client.setQueryData(pathKey, progress(["take-a"]));
    render(
      <QueryClientProvider client={client}>
        <LessonView slug={PATH_LESSON} startStep={DONE_STEP} />
      </QueryClientProvider>,
    );

    expect(await screen.findByText("Checking your progress…")).toBeVisible();
    expect(screen.queryByText(/exercise left/)).toBeNull();

    await act(async () => answer(progress(["take-a", "take-b"])));
    expect(await screen.findByRole("heading", { name: "Lesson complete!" })).toBeVisible();
  });

  it("an exercise that is left may still be analyzing: the card says so and can check again", async () => {
    api.getLesson.mockResolvedValue(lesson(PATH_LESSON, ["take-a", "take-b"], "path-unit-1"));
    // The user came back from the results page while the last recording was still analyzing.
    api.getPath.mockResolvedValue(progress(["take-a"]));
    show(PATH_LESSON);

    expect(await screen.findByRole("heading", { name: "1 exercise left" })).toBeVisible();
    expect(screen.getByText(/Not recorded yet, or still being analyzed\./)).toBeVisible();
    const asked = api.getPath.mock.calls.length;

    let answer: (value: PathResponse) => void = () => {};
    api.getPath.mockReturnValue(new Promise<PathResponse>((resolve) => (answer = resolve)));
    await userEvent.click(screen.getByRole("button", { name: "Check again" }));
    expect(api.getPath).toHaveBeenCalledTimes(asked + 1);
    // The card stays while the Path is asked; the button shows that it is.
    expect(await screen.findByRole("button", { name: "Checking…" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Record exercise 2" })).toBeVisible();

    await act(async () => answer(progress(["take-a", "take-b"])));
    expect(await screen.findByRole("heading", { name: "Lesson complete!" })).toBeVisible();
  });

  it("a big lesson that is not passed has nothing to check again", async () => {
    api.getLesson.mockResolvedValue(lesson(BIG.slug, [BIG.exerciseSlug], "path-unit-1"));
    api.getPath.mockResolvedValue(progress([BIG.exerciseSlug], { score: 55, bar: 60 }));
    show(BIG.slug);

    expect(await screen.findByRole("heading", { name: "Not passed yet" })).toBeVisible();
    expect(screen.queryByRole("button", { name: "Check again" })).toBeNull();
  });

  it("a refetch that fails keeps the card for the exercise that is left, and tracks nothing", async () => {
    api.getLesson.mockResolvedValue(lesson(PATH_LESSON, ["take-a", "take-b"], "path-unit-1"));
    api.getPath.mockResolvedValue(progress(["take-a"]));
    const client = show(PATH_LESSON);
    expect(await screen.findByRole("heading", { name: "1 exercise left" })).toBeVisible();

    // The phone resumes offline: the refetch on focus fails, retry included.
    api.getPath.mockRejectedValue(new Error("offline"));
    await act(async () => {
      await client.refetchQueries({ queryKey: pathKey });
    });
    await waitFor(() => expect(client.getQueryState(pathKey)?.status).toBe("error"));

    expect(screen.getByRole("heading", { name: "1 exercise left" })).toBeVisible();
    expect(screen.getByRole("button", { name: "Record exercise 2" })).toBeVisible();
    expect(screen.queryByText("Lesson complete!")).toBeNull();
    expect(analytics.track).not.toHaveBeenCalled();
  });

  it("tracks the lesson once even when the verdict leaves 'complete' and comes back", async () => {
    api.getLesson.mockResolvedValue(lesson(PATH_LESSON, ["take-a", "take-b"], "path-unit-1"));
    api.getPath.mockResolvedValue(progress(["take-a", "take-b"]));
    const client = show(PATH_LESSON);
    expect(await screen.findByRole("heading", { name: "Lesson complete!" })).toBeVisible();

    // Not a state the API produces (a completed recording stays completed); it is the only way
    // to make `complete` flip twice within one visit.
    await (
      await refetchPath(client, progress(["take-a"]))
    )();
    expect(await screen.findByRole("heading", { name: "1 exercise left" })).toBeVisible();
    await (
      await refetchPath(client, progress(["take-a", "take-b"]))
    )();
    expect(await screen.findByRole("heading", { name: "Lesson complete!" })).toBeVisible();

    expect(analytics.track).toHaveBeenCalledTimes(1);
  });
});
