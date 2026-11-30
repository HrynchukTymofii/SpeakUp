import {
  ApiErrorSchema,
  CreateAttemptResponseSchema,
  CreateFunnelSessionResponseSchema,
  ExerciseResponseSchema,
  FunnelAttemptStatusResponseSchema,
  FunnelCheckoutResponseSchema,
  FunnelOfferResponseSchema,
  FunnelResponseReadSchema,
  UpdateFunnelSessionResponseSchema,
  type CreateAttemptResponse,
  type CreateFunnelSessionBody,
  type CreateFunnelAttemptBody,
  type FunnelAttemptStatusResponse,
  type FunnelCheckoutBody,
  type SetFunnelEmailBody,
  type UpdateFunnelSessionBody,
} from "@speakup/shared";
import type { z } from "zod";
import { ApiClientError } from "@/lib/api";
import { publicEnv } from "@/lib/env";

/**
 * The funnel's anonymous API calls, authenticated with `Authorization: Guest <token>`.
 * (The claim call needs the Clerk token and lives in lib/api.ts.)
 */
async function guestRequest<S extends z.ZodType | null>(
  path: string,
  schema: S,
  init: RequestInit & { token?: string } = {},
): Promise<S extends z.ZodType ? z.infer<S> : void> {
  const headers = new Headers(init.headers);
  if (init.token) headers.set("Authorization", `Guest ${init.token}`);
  if (init.body) headers.set("Content-Type", "application/json");
  const res = await fetch(`${publicEnv.NEXT_PUBLIC_API_URL}${path}`, { ...init, headers });
  const json: unknown = res.status === 204 ? null : await res.json().catch(() => null);
  if (!res.ok) {
    const parsed = ApiErrorSchema.safeParse(json);
    if (parsed.success) {
      const { code, message, requestId } = parsed.data.error;
      throw new ApiClientError(res.status, code, message, requestId);
    }
    throw new ApiClientError(res.status, "UNKNOWN", `Request failed (${res.status})`);
  }
  return (schema ? schema.parse(json) : undefined) as S extends z.ZodType ? z.infer<S> : void;
}

export const funnelApi = {
  /** A published version of a funnel (immutable), for a visitor whose session is pinned to it. */
  getFunnelVersion: (slug: string, version: number) =>
    guestRequest(
      `/v1/funnels/${encodeURIComponent(slug)}?version=${version}`,
      FunnelResponseReadSchema,
    ),

  /**
   * The body (funnel shown + first-touch attribution) is optional: without it the request is
   * sent with no body at all, exactly like before funnels lived in the database.
   */
  createSession: (body?: CreateFunnelSessionBody) =>
    guestRequest("/v1/funnel/sessions", CreateFunnelSessionResponseSchema, {
      method: "POST",
      ...(body ? { body: JSON.stringify(body) } : {}),
    }),

  /** The session's split draws; null from an API older than splits (204, no body). */
  updateSession: (token: string, body: UpdateFunnelSessionBody) =>
    guestRequest("/v1/funnel/sessions/current", UpdateFunnelSessionResponseSchema.nullable(), {
      method: "PATCH",
      token,
      body: JSON.stringify(body),
    }),

  /** The email gate: 204, nothing to read back. */
  /** Starts (once) the paywall's countdown and says when it ends; null without a timer. */
  offer: (token: string) =>
    guestRequest("/v1/funnel/sessions/current/offer", FunnelOfferResponseSchema, {
      method: "POST",
      token,
    }),

  /** Stripe guest checkout: the Checkout page for a plan of this funnel's paywall. */
  checkout: (token: string, body: FunnelCheckoutBody) =>
    guestRequest("/v1/funnel/checkout", FunnelCheckoutResponseSchema, {
      method: "POST",
      token,
      body: JSON.stringify(body),
    }),

  setEmail: (token: string, body: SetFunnelEmailBody) =>
    guestRequest("/v1/funnel/sessions/current/email", null, {
      method: "PUT",
      token,
      body: JSON.stringify(body),
    }),

  createAttempt: (token: string, body: CreateFunnelAttemptBody): Promise<CreateAttemptResponse> =>
    guestRequest("/v1/funnel/attempts", CreateAttemptResponseSchema, {
      method: "POST",
      token,
      body: JSON.stringify(body),
    }),

  /** The speaking check for the session's saved goal (cache it under funnelExerciseKey, query-keys.ts). */
  getExercise: (token: string) =>
    guestRequest("/v1/funnel/exercise", ExerciseResponseSchema, { token }),

  submitAttempt: (token: string, id: string, durationMs: number) =>
    guestRequest(
      `/v1/funnel/attempts/${encodeURIComponent(id)}/submit`,
      FunnelAttemptStatusResponseSchema,
      { method: "POST", token, body: JSON.stringify({ durationMs }) },
    ),

  getAttemptStatus: (token: string, id: string): Promise<FunnelAttemptStatusResponse> =>
    guestRequest(
      `/v1/funnel/attempts/${encodeURIComponent(id)}`,
      FunnelAttemptStatusResponseSchema,
      {
        token,
      },
    ),
};
