import {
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
  };
}

export type AdminApi = ReturnType<typeof createAdminApi>;

/** The client the screens use. */
export const adminApi = createAdminApi();
