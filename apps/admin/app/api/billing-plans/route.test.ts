import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GET } from "./route";

const fetchMock = vi.fn();
beforeEach(() => {
  vi.stubEnv("API_URL", "http://api.test");
  vi.stubEnv("ADMIN_APP_SECRET", "the-admin-app-secret-of-32-chars-or-more");
  vi.stubGlobal("fetch", fetchMock);
  fetchMock.mockResolvedValue(
    new Response(JSON.stringify({ plans: [] }), {
      headers: { "content-type": "application/json" },
    }),
  );
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  fetchMock.mockReset();
});

const get = (query: string, cookie = "speakup_admin=tok") =>
  GET(new NextRequest(`http://localhost:3400/api/billing-plans${query}`, { headers: { cookie } }));

describe("GET /api/billing-plans", () => {
  it("reads the public plan prices for the given plans, without the admin token", async () => {
    const res = await get("?ids=weekly,yearly");
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe("http://api.test/v1/billing/plans?ids=weekly%2Cyearly");
    expect(new Headers(init.headers).get("authorization")).toBeNull();
  });

  it("is for signed-in admins only", async () => {
    expect((await get("?ids=weekly", "")).status).toBe(401);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("refuses missing, malformed or too many ids", async () => {
    for (const query of ["", "?ids=", "?ids=Weekly", "?ids=a,b,c,d,e", "?ids=a&ids=b"]) {
      expect((await get(query)).status, query).toBe(400);
    }
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
