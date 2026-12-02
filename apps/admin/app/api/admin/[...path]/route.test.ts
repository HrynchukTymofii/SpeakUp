import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DELETE, GET, PATCH, POST, PUT } from "./route";

const ORIGIN = "http://localhost:3400";

function call(
  path: string,
  init: { method?: string; headers?: Record<string, string>; body?: string } = {},
) {
  const method = init.method ?? "GET";
  return new NextRequest(`${ORIGIN}${path}`, {
    method,
    headers: {
      cookie: "speakup_admin=tok123; other=browser-secret",
      ...(method === "GET" ? {} : { origin: ORIGIN, "sec-fetch-site": "same-origin" }),
      ...init.headers,
    },
    body: init.body,
  });
}

const handlers = { GET, POST, PUT, PATCH, DELETE } as const;
/**
 * Calls the handler as Next does: `params.path` is the raw path after /api/admin/, split and
 * percent-decoded (so "%2e%2e" arrives as ".."), while request.url may be normalized.
 */
const send = (request: NextRequest, rawPath?: string) => {
  const raw = (rawPath ?? new URL(request.url).pathname).replace(/^\/api\/admin\/?/, "");
  const path = raw === "" ? [] : raw.split("/").map((s) => decodeURIComponent(s));
  return handlers[request.method as keyof typeof handlers](request, {
    params: Promise.resolve({ path }),
  });
};

const fetchMock = vi.fn();
beforeEach(() => {
  vi.stubEnv("API_URL", "http://api.test");
  vi.stubEnv("ADMIN_APP_SECRET", "the-admin-app-secret-of-32-chars-or-more");
  vi.stubGlobal("fetch", fetchMock);
  fetchMock.mockImplementation(
    async () =>
      new Response(JSON.stringify({ plans: [] }), {
        status: 200,
        headers: { "content-type": "application/json", "set-cookie": "api=1" },
      }),
  );
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  fetchMock.mockReset();
});

describe("/api/admin/* proxy", () => {
  it("forwards a GET to /v1/admin with the admin token from the cookie", async () => {
    const res = await send(call("/api/admin/funnels/quiz/insights?days=7"));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ plans: [] });
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(res.headers.get("set-cookie")).toBeNull();

    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe("http://api.test/v1/admin/funnels/quiz/insights?days=7");
    expect(init.method).toBe("GET");
    expect(new Headers(init.headers).get("authorization")).toBe("Admin tok123");
  });

  it("never forwards the browser's cookies, Authorization or other headers", async () => {
    await send(
      call("/api/admin/plans", {
        method: "POST",
        headers: {
          authorization: "Bearer clerk-token",
          "content-type": "application/json",
          "x-forwarded-host": "evil.example",
        },
        body: JSON.stringify({ archived: true }),
      }),
    );
    const headers = new Headers(fetchMock.mock.calls[0]![1].headers);
    expect([...headers.keys()].sort()).toEqual(["accept", "authorization", "content-type"]);
    expect(headers.get("authorization")).toBe("Admin tok123");
    expect(headers.get("content-type")).toBe("application/json");
    expect(fetchMock.mock.calls[0]![1].body).toBe(JSON.stringify({ archived: true }));
  });

  it("refuses a change without a same-origin Origin", async () => {
    for (const headers of <Record<string, string>[]>[
      { origin: "https://evil.example" },
      { origin: "" },
      { "sec-fetch-site": "cross-site" },
      { "sec-fetch-site": "same-site" },
    ]) {
      for (const method of ["POST", "PUT", "PATCH", "DELETE"]) {
        const res = await send(call("/api/admin/plans", { method, headers, body: "{}" }));
        expect(res.status, `${method} ${JSON.stringify(headers)}`).toBe(403);
      }
    }
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("refuses paths that could leave /v1/admin", async () => {
    for (const path of [
      "/api/admin/plans/..",
      "/api/admin/plans/%2e%2e/x",
      "/api/admin/%2E%2E/billing/plans",
      "/api/admin/plans%2F..%2Fx",
      "/api/admin/plans//x",
      "/api/admin/",
      "/api/admin/plans/./x",
      "/api/admin/pla ns",
      "/api/admin/plans/%00",
    ]) {
      const res = await send(call(path), path);
      expect([400, 404], path).toContain(res.status);
    }
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("answers 401 without calling the API when there is no session cookie", async () => {
    const res = await send(call("/api/admin/plans", { headers: { cookie: "" } }));
    expect(res.status).toBe(401);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("clears the session cookie when the API answers 401", async () => {
    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify({ error: { code: "UNAUTHORIZED", message: "Sign in", requestId: "r" } }),
        { status: 401, headers: { "content-type": "application/json" } },
      ),
    );
    const res = await send(call("/api/admin/plans"));
    expect(res.status).toBe(401);
    expect(res.headers.get("set-cookie")).toMatch(/^speakup_admin=;.*Max-Age=0/);
  });

  it("refuses a body over 100 KB with 413", async () => {
    const big = JSON.stringify({ x: "a".repeat(100 * 1024) });
    const res = await send(
      call("/api/admin/funnels/quiz/draft", {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: big,
      }),
    );
    expect(res.status).toBe(413);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("passes a 204 through without a body", async () => {
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 204 }));
    const res = await send(call("/api/admin/screens/x/stars", { method: "DELETE" }));
    expect(res.status).toBe(204);
    expect(await res.text()).toBe("");
  });

  it("answers 502 when the API can't be reached", async () => {
    fetchMock.mockRejectedValueOnce(new TypeError("fetch failed"));
    expect((await send(call("/api/admin/plans"))).status).toBe(502);
  });
});
