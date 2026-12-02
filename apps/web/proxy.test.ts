import { beforeEach, describe, expect, it, vi } from "vitest";

// proxy.ts pulls in Clerk and the validated env at import time. Clerk is replaced by a spy, so a
// test can tell whether a request ever reached it.
const clerk = vi.fn(() => new Response(null, { status: 200 }));
vi.mock("@clerk/nextjs/server", () => ({ clerkMiddleware: () => clerk }));
const serverEnv: { ADMIN_APP_URL?: string } = {};
vi.mock("./lib/env", () => ({ publicEnv: {}, serverEnv }));

const { config, default: proxy } = await import("./proxy");
const { NextRequest } = await import("next/server");

const call = (url: string) =>
  proxy(new NextRequest(url), {} as Parameters<typeof proxy>[1]) as Promise<Response> | Response;

/** Next anchors a matcher to the whole path; do the same here. */
const runsOn = (pathname: string) => new RegExp(`^${config.matcher[0]}$`).test(pathname);

describe("proxy matcher", () => {
  it.each(["/sw.js", "/speakup.webmanifest", "/icons/icon-192.png", "/icons/apple-touch-icon.png"])(
    "skips PWA asset %s, so host routing never redirects it",
    (pathname) => {
      expect(runsOn(pathname)).toBe(false);
    },
  );

  it.each(["/install", "/offline", "/app"])("runs on page route %s", (pathname) => {
    expect(runsOn(pathname)).toBe(true);
  });
});

describe("proxy on /admin (the funnel admin moved to its own app)", () => {
  beforeEach(() => {
    clerk.mockClear();
    delete serverEnv.ADMIN_APP_URL;
  });

  it("redirects a signed-out visitor to the admin app before Clerk sees the request", async () => {
    serverEnv.ADMIN_APP_URL = "https://admin.speakup.fibipals.com";
    const response = await call("https://app.speakup.fibipals.com/admin/funnels/abc?x=1");
    expect(response.status).toBe(308);
    expect(response.headers.get("location")).toBe(
      "https://admin.speakup.fibipals.com/funnels/abc?x=1",
    );
    expect(clerk).not.toHaveBeenCalled();
  });

  it.each(["/admin//evil.com", "/admin/\\evil.com", "/admin/%2F%2Fevil.com", "/admin/%5Cevil.com"])(
    "keeps %s on the admin app's origin (no open redirect)",
    async (path) => {
      serverEnv.ADMIN_APP_URL = "https://admin.speakup.fibipals.com";
      const response = await call(`https://app.speakup.fibipals.com${path}`);
      expect(response.status).toBe(308);
      expect(new URL(response.headers.get("location") ?? "").origin).toBe(
        "https://admin.speakup.fibipals.com",
      );
    },
  );

  it("answers 404 when ADMIN_APP_URL is not set", async () => {
    const response = await call("https://app.speakup.fibipals.com/admin");
    expect(response.status).toBe(404);
    expect(clerk).not.toHaveBeenCalled();
  });

  it.each(["/f/main?utm_source=x", "/start"])("hands %s to Clerk as before", async (path) => {
    serverEnv.ADMIN_APP_URL = "https://admin.speakup.fibipals.com";
    await call(`https://app.speakup.fibipals.com${path}`);
    expect(clerk).toHaveBeenCalledOnce();
  });
});
