import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GET } from "./route";

beforeEach(() => {
  vi.stubEnv("API_URL", "http://api.test");
  vi.stubEnv("ADMIN_APP_SECRET", "the-admin-app-secret-of-32-chars-or-more");
});
afterEach(() => vi.unstubAllEnvs());

const ID = "abcdefghij0123456789";
const get = (id: string, cookie = "speakup_admin=tok") =>
  GET(new NextRequest(`http://localhost:3400/api/assets/${id}`, { headers: { cookie } }), {
    params: Promise.resolve({ id }),
  });

describe("GET /api/assets/:id", () => {
  it("sends the browser to the API's public asset URL", async () => {
    const res = await get(ID);
    expect(res.status).toBe(307);
    expect(res.headers.get("location")).toBe(`http://api.test/v1/assets/${ID}`);
  });

  it("is for signed-in admins only", async () => {
    expect((await get(ID, "")).status).toBe(401);
  });

  it("refuses anything that isn't an asset id", async () => {
    expect((await get("..%2Fplans")).status).toBe(400);
    expect((await get("SHORT")).status).toBe(400);
  });
});
