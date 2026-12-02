import { NextRequest } from "next/server";
import { describe, expect, it } from "vitest";
import { config, proxy } from "./proxy";

const ORIGIN = "http://localhost:3400";
const visit = (path: string, cookie?: string) =>
  proxy(new NextRequest(`${ORIGIN}${path}`, { headers: cookie ? { cookie } : {} }));

/** Next anchors a matcher to the whole path; do the same here. */
const runsOn = (pathname: string) => new RegExp(`^${config.matcher[0]}$`).test(pathname);

describe("proxy", () => {
  it("sends a visitor without the session cookie to sign in, back to the page afterwards", () => {
    const res = visit("/plans?x=1");
    expect(res.status).toBe(307);
    expect(res.headers.get("location")).toBe(`${ORIGIN}/login?next=%2Fplans%3Fx%3D1`);
  });

  it("lets a visitor with the cookie through", () => {
    const res = visit("/plans", "speakup_admin=tok");
    expect(res.headers.get("location")).toBeNull();
    expect(res.headers.get("x-middleware-next")).toBe("1");
  });

  it("sends / to the funnels list", () => {
    expect(visit("/", "speakup_admin=tok").headers.get("location")).toBe(`${ORIGIN}/funnels`);
    expect(visit("/").headers.get("location")).toBe(`${ORIGIN}/login?next=%2Ffunnels`);
  });

  it.each(["/login", "/api/session", "/api/admin/plans", "/_next/static/x.js", "/favicon.ico"])(
    "doesn't run on %s (the login page and the API routes answer for themselves)",
    (pathname) => {
      expect(runsOn(pathname)).toBe(false);
    },
  );

  it.each(["/", "/plans", "/funnels/quiz", "/loginx"])("runs on page %s", (pathname) => {
    expect(runsOn(pathname)).toBe(true);
  });
});
