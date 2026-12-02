import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DELETE, POST } from "./route";

const ORIGIN = "http://localhost:3400";
const APP_SECRET = "the-admin-app-secret-of-32-chars-or-more";
const EXPIRES = new Date(Date.now() + 24 * 3600 * 1000).toISOString();

function login(body: unknown, headers: Record<string, string> = { origin: ORIGIN }) {
  return new NextRequest(`${ORIGIN}/api/session`, {
    method: "POST",
    headers: { "content-type": "application/json", ...headers },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}

const apiAnswer = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

const fetchMock = vi.fn();

beforeEach(() => {
  vi.stubEnv("API_URL", "http://api.test");
  vi.stubEnv("ADMIN_APP_SECRET", APP_SECRET);
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  fetchMock.mockReset();
});

describe("POST /api/session", () => {
  it("logs in through the API, keeps the token in an httpOnly cookie and never returns it", async () => {
    fetchMock.mockResolvedValue(
      apiAnswer({ token: "tok.secret", email: "a@example.com", expiresAt: EXPIRES }),
    );
    const res = await POST(login({ email: " A@Example.com ", password: "hunter2" }));

    expect(res.status).toBe(200);
    const text = await res.text();
    expect(text).not.toContain("tok.secret");
    expect(JSON.parse(text)).toEqual({ email: "a@example.com", expiresAt: EXPIRES });

    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe("http://api.test/v1/admin/session");
    expect(init.method).toBe("POST");
    expect(JSON.parse(init.body)).toEqual({ email: "a@example.com", password: "hunter2" });

    const cookie = res.headers.get("set-cookie") ?? "";
    expect(cookie).toMatch(/^speakup_admin=tok\.secret;/);
    expect(cookie).toMatch(/HttpOnly/i);
    expect(cookie).toMatch(/SameSite=lax/i);
    expect(cookie).toMatch(/Path=\//);
    const maxAge = Number(/Max-Age=(\d+)/.exec(cookie)?.[1]);
    expect(maxAge).toBeGreaterThan(24 * 3600 - 60);
    expect(maxAge).toBeLessThanOrEqual(24 * 3600);
    expect(res.headers.get("cache-control")).toBe("no-store");
  });

  it("signs in as the admin app: the app secret and the visitor's IP go to the API, never back", async () => {
    fetchMock.mockResolvedValue(
      apiAnswer({ token: "tok", email: "a@example.com", expiresAt: EXPIRES }),
    );
    const res = await POST(
      login(
        { email: "a@example.com", password: "pw" },
        { origin: ORIGIN, "x-forwarded-for": "203.0.113.9, 10.0.0.1", "x-real-ip": "10.0.0.2" },
      ),
    );
    const headers = new Headers(fetchMock.mock.calls[0]![1].headers);
    expect(headers.get("x-admin-app-secret")).toBe(APP_SECRET);
    expect(headers.get("x-admin-client-ip")).toBe("203.0.113.9");
    // Nothing from the browser besides the body is passed on.
    expect(headers.get("cookie")).toBeNull();
    expect(headers.get("x-forwarded-for")).toBeNull();
    // The secret never reaches the browser.
    expect(await res.text()).not.toContain(APP_SECRET);
    expect([...res.headers.values()].join(" ")).not.toContain(APP_SECRET);
  });

  it("falls back to x-real-ip, and sends no client IP when there is no valid one", async () => {
    for (const [incoming, expected] of [
      [{ "x-real-ip": "2001:db8::1" }, "2001:db8::1"],
      [{ "x-forwarded-for": "not-an-ip" }, null],
      [{ "x-forwarded-for": "203.0.113.9:443" }, null],
      [{}, null],
    ] as const) {
      fetchMock.mockResolvedValueOnce(
        apiAnswer({ token: "tok", email: "a@example.com", expiresAt: EXPIRES }),
      );
      await POST(
        login({ email: "a@example.com", password: "pw" }, { origin: ORIGIN, ...incoming }),
      );
      const headers = new Headers(fetchMock.mock.lastCall![1].headers);
      expect(headers.get("x-admin-client-ip")).toBe(expected);
    }
  });

  it("in production the cookie is __Host- prefixed and Secure", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("API_URL", "https://api.test");
    fetchMock.mockResolvedValue(
      apiAnswer({ token: "tok", email: "a@example.com", expiresAt: EXPIRES }),
    );
    const res = await POST(login({ email: "a@example.com", password: "pw" }));
    const cookie = res.headers.get("set-cookie") ?? "";
    expect(cookie).toMatch(/^__Host-speakup_admin=tok;/);
    expect(cookie).toMatch(/Secure/);
    expect(cookie).not.toMatch(/Domain=/i);
  });

  it("refuses a cross-site request before calling the API", async () => {
    for (const headers of <Record<string, string>[]>[
      { origin: "https://evil.example" },
      {},
      { origin: ORIGIN, "sec-fetch-site": "cross-site" },
    ]) {
      const res = await POST(login({ email: "a@example.com", password: "pw" }, headers));
      expect(res.status).toBe(403);
      expect(res.headers.get("set-cookie")).toBeNull();
    }
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("refuses a malformed body before calling the API", async () => {
    for (const body of ["{not json", { email: "nope", password: "pw" }, { email: "a@b.co" }]) {
      expect((await POST(login(body))).status).toBe(400);
    }
    expect((await POST(login({ email: "a@b.co", password: "x".repeat(20_000) }))).status).toBe(413);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("passes the API's refusal on, without a cookie", async () => {
    for (const [status, code, message] of [
      [401, "UNAUTHORIZED", "Wrong email or password"],
      [429, "RATE_LIMITED", "Too many tries"],
    ] as const) {
      fetchMock.mockResolvedValueOnce(
        apiAnswer({ error: { code, message, requestId: "r" } }, status),
      );
      const res = await POST(login({ email: "a@example.com", password: "pw" }));
      expect(res.status).toBe(status);
      expect((await res.json()).error).toMatchObject({ code, message });
      expect(res.headers.get("set-cookie")).toBeNull();
    }
  });

  it("answers 502 when the API can't be reached", async () => {
    fetchMock.mockRejectedValue(new TypeError("fetch failed"));
    const res = await POST(login({ email: "a@example.com", password: "pw" }));
    expect(res.status).toBe(502);
  });
});

describe("DELETE /api/session", () => {
  it("clears the cookie", async () => {
    const res = await DELETE(
      new NextRequest(`${ORIGIN}/api/session`, {
        method: "DELETE",
        headers: { origin: ORIGIN, cookie: "speakup_admin=tok" },
      }),
    );
    expect(res.status).toBe(204);
    const cookie = res.headers.get("set-cookie") ?? "";
    expect(cookie).toMatch(/^speakup_admin=;/);
    expect(cookie).toMatch(/Max-Age=0|Expires=Thu, 01 Jan 1970/);
  });

  it("refuses a cross-site sign-out", async () => {
    const res = await DELETE(
      new NextRequest(`${ORIGIN}/api/session`, {
        method: "DELETE",
        headers: { origin: "https://evil.example" },
      }),
    );
    expect(res.status).toBe(403);
  });
});
