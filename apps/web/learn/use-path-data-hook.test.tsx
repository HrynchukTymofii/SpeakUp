// @vitest-environment jsdom
import { PATH_UNITS, type CoursesResponse, type PathResponse } from "@speakup/shared";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiClientError } from "@/lib/api";
import { pathKey, usePathData } from "./use-path-data";

// `lib/env` validates the public env at import; these tests never reach the network.
vi.hoisted(() => {
  process.env.NEXT_PUBLIC_API_URL ??= "http://localhost:4000";
});

const api = vi.hoisted(() => ({ getMe: vi.fn(), getCourses: vi.fn(), getPath: vi.fn() }));
vi.mock("@/lib/use-api", () => ({ useApi: () => api }));

/** Every catalog lesson and big lesson as the API lists them, so the Path is ready to show. */
const courses: CoursesResponse = {
  courses: PATH_UNITS.map((unit) => ({
    slug: unit.courseSlug,
    title: unit.title,
    summary: "",
    lessons: [...unit.lessons, unit.big].map((lesson, index) => ({
      slug: lesson.slug,
      title: lesson.slug,
      order: index + 1,
      isFree: true,
      locked: false,
      exerciseSlugs: [`${lesson.slug}-take`],
    })),
  })),
};

const progress: PathResponse = {
  dailyGoal: { minutes: 5, chosen: false },
  today: { minutes: 0, goalMet: false },
  streakDays: 0,
  completedExerciseSlugs: [],
  bigExercises: [],
};

function renderPath() {
  const client = new QueryClient({ defaultOptions: { queries: { retryDelay: 0 } } });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  return { client, ...renderHook(() => usePathData(), { wrapper }) };
}

afterEach(() => {
  vi.resetAllMocks();
});

describe("usePathData", () => {
  it("refetch asks again for what failed, and the Path shows once it answers", async () => {
    api.getMe.mockResolvedValue({ entitlements: { plan: "free" } });
    api.getCourses.mockResolvedValue(courses);
    api.getPath.mockRejectedValue(new ApiClientError(500, "INTERNAL", "boom"));
    const { result } = renderPath();

    await waitFor(() => expect(result.current.status).toBe("error"));
    expect(result.current.isFetching).toBe(false);
    const asked = api.getPath.mock.calls.length;

    api.getPath.mockResolvedValue(progress);
    act(() => result.current.refetch());

    await waitFor(() => expect(result.current.status).toBe("ready"));
    expect(api.getPath).toHaveBeenCalledTimes(asked + 1);
    // What had loaded is not asked for again.
    expect(api.getMe).toHaveBeenCalledTimes(1);
    expect(api.getCourses).toHaveBeenCalledTimes(1);
  });

  it("is fetching while a request is on its way", async () => {
    api.getMe.mockResolvedValue({ entitlements: { plan: "free" } });
    api.getCourses.mockResolvedValue(courses);
    let answer: (value: PathResponse) => void = () => {};
    api.getPath.mockReturnValue(new Promise<PathResponse>((resolve) => (answer = resolve)));
    const { result } = renderPath();

    expect(result.current).toMatchObject({ status: "loading", isFetching: true });

    await act(async () => answer(progress));
    await waitFor(() =>
      expect(result.current).toMatchObject({ status: "ready", isFetching: false }),
    );
  });

  it("a failed background refetch keeps the Path that was loaded", async () => {
    api.getMe.mockResolvedValue({ entitlements: { plan: "free" } });
    api.getCourses.mockResolvedValue(courses);
    api.getPath.mockResolvedValue(progress);
    const { client, result } = renderPath();
    await waitFor(() => expect(result.current.status).toBe("ready"));
    const model = result.current.model;

    // The phone resumes offline: the refetch on focus fails, retry included.
    api.getPath.mockRejectedValue(new Error("offline"));
    await act(async () => {
      await client.refetchQueries({ queryKey: pathKey });
    });

    await waitFor(() => expect(client.getQueryState(pathKey)?.status).toBe("error"));
    expect(result.current.status).toBe("ready");
    expect(result.current.model).toBe(model);
  });
});
