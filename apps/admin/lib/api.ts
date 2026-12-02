import {
  AdminAssetResponseSchema,
  AdminAssetsResponseSchema,
  AdminFunnelDetailResponseSchema,
  AdminFunnelPresenceResponseSchema,
  AdminFunnelResponseSchema,
  AdminFunnelsResponseSchema,
  AdminFunnelVersionsResponseSchema,
  AdminScreensResponseSchema,
  CreateAssetBodySchema,
  CreateAssetResponseSchema,
  DuplicateFunnelBodySchema,
  FunnelInsightsResponseSchema,
  FunnelPresenceBodySchema,
  FunnelWriteGuardSchema,
  RollbackFunnelBodySchema,
  UpdateFunnelStatusBodySchema,
  type AdminAssetResponse,
  type AdminAssetsResponse,
  type AdminFunnelDetailResponse,
  type AdminFunnelPresenceResponse,
  type AdminFunnelResponse,
  type AdminFunnelsResponse,
  type AdminFunnelVersionsResponse,
  type AdminScreensResponse,
  type CreateAssetBody,
  type CreateAssetResponse,
  type DuplicateFunnelBody,
  type EditableFunnelDefinition,
  type FunnelAssetKind,
  type FunnelInsightsDays,
  type FunnelInsightsResponse,
  type FunnelStatus,
  AdminPlanResponseSchema,
  AdminPlansResponseSchema,
  AdminSessionResponseSchema,
  ApiErrorSchema,
  ArchivePlanBodySchema,
  BillingPlansResponseSchema,
  PAYWALL_PLANS_MAX,
  CreatePlanBodySchema,
  UpdatePlanBodySchema,
  type AdminPlanResponse,
  type AdminPlansResponse,
  type AdminSessionResponse,
  type BillingPlansResponse,
  type CreatePlanBody,
  type UpdatePlanBody,
} from "@speakup/shared";
import type { z } from "zod";

/** Thrown for any non-2xx answer. `code` comes from the API's standard error body. */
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

type Fetch = (url: string, init?: RequestInit) => Promise<Response>;

/**
 * Typed client for the admin API, as the browser reaches it: through this app's own proxy
 * (`/api/admin/*` → `${API_URL}/v1/admin/*`, app/api/admin/[...path]/route.ts), which adds the
 * admin token from the httpOnly cookie. The browser never holds the token and never calls the API.
 * Bodies are checked with the shared schema before they leave, answers when they come back.
 */
export function createAdminApi(fetchImpl: Fetch = (url, init) => fetch(url, init)) {
  async function send(path: string, init: RequestInit = {}): Promise<unknown> {
    const headers = new Headers(init.headers);
    if (init.body) headers.set("Content-Type", "application/json");
    const res = await fetchImpl(path, { ...init, headers, credentials: "same-origin" });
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
    return schema.parse(await send(`/api/admin${path}`, init));
  }

  const body = <S extends z.ZodType>(schema: S, value: z.input<S>) =>
    JSON.stringify(schema.parse(value));

  const funnelPath = (slug: string, rest = "") => `/funnels/${encodeURIComponent(slug)}${rest}`;
  const presencePath = (slug: string) => `/api/admin${funnelPath(slug, "/presence")}`;

  return {
    /**
     * What the given plans cost now (Stripe, as the API works it out), through
     * app/api/billing-plans/route.ts; the API takes a few ids per call, so larger lists are split.
     */
    getPlanPricing: async (ids: readonly string[]): Promise<BillingPlansResponse> => {
      const batches: string[][] = [];
      for (let i = 0; i < ids.length; i += PAYWALL_PLANS_MAX) {
        batches.push(ids.slice(i, i + PAYWALL_PLANS_MAX));
      }
      const answers = await Promise.all(
        batches.map(async (batch) =>
          BillingPlansResponseSchema.parse(
            await send(`/api/billing-plans?ids=${encodeURIComponent(batch.join(","))}`),
          ),
        ),
      );
      return { plans: answers.flatMap((answer) => answer.plans) };
    },

    /** Who is signed in, and until when. */
    getSession: (): Promise<AdminSessionResponse> =>
      request("/session", AdminSessionResponseSchema),

    // Plan catalog: what paywalls and /pricing sell.
    getAdminPlans: (): Promise<AdminPlansResponse> => request("/plans", AdminPlansResponseSchema),
    createPlan: async (value: CreatePlanBody): Promise<AdminPlanResponse> =>
      request("/plans", AdminPlanResponseSchema, {
        method: "POST",
        body: body(CreatePlanBodySchema, value),
      }),
    updatePlan: async (id: string, value: UpdatePlanBody): Promise<AdminPlanResponse> =>
      request(`/plans/${encodeURIComponent(id)}`, AdminPlanResponseSchema, {
        method: "PATCH",
        body: body(UpdatePlanBodySchema, value),
      }),
    archivePlan: async (id: string, archived: boolean): Promise<AdminPlanResponse> =>
      request(`/plans/${encodeURIComponent(id)}/archive`, AdminPlanResponseSchema, {
        method: "POST",
        body: body(ArchivePlanBodySchema, { archived }),
      }),

    // Funnels: the list, status, new and duplicate.
    getAdminFunnels: (): Promise<AdminFunnelsResponse> =>
      request("/funnels", AdminFunnelsResponseSchema),
    setFunnelStatus: async (slug: string, status: FunnelStatus): Promise<AdminFunnelResponse> =>
      request(funnelPath(slug, "/status"), AdminFunnelResponseSchema, {
        method: "PATCH",
        body: body(UpdateFunnelStatusBodySchema, { status }),
      }),
    createFunnel: async (value: DuplicateFunnelBody): Promise<AdminFunnelResponse> =>
      request("/funnels", AdminFunnelResponseSchema, {
        method: "POST",
        body: body(DuplicateFunnelBodySchema, value),
      }),
    duplicateFunnel: async (
      slug: string,
      value: DuplicateFunnelBody,
    ): Promise<AdminFunnelResponse> =>
      request(funnelPath(slug, "/duplicate"), AdminFunnelResponseSchema, {
        method: "POST",
        body: body(DuplicateFunnelBodySchema, value),
      }),

    // Funnel editor: the draft is what the admin edits; publish makes it what visitors see.
    getAdminFunnel: (slug: string): Promise<AdminFunnelDetailResponse> =>
      request(funnelPath(slug), AdminFunnelDetailResponseSchema),
    /**
     * `expectedUpdatedAt`: the funnel's updatedAt as loaded; a write made meanwhile → 409. The
     * draft itself is checked by the API, which answers each problem with its path for the editor
     * to mark; checking it here too would turn those answers into one unexplained throw.
     */
    saveFunnelDraft: async (
      slug: string,
      definition: EditableFunnelDefinition,
      expectedUpdatedAt: string,
    ): Promise<AdminFunnelDetailResponse> =>
      request(funnelPath(slug, "/draft"), AdminFunnelDetailResponseSchema, {
        method: "PUT",
        body: JSON.stringify({
          definition,
          ...FunnelWriteGuardSchema.parse({ expectedUpdatedAt }),
        }),
      }),
    discardFunnelDraft: async (
      slug: string,
      expectedUpdatedAt: string,
    ): Promise<AdminFunnelDetailResponse> => {
      const guard = FunnelWriteGuardSchema.parse({ expectedUpdatedAt });
      const query = `?expectedUpdatedAt=${encodeURIComponent(guard.expectedUpdatedAt)}`;
      return request(funnelPath(slug, `/draft${query}`), AdminFunnelDetailResponseSchema, {
        method: "DELETE",
      });
    },
    publishFunnel: async (
      slug: string,
      expectedUpdatedAt: string,
    ): Promise<AdminFunnelDetailResponse> =>
      request(funnelPath(slug, "/publish"), AdminFunnelDetailResponseSchema, {
        method: "POST",
        body: body(FunnelWriteGuardSchema, { expectedUpdatedAt }),
      }),
    // Insights: sessions per node and wire, and per split branch, over the last `days` days.
    getFunnelInsights: (slug: string, days: FunnelInsightsDays): Promise<FunnelInsightsResponse> =>
      request(funnelPath(slug, `/insights?days=${days}`), FunnelInsightsResponseSchema),
    // Version history: every published version, newest first. Rollback publishes one again, as a
    // new version (refused with 409 when the funnel changed since `expectedUpdatedAt`).
    getFunnelVersions: (slug: string): Promise<AdminFunnelVersionsResponse> =>
      request(funnelPath(slug, "/versions"), AdminFunnelVersionsResponseSchema),
    rollbackFunnel: async (
      slug: string,
      version: number,
      expectedUpdatedAt: string,
    ): Promise<AdminFunnelDetailResponse> =>
      request(funnelPath(slug, "/rollback"), AdminFunnelDetailResponseSchema, {
        method: "POST",
        body: body(RollbackFunnelBodySchema, { version, expectedUpdatedAt }),
      }),

    // Funnel media: create (pending + pre-signed POST) → upload straight to S3 → complete.
    getAdminAssets: (kind?: FunnelAssetKind): Promise<AdminAssetsResponse> =>
      request(`/assets${kind ? `?kind=${kind}` : ""}`, AdminAssetsResponseSchema),
    createAsset: async (value: CreateAssetBody): Promise<CreateAssetResponse> =>
      request("/assets", CreateAssetResponseSchema, {
        method: "POST",
        body: body(CreateAssetBodySchema, value),
      }),
    completeAsset: (id: string): Promise<AdminAssetResponse> =>
      request(`/assets/${encodeURIComponent(id)}/complete`, AdminAssetResponseSchema, {
        method: "POST",
      }),

    // Screen library: every funnel's screens, and the team's stars (answers are 204).
    getAdminScreens: (): Promise<AdminScreensResponse> =>
      request("/screens", AdminScreensResponseSchema),
    setScreenStar: async (slug: string, nodeId: string, starred: boolean): Promise<void> => {
      const path = `/screens/${encodeURIComponent(slug)}/${encodeURIComponent(nodeId)}/star`;
      await send(`/api/admin${path}`, { method: starred ? "PUT" : "DELETE" });
    },

    // Funnel presence: the editor tells other admins it has a funnel open (answers are 204).
    heartbeatFunnelPresence: async (slug: string): Promise<void> => {
      await send(presencePath(slug), {
        method: "PUT",
        body: body(FunnelPresenceBodySchema, {}),
      });
    },
    getFunnelPresence: (): Promise<AdminFunnelPresenceResponse> =>
      request("/funnel-presence", AdminFunnelPresenceResponseSchema),
    /**
     * `keepalive`: for `pagehide`. The request starts synchronously, before this returns, and
     * outlives the page. The session cookie goes with it (same origin): no token to wait for.
     */
    leaveFunnelPresence: async (
      slug: string,
      { keepalive = false }: { keepalive?: boolean } = {},
    ): Promise<void> => {
      if (!keepalive) {
        await send(presencePath(slug), { method: "DELETE" });
        return;
      }
      await fetchImpl(presencePath(slug), {
        method: "DELETE",
        keepalive: true,
        credentials: "same-origin",
      });
    },
  };
}

export type AdminApi = ReturnType<typeof createAdminApi>;

/** The client the screens use. */
export const adminApi = createAdminApi();
