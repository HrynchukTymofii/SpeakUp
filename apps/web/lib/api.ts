import {
  LEGACY_PLAN_ID,
  ApiErrorSchema,
  AttemptDetailResponseSchema,
  AttemptResponseSchema,
  AttemptsListResponseSchema,
  BillingPlansResponseSchema,
  CheckoutResponseSchema,
  ClaimFunnelResponseSchema,
  CoursesResponseSchema,
  CreateAttemptResponseSchema,
  ExerciseResponseSchema,
  LessonResponseSchema,
  MeResponseSchema,
  PortalResponseSchema,
  PathResponseSchema,
  NextTopicResponseSchema,
  PracticeExercisesResponseSchema,
  type AttemptDetailResponse,
  type AttemptResponse,
  type AttemptsListResponse,
  type BillingPlansResponse,
  type CheckoutResponse,
  type PortalResponse,
  type PathResponse,
  type DailyGoalMinutes,
  type NextTopicResponse,
  type PracticeMode,
  type PracticeExercisesResponse,
  type ClaimFunnelResponse,
  type CoursesResponse,
  type CreateAttemptBody,
  type CreateAttemptResponse,
  type ExerciseResponse,
  type LessonResponse,
  type MeResponse,
  type SubmitAttemptBody,
  type UpdateOnboardingBody,
} from "@speakup/shared";
import type { z } from "zod";
import { publicEnv } from "./env";

/** Thrown for any non-2xx response. `code` comes from the API's standard error body. */
export class ApiClientError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly requestId?: string,
  ) {
    super(message);
    this.name = "ApiClientError";
  }
}

/**
 * The device's IANA time zone ("Europe/Kyiv"), or undefined where it is unknown. The Path counts
 * "today" and the streak in the user's local days; without a zone the API counts in UTC.
 */
export function deviceTimeZone(): string | undefined {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || undefined;
  } catch {
    return undefined;
  }
}

/** Returns the current Clerk session token, or null when signed out. */
export type GetToken = () => Promise<string | null>;

/**
 * Small typed client for apps/api (SPEC §11). Framework-agnostic on purpose: it takes a
 * `getToken` function instead of calling Clerk hooks, so the same code can later run in the
 * Expo app (which gets its token differently).
 *
 * Every response is parsed with the shared Zod schema: if the API and web ever disagree on
 * a shape, we get a clear error here instead of `undefined` deep inside a component.
 */
export function createApiClient(getToken: GetToken) {
  const url = (path: string) => `${publicEnv.NEXT_PUBLIC_API_URL}${path}`;

  /** Sends the request; resolves with the JSON body (null for a 204), throws for a non-2xx. */
  async function send(path: string, init: RequestInit = {}): Promise<unknown> {
    const token = await getToken();
    const headers = new Headers(init.headers);
    if (token) headers.set("Authorization", `Bearer ${token}`);
    if (init.body) headers.set("Content-Type", "application/json");

    const res = await fetch(url(path), { ...init, headers });
    const json: unknown = res.status === 204 ? null : await res.json().catch(() => null);

    if (!res.ok) {
      const parsed = ApiErrorSchema.safeParse(json);
      if (parsed.success) {
        const { code, message, requestId } = parsed.data.error;
        throw new ApiClientError(res.status, code, message, requestId);
      }
      throw new ApiClientError(res.status, "UNKNOWN", `Request failed (${res.status})`);
    }
    return json;
  }

  async function request<S extends z.ZodType>(
    path: string,
    schema: S,
    init: RequestInit = {},
  ): Promise<z.infer<S>> {
    return schema.parse(await send(path, init));
  }

  const tzQuery = (tz?: string) => (tz ? `?tz=${encodeURIComponent(tz)}` : "");

  return {
    getMe: (): Promise<MeResponse> => request("/v1/me", MeResponseSchema),
    saveOnboarding: (body: UpdateOnboardingBody): Promise<MeResponse> =>
      request("/v1/me/onboarding", MeResponseSchema, {
        method: "PUT",
        body: JSON.stringify(body),
      }),
    getCourses: (): Promise<CoursesResponse> => request("/v1/courses", CoursesResponseSchema),
    getLesson: (slug: string): Promise<LessonResponse> =>
      request(`/v1/lessons/${encodeURIComponent(slug)}`, LessonResponseSchema),
    getBaselineExercise: (): Promise<ExerciseResponse> =>
      request("/v1/exercises/baseline", ExerciseResponseSchema),
    getPracticeExercises: (): Promise<PracticeExercisesResponse> =>
      request("/v1/exercises/practice", PracticeExercisesResponseSchema),
    /** A practice mode's exercise and a topic the user hasn't answered (`skip` = pass on one). */
    getNextTopic: (mode: PracticeMode, skip?: string): Promise<NextTopicResponse> =>
      request(
        `/v1/practice/${mode}/next${skip ? `?skip=${encodeURIComponent(skip)}` : ""}`,
        NextTopicResponseSchema,
      ),
    /** The user's practice history, newest first (progress, streak, profile, suggestions). */
    getAttempts: (limit = 100): Promise<AttemptsListResponse> =>
      request(`/v1/attempts?limit=${limit}`, AttemptsListResponseSchema),

    /** The user's Path progress: goal, today's minutes, streak, completed and big exercises. */
    getPath: (tz = deviceTimeZone()): Promise<PathResponse> =>
      request(`/v1/path${tzQuery(tz)}`, PathResponseSchema),
    /**
     * Saves the daily goal. Answers the Path again in the same time zone as `getPath`, because
     * "goal met" and the streak depend on the goal.
     */
    saveDailyGoal: (minutes: DailyGoalMinutes, tz = deviceTimeZone()): Promise<PathResponse> =>
      request(`/v1/path/daily-goal${tzQuery(tz)}`, PathResponseSchema, {
        method: "PUT",
        body: JSON.stringify({ minutes }),
      }),

    createAttempt: (body: CreateAttemptBody): Promise<CreateAttemptResponse> =>
      request("/v1/attempts", CreateAttemptResponseSchema, {
        method: "POST",
        body: JSON.stringify(body),
      }),
    submitAttempt: (id: string, body: SubmitAttemptBody): Promise<AttemptResponse> =>
      request(`/v1/attempts/${encodeURIComponent(id)}/submit`, AttemptResponseSchema, {
        method: "POST",
        body: JSON.stringify(body),
      }),
    /** Attach the anonymous funnel session + baseline to the signed-in user (idempotent). */
    claimFunnel: (guestToken: string): Promise<ClaimFunnelResponse> =>
      request("/v1/funnel/claim", ClaimFunnelResponseSchema, {
        method: "POST",
        body: JSON.stringify({ guestToken }),
      }),
    /** The /pricing plans, or with `ids` a funnel paywall's own (unknown/archived left out). */
    getBillingPlans: (ids?: readonly string[]): Promise<BillingPlansResponse> =>
      request(
        `/v1/billing/plans${ids && ids.length > 0 ? `?ids=${encodeURIComponent(ids.join(","))}` : ""}`,
        BillingPlansResponseSchema,
      ),
    /**
     * Checkout data for one plan; the API sells it only if a page offered it to this user. The
     * legacy plan is asked for the old way, which the API from before the catalog accepts too.
     */
    startCheckout: (planId: string): Promise<CheckoutResponse> =>
      request("/v1/billing/checkout", CheckoutResponseSchema, {
        method: "POST",
        body: JSON.stringify(planId === LEGACY_PLAN_ID ? { plan: LEGACY_PLAN_ID } : { planId }),
      }),
    openPortal: (): Promise<PortalResponse> =>
      request("/v1/billing/portal", PortalResponseSchema, { method: "POST" }),
    /** `waitSeconds`: let the API hold the request until the worker changes the attempt. */
    getAttempt: (id: string, waitSeconds = 0): Promise<AttemptDetailResponse> =>
      request(
        `/v1/attempts/${encodeURIComponent(id)}${waitSeconds > 0 ? `?wait=${waitSeconds}` : ""}`,
        AttemptDetailResponseSchema,
      ),
  };
}

export type ApiClient = ReturnType<typeof createApiClient>;
