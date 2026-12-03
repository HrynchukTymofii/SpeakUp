import {
  AdminAssetResponseSchema,
  AdminAssetsResponseSchema,
  CreateAssetResponseSchema,
  type AdminAssetResponse,
  type AdminAssetsResponse,
  type CreateAssetBody,
  type CreateAssetResponse,
  type FunnelAssetKind,
  AdminFunnelDetailResponseSchema,
  AdminFunnelPresenceResponseSchema,
  AdminScreensResponseSchema,
  LEGACY_PLAN_ID,
  AdminPlanResponseSchema,
  AdminPlansResponseSchema,
  AdminFunnelResponseSchema,
  AdminFunnelVersionsResponseSchema,
  AdminFunnelsResponseSchema,
  ApiErrorSchema,
  FunnelInsightsResponseSchema,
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
  type AdminFunnelDetailResponse,
  type AdminFunnelPresenceResponse,
  type AdminScreensResponse,
  type AdminPlanResponse,
  type AdminPlansResponse,
  type CreatePlanBody,
  type UpdatePlanBody,
  type AdminFunnelResponse,
  type AdminFunnelVersionsResponse,
  type FunnelInsightsDays,
  type FunnelInsightsResponse,
  type EditableFunnelDefinition,
  type AdminFunnelsResponse,
  type DuplicateFunnelBody,
  type FunnelStatus,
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
  /**
   * The token the last request carried. A leave sent while the page is being closed can't wait
   * for `getToken()` (the page may be gone first), so it reuses this one.
   */
  let lastToken: string | null = null;
  const url = (path: string) => `${publicEnv.NEXT_PUBLIC_API_URL}${path}`;

  /** Sends the request; resolves with the JSON body (null for a 204), throws for a non-2xx. */
  async function send(path: string, init: RequestInit = {}): Promise<unknown> {
    const token = await getToken();
    lastToken = token;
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
  const presencePath = (slug: string) => `/v1/admin/funnels/${encodeURIComponent(slug)}/presence`;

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

    // Funnel admin (admins only: everyone else gets 403 FORBIDDEN).
    getAdminFunnels: (): Promise<AdminFunnelsResponse> =>
      request("/v1/admin/funnels", AdminFunnelsResponseSchema),
    setFunnelStatus: (slug: string, status: FunnelStatus): Promise<AdminFunnelResponse> =>
      request(`/v1/admin/funnels/${encodeURIComponent(slug)}/status`, AdminFunnelResponseSchema, {
        method: "PATCH",
        body: JSON.stringify({ status }),
      }),
    createFunnel: (body: DuplicateFunnelBody): Promise<AdminFunnelResponse> =>
      request("/v1/admin/funnels", AdminFunnelResponseSchema, {
        method: "POST",
        body: JSON.stringify(body),
      }),
    duplicateFunnel: (slug: string, body: DuplicateFunnelBody): Promise<AdminFunnelResponse> =>
      request(
        `/v1/admin/funnels/${encodeURIComponent(slug)}/duplicate`,
        AdminFunnelResponseSchema,
        {
          method: "POST",
          body: JSON.stringify(body),
        },
      ),
    // Funnel editor: the draft is what the admin edits; publish makes it what visitors see.
    getAdminFunnel: (slug: string): Promise<AdminFunnelDetailResponse> =>
      request(`/v1/admin/funnels/${encodeURIComponent(slug)}`, AdminFunnelDetailResponseSchema),
    // `expectedUpdatedAt`: the funnel's updatedAt as loaded; a write made meanwhile → 409.
    saveFunnelDraft: (
      slug: string,
      definition: EditableFunnelDefinition,
      expectedUpdatedAt: string,
    ): Promise<AdminFunnelDetailResponse> =>
      request(
        `/v1/admin/funnels/${encodeURIComponent(slug)}/draft`,
        AdminFunnelDetailResponseSchema,
        { method: "PUT", body: JSON.stringify({ definition, expectedUpdatedAt }) },
      ),
    discardFunnelDraft: (
      slug: string,
      expectedUpdatedAt: string,
    ): Promise<AdminFunnelDetailResponse> =>
      request(
        `/v1/admin/funnels/${encodeURIComponent(slug)}/draft?expectedUpdatedAt=${encodeURIComponent(expectedUpdatedAt)}`,
        AdminFunnelDetailResponseSchema,
        { method: "DELETE" },
      ),
    publishFunnel: (slug: string, expectedUpdatedAt: string): Promise<AdminFunnelDetailResponse> =>
      request(
        `/v1/admin/funnels/${encodeURIComponent(slug)}/publish`,
        AdminFunnelDetailResponseSchema,
        { method: "POST", body: JSON.stringify({ expectedUpdatedAt }) },
      ),
    // Insights: sessions per node and wire, and per split branch, over the last `days` days.
    getFunnelInsights: (slug: string, days: FunnelInsightsDays): Promise<FunnelInsightsResponse> =>
      request(
        `/v1/admin/funnels/${encodeURIComponent(slug)}/insights?days=${days}`,
        FunnelInsightsResponseSchema,
      ),
    // Version history: every published version, newest first. Rollback publishes one again, as a
    // new version (refused with 409 when the funnel changed since `expectedUpdatedAt`).
    getFunnelVersions: (slug: string): Promise<AdminFunnelVersionsResponse> =>
      request(
        `/v1/admin/funnels/${encodeURIComponent(slug)}/versions`,
        AdminFunnelVersionsResponseSchema,
      ),
    rollbackFunnel: (
      slug: string,
      version: number,
      expectedUpdatedAt: string,
    ): Promise<AdminFunnelDetailResponse> =>
      request(
        `/v1/admin/funnels/${encodeURIComponent(slug)}/rollback`,
        AdminFunnelDetailResponseSchema,
        { method: "POST", body: JSON.stringify({ version, expectedUpdatedAt }) },
      ),

    // Funnel media (admins only): upload = create (pending + pre-signed POST) → S3 → complete.
    getAdminAssets: (kind?: FunnelAssetKind): Promise<AdminAssetsResponse> =>
      request(`/v1/admin/assets${kind ? `?kind=${kind}` : ""}`, AdminAssetsResponseSchema),
    createAsset: (body: CreateAssetBody): Promise<CreateAssetResponse> =>
      request("/v1/admin/assets", CreateAssetResponseSchema, {
        method: "POST",
        body: JSON.stringify(body),
      }),
    completeAsset: (id: string): Promise<AdminAssetResponse> =>
      request(`/v1/admin/assets/${encodeURIComponent(id)}/complete`, AdminAssetResponseSchema, {
        method: "POST",
      }),

    // Plan catalog (admins only): what paywalls and /pricing sell.
    getAdminPlans: (): Promise<AdminPlansResponse> =>
      request("/v1/admin/plans", AdminPlansResponseSchema),
    createPlan: (body: CreatePlanBody): Promise<AdminPlanResponse> =>
      request("/v1/admin/plans", AdminPlanResponseSchema, {
        method: "POST",
        body: JSON.stringify(body),
      }),
    updatePlan: (id: string, body: UpdatePlanBody): Promise<AdminPlanResponse> =>
      request(`/v1/admin/plans/${encodeURIComponent(id)}`, AdminPlanResponseSchema, {
        method: "PATCH",
        body: JSON.stringify(body),
      }),
    archivePlan: (id: string, archived: boolean): Promise<AdminPlanResponse> =>
      request(`/v1/admin/plans/${encodeURIComponent(id)}/archive`, AdminPlanResponseSchema, {
        method: "POST",
        body: JSON.stringify({ archived }),
      }),

    // Screen library: every funnel's screens, and the team's stars (answers are 204).
    getAdminScreens: (): Promise<AdminScreensResponse> =>
      request("/v1/admin/screens", AdminScreensResponseSchema),
    setScreenStar: async (slug: string, nodeId: string, starred: boolean): Promise<void> => {
      const path = `/v1/admin/screens/${encodeURIComponent(slug)}/${encodeURIComponent(nodeId)}/star`;
      await send(path, { method: starred ? "PUT" : "DELETE" });
    },

    // Funnel presence: the editor tells other admins it has a funnel open (answers are 204).
    heartbeatFunnelPresence: async (slug: string): Promise<void> => {
      await send(presencePath(slug), { method: "PUT", body: "{}" });
    },
    getFunnelPresence: (): Promise<AdminFunnelPresenceResponse> =>
      request("/v1/admin/funnel-presence", AdminFunnelPresenceResponseSchema),
    /**
     * `keepalive`: for `pagehide`. The request is started synchronously, before this returns, with
     * the last token sent (asking Clerk for one would be too late), and outlives the page. Bearer,
     * not a beacon: `sendBeacon` can't set `Authorization`, and the API has no cookie session.
     */
    leaveFunnelPresence: async (
      slug: string,
      { keepalive = false }: { keepalive?: boolean } = {},
    ): Promise<void> => {
      if (!keepalive) {
        await send(presencePath(slug), { method: "DELETE" });
        return;
      }
      const headers: Record<string, string> = {};
      if (lastToken) headers.Authorization = `Bearer ${lastToken}`;
      await fetch(url(presencePath(slug)), { method: "DELETE", keepalive: true, headers });
    },
  };
}

export type ApiClient = ReturnType<typeof createApiClient>;
