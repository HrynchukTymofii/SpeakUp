import { describe, expect, it } from "vitest";
import { adminApiPath } from "./admin-path";

describe("adminApiPath", () => {
  it("maps /api/admin/<path> under /v1/admin", () => {
    expect(adminApiPath(["funnels", "quiz.v2", "draft"], "/api/admin/funnels/quiz.v2/draft")).toBe(
      "/v1/admin/funnels/quiz.v2/draft",
    );
  });

  it("refuses dot segments, empty paths and anything encoded", () => {
    expect(adminApiPath([], "/api/admin")).toBeNull();
    expect(adminApiPath(["plans", ".."], "/api/admin/plans/..")).toBeNull();
    expect(adminApiPath(["."], "/api/admin/.")).toBeNull();
    expect(adminApiPath(["plans", ""], "/api/admin/plans/")).toBeNull();
    // Next decodes "%2e%2e" to ".." and "%2F" to "/" in params.
    expect(adminApiPath(["plans", "..", "x"], "/api/admin/plans/%2e%2e/x")).toBeNull();
    expect(adminApiPath(["plans/../x"], "/api/admin/plans%2F..%2Fx")).toBeNull();
    expect(adminApiPath(["pla ns"], "/api/admin/pla%20ns")).toBeNull();
  });

  it("refuses segments that disagree with the URL", () => {
    expect(adminApiPath(["plans"], "/api/admin/other")).toBeNull();
  });
});
