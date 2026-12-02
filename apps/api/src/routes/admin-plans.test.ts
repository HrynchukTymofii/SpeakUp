import { describe, expect, it } from "vitest";
import {
  adminHeaders,
  adminLoginEnv,
  buildTestServer,
  FakeDb,
  FakePayments,
} from "../testing/fakes.js";

// Admin app sessions; Clerk admins (ADMIN_CLERK_USER_IDS) are covered in admin-session.test.ts.
const ADMIN = adminHeaders("admin@example.com");
const NOT_ADMIN = { authorization: "Bearer valid:user_someone" };
const env = { ...adminLoginEnv(), ADMIN_CLERK_USER_IDS: ["user_admin"] };
const LOADED = "2026-11-01T10:00:00.000Z";

const PRICE = "pri_01weekly0000abc";
const DISCOUNT = "dsc_01firstweek00abc";

const body = (over: object = {}) => ({
  name: "Weekly",
  label: null,
  priceId: PRICE,
  discountId: null,
  showOnPricing: true,
  pricingOrder: 0,
  ...over,
});

/** A servable funnel: mic → recording → sign-up → a paywall offering `plans`. */
function funnelWith(plans: string[] | null) {
  return {
    version: 2,
    start: "mic",
    nodes: {
      mic: { template: "mic_permission", content: {} },
      rec: { template: "recording", content: {} },
      signup: { template: "auth_gate", content: {} },
      pay: { template: "paywall", content: plans ? { plans: { ids: plans } } : {} },
    },
    edges: [
      { from: "mic", exit: "next", to: "rec" },
      { from: "rec", exit: "next", to: "signup" },
      { from: "signup", exit: "next", to: "pay" },
    ],
  };
}

async function server(opts: { billing?: boolean } = {}) {
  const db = new FakeDb();
  const payments = new FakePayments();
  payments.prices.set(PRICE, {
    billing: { interval: "week", frequency: 1 },
    trial: { interval: "day", frequency: 3 },
  });
  payments.discounts.add(DISCOUNT);
  const app = await buildTestServer({
    db,
    env,
    payments: opts.billing === false ? null : payments,
  });
  const send = (method: "GET" | "POST" | "PATCH", url: string, payload?: object) =>
    app.inject({ method, url: `/v1${url}`, headers: ADMIN, ...(payload && { payload }) });
  return { app, db, payments, send };
}

describe("plan catalog: access", () => {
  it("is for admins only", async () => {
    const { app, db } = await server();
    for (const route of [
      { method: "GET", url: "/v1/admin/plans" },
      { method: "POST", url: "/v1/admin/plans", payload: body() },
    ] as const) {
      expect((await app.inject(route)).statusCode).toBe(401);
      expect((await app.inject({ ...route, headers: NOT_ADMIN })).statusCode).toBe(403);
    }
    expect(db.billingPlans).toEqual([]);
  });
});

describe("adding plans", () => {
  it("checks the price with Paddle and keeps how it bills and its free trial", async () => {
    const { send } = await server();
    const res = await send("POST", "/admin/plans", body({ discountId: DISCOUNT }));
    expect(res.statusCode).toBe(201);
    expect(res.json().plan).toMatchObject({
      name: "Weekly",
      priceId: PRICE,
      discountId: DISCOUNT,
      billing: { interval: "week", frequency: 1 },
      trial: { interval: "day", frequency: 3 },
      showOnPricing: true,
      archived: false,
    });
    expect((await send("GET", "/admin/plans")).json().plans).toHaveLength(1);
  });

  it("refuses a price Paddle doesn't sell as a subscription, and an unusable discount", async () => {
    const { db, send } = await server();
    const price = await send("POST", "/admin/plans", body({ priceId: "pri_01unknown00000abc" }));
    expect(price.statusCode).toBe(400);
    expect(price.json().error.message).toMatch(/no active subscription price/);
    const discount = await send(
      "POST",
      "/admin/plans",
      body({ discountId: "dsc_01expired0000abc" }),
    );
    expect(discount.statusCode).toBe(400);
    expect(db.billingPlans).toEqual([]);
  });

  it("sells a price through one plan only", async () => {
    const { send } = await server();
    await send("POST", "/admin/plans", body());
    expect((await send("POST", "/admin/plans", body({ name: "Again" }))).statusCode).toBe(409);
  });

  it("503 without Paddle keys, or before the catalog's migration has run", async () => {
    expect(
      (await (await server({ billing: false })).send("POST", "/admin/plans", body())).statusCode,
    ).toBe(503);
    const { db, send } = await server();
    db.billingPlanTableMissing = true;
    expect((await send("GET", "/admin/plans")).statusCode).toBe(503);
  });
});

describe("editing and archiving plans", () => {
  it("edits a plan's name, badge, intro and place on /pricing, never its price", async () => {
    const { db, send } = await server();
    db.billingPlans.push(FakeDb.plan({ id: "weekly" }));
    const res = await send("PATCH", "/admin/plans/weekly", {
      label: "Best value",
      discountId: DISCOUNT,
      showOnPricing: true,
    });
    expect(res.json().plan).toMatchObject({ label: "Best value", discountId: DISCOUNT });
    expect((await send("PATCH", "/admin/plans/weekly", { priceId: PRICE })).statusCode).toBe(400);
    expect((await send("PATCH", "/admin/plans/nope", { label: null })).statusCode).toBe(404);
  });

  it("won't archive a plan a funnel's paywall offers, draft or published; archived plans list last", async () => {
    const { db, send } = await server();
    db.billingPlans.push(FakeDb.plan({ id: "weekly" }), FakeDb.plan({ id: "yearly" }));
    db.funnels.push({
      slug: "ad",
      name: "Ad funnel",
      status: "draft",
      version: 1,
      definition: funnelWith(null),
      draftDefinition: funnelWith(["weekly"]),
    });
    const refused = await send("POST", "/admin/plans/weekly/archive", { archived: true });
    expect(refused.statusCode).toBe(409);
    expect(refused.json().error.message).toBe(
      "Still offered by: Ad funnel. Take it off their paywalls first.",
    );
    const archived = await send("POST", "/admin/plans/yearly/archive", { archived: true });
    expect(archived.json().plan.archived).toBe(true);
    const ids = (await send("GET", "/admin/plans")).json().plans.map((p: { id: string }) => p.id);
    expect(ids).toEqual(["weekly", "yearly"]);
    // And back on sale.
    expect(
      (await send("POST", "/admin/plans/yearly/archive", { archived: false })).json().plan.archived,
    ).toBe(false);
  });
});

describe("publishing a paywall's plans", () => {
  it("refuses to publish or roll back to a paywall offering a plan that isn't on sale", async () => {
    const { db, send } = await server();
    db.billingPlans.push(
      FakeDb.plan({ id: "weekly" }),
      FakeDb.plan({ id: "old", archivedAt: new Date() }),
    );
    db.funnels.push({
      slug: "ad",
      name: "Ad funnel",
      status: "draft",
      version: 1,
      definition: funnelWith(["old"]),
      draftDefinition: funnelWith(["weekly", "old"]),
      updatedAt: new Date(LOADED),
    });
    db.funnelVersions.push({
      funnelId: "fn_ad",
      version: 1,
      definition: funnelWith(["old"]),
      createdAt: new Date(),
    });
    const publish = await send("POST", "/admin/funnels/ad/publish", { expectedUpdatedAt: LOADED });
    expect(publish.statusCode).toBe(409);
    expect(publish.json().error.message).toBe(
      "Its paywall offers a plan that isn't on sale any more. Pick its plans again.",
    );
    const rollback = await send("POST", "/admin/funnels/ad/rollback", {
      version: 1,
      expectedUpdatedAt: LOADED,
    });
    expect(rollback.statusCode).toBe(409);

    const funnel = db.funnels[0];
    if (!funnel) throw new Error("setup");
    funnel.draftDefinition = funnelWith(["weekly"]);
    expect(
      (await send("POST", "/admin/funnels/ad/publish", { expectedUpdatedAt: LOADED })).statusCode,
    ).toBe(200);
  });
});
