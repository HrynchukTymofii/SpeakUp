"use client";

import { MutationCache, QueryCache, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useState, type ReactNode } from "react";
import { ApiClientError } from "./api";
import { loginPath } from "./local-path";

/**
 * A 401 from the admin proxy means the session cookie is gone or no longer accepted (expired,
 * password changed, email removed from ADMIN_EMAILS); the proxy already cleared it. Send the
 * admin to sign in again, back to this page afterwards.
 */
function toLoginOn401(error: unknown) {
  if (error instanceof ApiClientError && error.status === 401) {
    window.location.assign(loginPath(window.location.pathname + window.location.search));
  }
}

/**
 * The QueryClient lives in state (not at module level) so each browser session gets its own
 * cache and nothing is shared between requests during SSR.
 */
export function QueryProvider({ children }: { children: ReactNode }) {
  const [queryClient] = useState(
    () =>
      new QueryClient({
        queryCache: new QueryCache({ onError: toLoginOn401 }),
        mutationCache: new MutationCache({ onError: toLoginOn401 }),
        defaultOptions: { queries: { staleTime: 30_000, retry: 1 } },
      }),
  );
  return <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>;
}
