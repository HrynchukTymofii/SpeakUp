import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.hoisted(() => {
  process.env.NEXT_PUBLIC_API_URL ??= "http://localhost:4000";
});

const { createApiClient } = await import("./api");

const API = process.env.NEXT_PUBLIC_API_URL;

afterEach(() => {
  vi.unstubAllGlobals();
});

function stubFetch(...responses: Response[]) {
  const fetchMock = vi.fn(async () => responses.shift() ?? new Response(null, { status: 204 }));
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

describe("web's API client", () => {
  it("has no admin calls: the funnel admin lives in apps/admin, with its own client", () => {
    // Regression guard: web's admin pages moved out (#145); admin calls here would be dead code
    // that still compiles against the admin schemas.
    const source = readFileSync(fileURLToPath(new URL("./api.ts", import.meta.url)), "utf8");
    expect(source).not.toContain("/v1/admin");
  });
});

describe("billing calls against the API from before the plan catalog", () => {
  // Web deploys first: until the new API is live, the old one answers these.
  it("reads the old plans list and checkout answer, and buys the legacy plan the old way", async () => {
    const fetchMock = stubFetch(
      Response.json({ plans: [{ id: "pro_monthly", priceId: "pri_monthly" }] }),
      Response.json({
        priceId: "pri_monthly",
        customData: { userId: "user_1" },
        customerEmail: null,
      }),
    );
    const api = createApiClient(async () => "token-1");
    await expect(api.getBillingPlans()).resolves.toEqual({
      plans: [
        {
          id: "pro_monthly",
          name: "SpeakUp Pro",
          label: null,
          priceId: "pri_monthly",
          discountId: null,
          pricing: null,
        },
      ],
    });
    await expect(api.startCheckout("pro_monthly")).resolves.toMatchObject({
      priceId: "pri_monthly",
      discountId: null,
    });
    // The body both the old and the new API accept.
    expect(fetchMock).toHaveBeenNthCalledWith(
      2,
      `${API}/v1/billing/checkout`,
      expect.objectContaining({ body: JSON.stringify({ plan: "pro_monthly" }) }),
    );
  });

  it("buys a catalog plan by its id", async () => {
    const fetchMock = stubFetch(
      Response.json({
        priceId: "pri_weekly",
        discountId: "dsc_intro",
        customData: { userId: "user_1" },
        customerEmail: null,
      }),
    );
    await createApiClient(async () => "t").startCheckout("weekly");
    expect(fetchMock).toHaveBeenCalledWith(
      `${API}/v1/billing/checkout`,
      expect.objectContaining({ body: JSON.stringify({ planId: "weekly" }) }),
    );
  });
});
