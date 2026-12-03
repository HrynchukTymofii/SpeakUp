"use client";

import {
  buildPathView,
  type CoursesResponse,
  type PathBigExercise,
  type PathLessonInfo,
  type PathResponse,
  type PathView,
  type Plan,
} from "@speakup/shared";
import { useQuery } from "@tanstack/react-query";
import { useMemo } from "react";
import { ApiClientError } from "@/lib/api";
import { useApi } from "@/lib/use-api";
import { learnKeys } from "./use-learn-data";

/** Query key of `GET /v1/path`; saving the daily goal updates this cache entry. */
export const pathKey = ["path"] as const;

/** Everything the Path screens show, so they never fetch on their own. */
export interface PathModel {
  /** Every unit and node with its state, and the node to continue with. */
  view: PathView;
  dailyGoal: PathResponse["dailyGoal"];
  today: PathResponse["today"];
  streakDays: number;
  plan: Plan;
  /** One entry per unit as the API sent it: tries and the best attempt, for the big-exercise result. */
  bigExercises: PathBigExercise[];
}

/**
 * `unavailable`: the Path cannot be shown yet (the API or the seed is behind the web app), so
 * the screen falls back to the Library. `error`: a real failure with nothing loaded to show instead.
 */
export type PathStatus = "loading" | "ready" | "unavailable" | "error";

export type PathData = (
  { status: "ready"; model: PathModel } | { status: Exclude<PathStatus, "ready">; model: null }
) & {
  /** True while any of the Path's requests is on its way, the first load and a retry included. */
  isFetching: boolean;
  /** Asks again for the requests that failed: the way out of `error`. */
  refetch: () => void;
};

/** Joins the seeded lessons (with the user's plan locks) and the server's progress. */
export function toPathModel(courses: CoursesResponse, path: PathResponse, plan: Plan): PathModel {
  const lessons: Record<string, PathLessonInfo> = {};
  for (const course of courses.courses) {
    for (const lesson of course.lessons) {
      lessons[lesson.slug] = {
        title: lesson.title,
        locked: lesson.locked,
        exerciseSlugs: lesson.exerciseSlugs ?? [],
      };
    }
  }

  const passedUnits = new Set(path.bigExercises.filter((big) => big.passed).map((big) => big.unit));
  const view = buildPathView({
    lessons,
    completed: new Set(path.completedExerciseSlugs),
    passedUnits,
  });

  return {
    view,
    dailyGoal: path.dailyGoal,
    today: path.today,
    streakDays: path.streakDays,
    plan,
    bigExercises: path.bigExercises,
  };
}

/**
 * The state of the Path screen. `error` is the first failure of the three requests.
 *
 * A model that has loaded wins over a later failure: the app refetches on window focus and on
 * reconnect, and a phone that resumes offline must keep the Path the user was looking at, not
 * swap it for the error card. The error is shown only when there is nothing to show.
 *
 * Without a model, a 404 means `/v1/path` does not exist on the deployed API yet; content that is
 * not ready means the seed has not run. Both are expected for a while after a web deploy, and
 * neither is the user's problem.
 */
export function pathStatus(model: PathModel | null, error: unknown): PathStatus {
  if (model) return model.view.contentReady ? "ready" : "unavailable";
  if (error instanceof ApiClientError && error.status === 404) return "unavailable";
  if (error) return "error";
  return "loading";
}

/**
 * The user's Path progress as the API sends it (`GET /v1/path`), in the cache every Path screen
 * shares. `fresh` asks again on every mount: for a screen that must not judge from a copy made
 * before the user's last recording.
 */
export function usePathProgress({ enabled = true, fresh = false } = {}) {
  const api = useApi();
  return useQuery({
    queryKey: pathKey,
    queryFn: () => api.getPath(),
    enabled,
    refetchOnMount: fresh ? "always" : true,
    // A missing route stays missing: don't make the user wait for a second 404.
    retry: (failures, error) =>
      !(error instanceof ApiClientError && error.status === 404) && failures < 1,
  });
}

/**
 * The Path for the signed-in user, from three API calls (me, courses, path). `me` and `courses`
 * share their cache with the other learning screens.
 */
export function usePathData(): PathData {
  const api = useApi();
  const me = useQuery({ queryKey: learnKeys.me, queryFn: () => api.getMe() });
  const courses = useQuery({ queryKey: learnKeys.courses, queryFn: () => api.getCourses() });
  const path = usePathProgress();

  const model = useMemo(
    () =>
      me.data && courses.data && path.data
        ? toPathModel(courses.data, path.data, me.data.entitlements.plan)
        : null,
    [me.data, courses.data, path.data],
  );

  // The path's error first: its 404 must win over another request failing at the same time.
  const status = pathStatus(model, path.error ?? me.error ?? courses.error);
  const isFetching = me.isFetching || courses.isFetching || path.isFetching;
  const refetch = () => {
    // Only what failed: the requests that answered are still good.
    for (const query of [me, courses, path]) if (query.isError) void query.refetch();
  };
  if (status === "ready") {
    // `pathStatus` answers "ready" only with a model; the check is for the compiler.
    return model
      ? { status, model, isFetching, refetch }
      : { status: "loading", model: null, isFetching, refetch };
  }
  return { status, model: null, isFetching, refetch };
}
