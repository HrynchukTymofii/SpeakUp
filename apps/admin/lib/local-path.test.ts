import { describe, expect, it } from "vitest";
import { localPath, loginPath } from "./local-path";

describe("localPath", () => {
  it("keeps a path on this site, with its query", () => {
    expect(localPath("/plans")).toBe("/plans");
    expect(localPath("/funnels/x?tab=graph")).toBe("/funnels/x?tab=graph");
  });

  it("falls back to / for anything that could leave the site", () => {
    for (const next of [
      null,
      undefined,
      "",
      "plans",
      "//evil.example",
      "/\\evil.example",
      "/plans\\..\\x",
      "https://evil.example/plans",
      "/plans\nSet-Cookie: x",
      "/%0d%0aLocation:x",
      "/login",
      "/login?next=/plans",
      "/api/admin/plans",
    ]) {
      expect(localPath(next), String(next)).toBe("/");
    }
  });
});

describe("loginPath", () => {
  it("asks to come back to the page after signing in", () => {
    expect(loginPath("/plans?x=1")).toBe("/login?next=%2Fplans%3Fx%3D1");
    expect(loginPath("/")).toBe("/login");
    expect(loginPath("//evil.example")).toBe("/login");
  });
});
