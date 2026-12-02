"use client";

import { adminApi, type AdminApi } from "./api";

/**
 * The admin API client for client components. Every call goes through this app's /api/admin
 * proxy, which adds the session cookie's token on the server, so there is nothing per-user to wire
 * here. A hook all the same: the funnel editor's components ask for the client this way, and
 * their tests swap it for a fake with `vi.mock("@/lib/use-admin-api")`.
 */
export function useApi(): AdminApi {
  return adminApi;
}
