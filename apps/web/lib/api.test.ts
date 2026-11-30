import { afterEach, describe, expect, it, vi } from "vitest";

vi.hoisted(() => {
  process.env.NEXT_PUBLIC_API_URL ??= "http://localhost:4000";
});

const { ApiClientError, createApiClient } = await import("./api");

const API = process.env.NEXT_PUBLIC_API_URL;

afterEach(() => {
  vi.unstubAllGlobals();
});

function stubFetch(...responses: Response[]) {
  const fetchMock = vi.fn(async () => responses.shift() ?? new Response(null, { status: 204 }));
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

describe("funnel presence calls", () => {
  it("heartbeat and leave accept a 204 with no body", async () => {
    const fetchMock = stubFetch(
      new Response(null, { status: 204 }),
      new Response(null, { status: 204 }),
    );
    const api = createApiClient(async () => "token-1");

    await expect(api.heartbeatFunnelPresence("spring")).resolves.toBeUndefined();
    await expect(api.leaveFunnelPresence("spring")).resolves.toBeUndefined();

    expect(fetchMock).toHaveBeenNthCalledWith(
      1,
      `${API}/v1/admin/funnels/spring/presence`,
      expect.objectContaining({ method: "PUT", body: "{}" }),
    );
    expect(fetchMock).toHaveBeenNthCalledWith(
      2,
      `${API}/v1/admin/funnels/spring/presence`,
      expect.objectContaining({ method: "DELETE" }),
    );
  });

  it("a failing heartbeat throws the API's error", async () => {
    stubFetch(
      Response.json(
        { error: { code: "FORBIDDEN", message: "Admins only", requestId: "r1" } },
        { status: 403 },
      ),
    );
    const api = createApiClient(async () => "token-1");
    await expect(api.heartbeatFunnelPresence("spring")).rejects.toBeInstanceOf(ApiClientError);
  });

  it("parses the presence list with the shared schema", async () => {
    stubFetch(
      Response.json({ funnels: [{ slug: "spring", editors: [{ name: "Ana", isYou: false }] }] }),
      Response.json({
        funnels: [{ slug: "spring", editors: [{ name: "Ana", clerkUserId: "u" }] }],
      }),
    );
    const api = createApiClient(async () => "token-1");
    await expect(api.getFunnelPresence()).resolves.toEqual({
      funnels: [{ slug: "spring", editors: [{ name: "Ana", isYou: false }] }],
    });
    await expect(api.getFunnelPresence()).rejects.toThrow();
  });

  it("sends the keepalive leave synchronously, with the last bearer token", async () => {
    const fetchMock = stubFetch();
    const getToken = vi.fn(async () => "token-1");
    const api = createApiClient(getToken);
    await api.heartbeatFunnelPresence("spring");

    // On pagehide there's no time to wait for a token: a new one must not be asked for.
    getToken.mockImplementation(() => new Promise<string>(() => {}));
    getToken.mockClear();
    fetchMock.mockClear();
    void api.leaveFunnelPresence("spring", { keepalive: true });

    expect(getToken).not.toHaveBeenCalled();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledWith(`${API}/v1/admin/funnels/spring/presence`, {
      method: "DELETE",
      keepalive: true,
      headers: { Authorization: "Bearer token-1" },
    });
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
