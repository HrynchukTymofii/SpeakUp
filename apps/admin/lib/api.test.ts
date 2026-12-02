import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiClientError, createAdminApi } from "./api";

const plan = {
  id: "weekly",
  name: "Weekly",
  label: null,
  priceId: "price_weekly0001",
  discountId: null,
  billing: { interval: "week", frequency: 1 },
  trial: null,
  showOnPricing: true,
  pricingOrder: 0,
  archived: false,
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

afterEach(() => vi.restoreAllMocks());

describe("createAdminApi", () => {
  it("calls this app's /api/admin proxy, never the API, and parses the answer", async () => {
    const fetchImpl = vi.fn(async () => json({ plans: [plan] }));
    const api = createAdminApi(fetchImpl);
    await expect(api.getAdminPlans()).resolves.toEqual({ plans: [plan] });
    expect(fetchImpl).toHaveBeenCalledWith("/api/admin/plans", expect.anything());
  });

  it("sends a JSON body checked against the shared schema", async () => {
    const fetchImpl = vi.fn<(url: string, init?: RequestInit) => Promise<Response>>(async () =>
      json({ plan }),
    );
    const api = createAdminApi(fetchImpl);
    await api.archivePlan("weekly", true);
    const [url, init] = fetchImpl.mock.calls[0]!;
    expect(url).toBe("/api/admin/plans/weekly/archive");
    expect(init?.method).toBe("POST");
    expect(new Headers(init?.headers).get("content-type")).toBe("application/json");
    expect(JSON.parse(String(init?.body))).toEqual({ archived: true });
    await expect(api.updatePlan("weekly", {})).rejects.toThrow();
  });

  it("throws ApiClientError with the API's code and message", async () => {
    const api = createAdminApi(async () =>
      json({ error: { code: "WRONG_STATE", message: "Still offered", requestId: "r1" } }, 409),
    );
    const error = await api.getAdminPlans().catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiClientError);
    expect(error).toMatchObject({ status: 409, code: "WRONG_STATE", message: "Still offered" });
  });

  it("refuses an answer that doesn't match the schema", async () => {
    const api = createAdminApi(async () => json({ plans: [{ id: "x" }] }));
    await expect(api.getAdminPlans()).rejects.toThrow();
  });
});

describe("getPlanPricing", () => {
  it("asks for at most four plans per call and joins the answers", async () => {
    const sellable = (id: string) => ({
      id,
      name: id,
      label: null,
      priceId: `price_${id}00000000`,
      discountId: null,
      pricing: null,
    });
    const fetchImpl = vi.fn(async (url: string) => {
      const ids = decodeURIComponent(url.split("ids=")[1]!).split(",");
      return json({ plans: ids.map(sellable) });
    });
    const api = createAdminApi(fetchImpl);
    const { plans } = await api.getPlanPricing(["a", "b", "c", "d", "e"]);
    expect(plans.map((p) => p.id)).toEqual(["a", "b", "c", "d", "e"]);
    expect(fetchImpl.mock.calls.map(([url]) => url)).toEqual([
      "/api/billing-plans?ids=a%2Cb%2Cc%2Cd",
      "/api/billing-plans?ids=e",
    ]);
  });
});
