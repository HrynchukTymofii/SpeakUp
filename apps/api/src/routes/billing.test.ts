import { describe, expect, it, vi } from "vitest";
import { buildTestServer, FakeDb, FakePayments } from "../testing/fakes.js";

const auth = { authorization: "Bearer valid:clerk_1" };

async function setup(opts: { billing?: boolean } = {}) {
  const db = new FakeDb();
  const app = await buildTestServer({ db, ...(opts.billing === false && { payments: null }) });
  await app.inject({ method: "GET", url: "/v1/me", headers: auth }); // provisions user_1
  return { app, db };
}

/** Sends a (fake-signed) webhook. The body is our normalized event as JSON. */
function webhook(
  app: Awaited<ReturnType<typeof setup>>["app"],
  event: object,
  signature = "valid",
) {
  return app.inject({
    method: "POST",
    url: "/v1/webhooks/paddle",
    headers: { "content-type": "application/json", "paddle-signature": signature },
    payload: JSON.stringify(event),
  });
}

const subscriptionEvent = (over: {
  eventId?: string;
  occurredAt?: string;
  status?: string;
  userId?: string | null;
  priceIds?: string[];
}) => ({
  kind: "subscription",
  eventId: over.eventId ?? "evt_1",
  eventType: "subscription.created",
  occurredAt: over.occurredAt ?? "2026-11-18T10:00:00Z",
  subscription: {
    providerSubscriptionId: "sub_1",
    providerCustomerId: "ctm_1",
    userId: over.userId === undefined ? "user_1" : over.userId,
    priceIds: over.priceIds ?? ["pri_test_monthly"],
    status: over.status ?? "active",
    currentPeriodEnd: "2099-12-18T10:00:00Z",
  },
});

const plan = async (app: Awaited<ReturnType<typeof setup>>["app"]) =>
  (await app.inject({ method: "GET", url: "/v1/me", headers: auth })).json().entitlements.plan;

describe("POST /v1/webhooks/paddle", () => {
  it("a verified subscription.created makes the user Pro", async () => {
    const { app, db } = await setup();
    expect(await plan(app)).toBe("free");
    const res = await webhook(app, subscriptionEvent({}));
    expect(res.statusCode).toBe(200);
    expect(await plan(app)).toBe("pro");
    expect(db.subscriptions[0]).toMatchObject({
      userId: "user_1",
      source: "paddle",
      providerCustomerId: "ctm_1",
      status: "active",
    });
  });

  it("rejects an invalid signature with 401 and changes nothing", async () => {
    const { app, db } = await setup();
    const res = await webhook(app, subscriptionEvent({}), "forged");
    expect(res.statusCode).toBe(401);
    expect(db.subscriptions).toHaveLength(0);
    expect(db.webhookEvents).toHaveLength(0);
  });

  it("a replayed event (same id) is a no-op that still answers 200", async () => {
    const { app, db } = await setup();
    await webhook(app, subscriptionEvent({ eventId: "evt_1" }));
    // Same event id, different content: must NOT be applied again.
    const replay = await webhook(
      app,
      subscriptionEvent({
        eventId: "evt_1",
        status: "canceled",
        occurredAt: "2026-11-19T00:00:00Z",
      }),
    );
    expect(replay.statusCode).toBe(200);
    expect(db.webhookEvents).toHaveLength(1);
    expect(db.subscriptions[0]?.status).toBe("active");
  });

  it("ignores an older event that arrives after a newer one (out-of-order delivery)", async () => {
    const { app, db } = await setup();
    await webhook(
      app,
      subscriptionEvent({
        eventId: "evt_new",
        status: "canceled",
        occurredAt: "2026-11-18T12:00:00Z",
      }),
    );
    await webhook(
      app,
      subscriptionEvent({
        eventId: "evt_old",
        status: "active",
        occurredAt: "2026-11-18T10:00:00Z",
      }),
    );
    expect(db.subscriptions[0]?.status).toBe("canceled");
    expect(await plan(app)).toBe("free");
    expect(db.webhookEvents).toHaveLength(2); // both recorded
  });

  it("cancellation removes Pro", async () => {
    const { app } = await setup();
    await webhook(app, subscriptionEvent({ eventId: "evt_1" }));
    await webhook(
      app,
      subscriptionEvent({
        eventId: "evt_2",
        status: "canceled",
        occurredAt: "2026-11-20T00:00:00Z",
      }),
    );
    expect(await plan(app)).toBe("free");
  });

  it("events without our userId (or for an unknown user) are recorded but not applied", async () => {
    const { app, db } = await setup();
    expect((await webhook(app, subscriptionEvent({ eventId: "a", userId: null }))).statusCode).toBe(
      200,
    );
    expect(
      (await webhook(app, subscriptionEvent({ eventId: "b", userId: "user_999" }))).statusCode,
    ).toBe(200);
    expect(db.subscriptions).toHaveLength(0);
    expect(db.webhookEvents).toHaveLength(2);
  });

  it("other event types are acknowledged and recorded", async () => {
    const { app, db } = await setup();
    const res = await webhook(app, {
      kind: "ignored",
      eventId: "evt_tx",
      eventType: "transaction.completed",
      occurredAt: "2026-11-18T10:00:00Z",
    });
    expect(res.statusCode).toBe(200);
    expect(db.webhookEvents).toHaveLength(1);
  });

  it("503 when billing isn't configured", async () => {
    const { app } = await setup({ billing: false });
    expect((await webhook(app, subscriptionEvent({}))).statusCode).toBe(503);
  });
});

describe("billing routes", () => {
  it("GET /v1/billing/plans is public: with no plan on /pricing, the env price", async () => {
    const { app } = await setup();
    const res = await app.inject({ method: "GET", url: "/v1/billing/plans" });
    expect(res.json()).toEqual({
      plans: [
        {
          id: "pro_monthly",
          name: "SpeakUp Pro",
          label: null,
          priceId: "pri_test_monthly",
          discountId: null,
          pricing: null,
        },
      ],
    });
  });

  it("checkout returns Paddle.js data tied to the user (identity from the token only)", async () => {
    const { app } = await setup();
    const res = await app.inject({
      method: "POST",
      url: "/v1/billing/checkout",
      headers: auth,
      payload: { plan: "pro_monthly" },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({
      priceId: "pri_test_monthly",
      discountId: null,
      customData: { userId: "user_1" },
      customerEmail: "clerk_1@example.com",
    });
  });

  it("checkout: 409 when already Pro, 400 for unknown fields, 401 signed out", async () => {
    const { app, db } = await setup();
    const checkout = (payload: object, headers: Record<string, string> = auth) =>
      app.inject({ method: "POST", url: "/v1/billing/checkout", headers, payload });
    expect((await checkout({ plan: "pro_monthly", userId: "someone-else" })).statusCode).toBe(400);
    expect((await checkout({ plan: "pro_monthly" }, {})).statusCode).toBe(401);
    db.makePro("user_1");
    expect((await checkout({ plan: "pro_monthly" })).statusCode).toBe(409);
  });

  it("portal: 404 without a subscription, a URL with one", async () => {
    const { app, db } = await setup();
    const portal = () => app.inject({ method: "POST", url: "/v1/billing/portal", headers: auth });
    expect((await portal()).statusCode).toBe(404);
    db.makePro("user_1");
    expect((await portal()).json().url).toBe("https://sandbox-customer-portal.paddle.com/ctm_test");
  });

  it("503 NOT_CONFIGURED without Paddle keys", async () => {
    const { app } = await setup({ billing: false });
    const res = await app.inject({ method: "GET", url: "/v1/billing/plans" });
    expect(res.statusCode).toBe(503);
    expect(res.json().error.code).toBe("NOT_CONFIGURED");
  });
});

describe("plan catalog: what's sold", () => {
  const plans = () => [
    FakeDb.plan({ id: "weekly", showOnPricing: true, pricingOrder: 1 }),
    FakeDb.plan({ id: "yearly", showOnPricing: true, pricingOrder: 0, label: "Best value" }),
    FakeDb.plan({ id: "intro", paddleDiscountId: "dsc_first_week" }),
    FakeDb.plan({ id: "secret" }),
    FakeDb.plan({ id: "old", showOnPricing: true, archivedAt: new Date("2026-11-20") }),
  ];

  /** user_1 came through a funnel whose version 1 has a paywall offering `offered`. */
  async function setupWithFunnel(offered: string[]) {
    const { app, db } = await setup();
    db.billingPlans.push(...plans());
    db.funnelVersions.push({
      funnelId: "fn_ad",
      version: 1,
      createdAt: new Date(),
      definition: {
        version: 2,
        start: "mic",
        nodes: {
          mic: { template: "mic_permission", content: {} },
          rec: { template: "recording", content: {} },
          signup: { template: "auth_gate", content: {} },
          pay: {
            template: "paywall",
            content: offered.length > 0 ? { plans: { ids: offered } } : {},
          },
        },
        edges: [
          { from: "mic", exit: "next", to: "rec" },
          { from: "rec", exit: "next", to: "signup" },
          { from: "signup", exit: "next", to: "pay" },
        ],
      },
    });
    db.funnelSessions.push({
      id: "fs_ad",
      tokenHash: "h",
      answers: {},
      currentStep: null,
      userId: "user_1",
      ipHash: null,
      createdAt: new Date(),
      claimedAt: new Date(),
      funnelId: "fn_ad",
      funnelVersion: 1,
    } as (typeof db.funnelSessions)[number]);
    return { app, db };
  }

  const list = async (app: Awaited<ReturnType<typeof setup>>["app"], query = "") =>
    (await app.inject({ method: "GET", url: `/v1/billing/plans${query}` })).json().plans;
  const checkout = (app: Awaited<ReturnType<typeof setup>>["app"], planId: string) =>
    app.inject({ method: "POST", url: "/v1/billing/checkout", headers: auth, payload: { planId } });

  it("/pricing sells the plans shown on it, in order, never archived ones", async () => {
    const { app } = await setupWithFunnel([]);
    const shown = await list(app);
    expect(shown.map((p: { id: string }) => p.id)).toEqual(["yearly", "weekly"]);
    expect(shown[0]).toEqual({
      id: "yearly",
      name: "yearly",
      label: "Best value",
      priceId: "pri_yearly",
      discountId: null,
      pricing: null,
    });
  });

  it("a paywall gets its own plans, in its order, leaving out archived and unknown ones", async () => {
    const { app } = await setupWithFunnel([]);
    const shown = await list(app, "?ids=intro,old,nope,weekly");
    expect(shown.map((p: { id: string }) => p.id)).toEqual(["intro", "weekly"]);
    expect(shown[0].discountId).toBe("dsc_first_week");
  });

  it("checkout sells a /pricing plan, or one the buyer's funnel paywall offered, with its intro", async () => {
    const { app } = await setupWithFunnel(["intro"]);
    expect((await checkout(app, "weekly")).json()).toMatchObject({
      priceId: "pri_weekly",
      discountId: null,
    });
    expect((await checkout(app, "intro")).json()).toMatchObject({
      priceId: "pri_intro",
      discountId: "dsc_first_week",
    });
  });

  it("checkout refuses a plan no page offered this buyer, an archived one and an unknown one", async () => {
    const { app } = await setupWithFunnel(["intro"]);
    for (const id of ["secret", "old", "nope"]) {
      const res = await checkout(app, id);
      expect(res.statusCode, id).toBe(404);
      expect(res.json().error.message).toBe("This plan isn't on sale");
    }
  });

  it("checkout sells a plan offered by any funnel the buyer came through, not just the latest", async () => {
    const { app, db } = await setupWithFunnel(["intro"]);
    // A later session, in another funnel whose paywall sells the /pricing plans.
    db.funnelSessions.push({
      ...db.funnelSessions[0],
      id: "fs_later",
      funnelId: "fn_other",
      claimedAt: new Date(Date.now() + 60_000),
    } as (typeof db.funnelSessions)[number]);
    expect((await checkout(app, "intro")).json().priceId).toBe("pri_intro");
  });

  it("a page loaded before the catalog asks for pro_monthly: it buys the first /pricing plan", async () => {
    const { app } = await setupWithFunnel([]);
    expect((await checkout(app, "pro_monthly")).json().priceId).toBe("pri_yearly");
  });

  it("the legacy body buys the first /pricing plan", async () => {
    const { app } = await setupWithFunnel([]);
    const res = await app.inject({
      method: "POST",
      url: "/v1/billing/checkout",
      headers: auth,
      payload: { plan: "pro_monthly" },
    });
    expect(res.json().priceId).toBe("pri_yearly");
  });

  it("sells the env price, as before, until the catalog's migration has run", async () => {
    const { app, db } = await setup();
    db.billingPlanTableMissing = true;
    expect((await list(app)).map((p: { id: string }) => p.id)).toEqual(["pro_monthly"]);
    expect((await checkout(app, "pro_monthly")).json().priceId).toBe("pri_test_monthly");
  });

  it("webhooks still make the env price Pro, and nothing else, before the migration has run", async () => {
    const { app, db } = await setup();
    db.billingPlanTableMissing = true;
    await webhook(app, subscriptionEvent({ priceIds: ["pri_foreign"] }));
    expect(await plan(app)).toBe("free");
    const res = await webhook(
      app,
      subscriptionEvent({ eventId: "evt_2", occurredAt: "2026-11-18T11:00:00Z" }),
    );
    expect(res.statusCode).toBe(200);
    expect(await plan(app)).toBe("pro");
  });

  it("webhooks: any catalog price is Pro, archived ones too; a foreign price isn't", async () => {
    const { app, db } = await setupWithFunnel([]);
    await webhook(app, subscriptionEvent({ priceIds: ["pri_foreign"] }));
    expect(await plan(app)).toBe("free");
    db.billingPlans.push(FakeDb.plan({ id: "gone", archivedAt: new Date() }));
    await webhook(
      app,
      subscriptionEvent({
        eventId: "evt_2",
        occurredAt: "2026-11-18T11:00:00Z",
        priceIds: ["pri_gone"],
      }),
    );
    expect(await plan(app)).toBe("pro");
  });
});

describe("Stripe: a funnel guest buys before having an account", () => {
  /** A funnel whose paywall sells `four-weeks`, played by a fresh guest session. */
  async function setupStripe(paywall: object = {}) {
    const db = new FakeDb();
    const payments = new FakePayments("stripe");
    const app = await buildTestServer({
      db,
      payments,
      env: { WEB_APP_URL: "https://app.example.com" },
    });
    db.billingPlans.push(FakeDb.plan({ id: "four-weeks", paddlePriceId: "price_4w" }));
    const definition = {
      version: 2,
      start: "email",
      nodes: {
        email: { template: "email_gate", content: {} },
        pay: { template: "paywall", content: { plans: { ids: ["four-weeks"] }, ...paywall } },
      },
      edges: [{ from: "email", exit: "next", to: "pay" }],
    };
    db.funnels.push({ id: "fn_u", slug: "unmuted", status: "live", version: 1, definition });
    db.funnelVersions.push({ funnelId: "fn_u", version: 1, createdAt: new Date(), definition });
    const created = await app.inject({
      method: "POST",
      url: "/v1/funnel/sessions",
      payload: { funnel: { slug: "unmuted", version: 1 } },
    });
    const token: string = created.json().token;
    const session = db.funnelSessions[0];
    if (!session) throw new Error("no session");
    return { app, db, payments, token, sessionId: session.id };
  }

  const guestCheckout = (
    app: Awaited<ReturnType<typeof setupStripe>>["app"],
    token: string,
    planId: string,
  ) =>
    app.inject({
      method: "POST",
      url: "/v1/funnel/checkout",
      headers: { authorization: `Guest ${token}` },
      payload: { planId, returnPath: "/f/unmuted/pay" },
    });

  const stripeWebhook = (app: Awaited<ReturnType<typeof setupStripe>>["app"], event: object) =>
    app.inject({
      method: "POST",
      url: "/v1/webhooks/stripe",
      headers: { "content-type": "application/json", "stripe-signature": "valid" },
      payload: JSON.stringify(event),
    });

  const paid = (funnelSessionId: string, eventId = "evt_s1") => ({
    kind: "subscription",
    eventId,
    eventType: "checkout.session.completed",
    occurredAt: "2026-12-01T10:00:00Z",
    subscription: {
      providerSubscriptionId: "sub_s1",
      providerCustomerId: "cus_1",
      userId: null,
      funnelSessionId,
      priceIds: ["price_4w"],
      status: "active",
      currentPeriodEnd: "2099-01-01T00:00:00Z",
    },
  });

  it("opens Stripe Checkout for a plan the funnel's paywall sells, with the guest's email", async () => {
    const { app, db, payments, token, sessionId } = await setupStripe();
    const session = db.funnelSessions[0];
    if (session) Object.assign(session, { email: "anna@gmail.com" });
    const res = await guestCheckout(app, token, "four-weeks");
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({
      provider: "stripe",
      url: "https://checkout.stripe.com/c/pay/cs_test",
    });
    expect(payments.checkouts[0]).toEqual({
      buyer: { userId: null, email: "anna@gmail.com", funnelSessionId: sessionId },
      sale: { priceId: "price_4w", discountId: null },
      urls: {
        success: "https://app.example.com/f/unmuted/pay?checkout=success",
        cancel: "https://app.example.com/f/unmuted/pay?checkout=cancel",
      },
    });
  });

  it("won't sell a plan the funnel doesn't offer", async () => {
    const { app, db, token } = await setupStripe();
    db.billingPlans.push(FakeDb.plan({ id: "secret" }));
    expect((await guestCheckout(app, token, "secret")).statusCode).toBe(404);
  });

  it("the purchase waits on the guest session, and the claim makes the new account Pro", async () => {
    const { app, db, token, sessionId } = await setupStripe();
    expect((await stripeWebhook(app, paid(sessionId))).statusCode).toBe(200);
    expect(db.subscriptions[0]).toMatchObject({
      userId: null,
      funnelSessionId: sessionId,
      source: "stripe",
    });

    await app.inject({ method: "GET", url: "/v1/me", headers: auth }); // signs up user_1
    const claim = await app.inject({
      method: "POST",
      url: "/v1/funnel/claim",
      headers: auth,
      payload: { guestToken: token },
    });
    expect(claim.statusCode).toBe(200);
    expect(db.subscriptions[0]?.userId).toBe(db.users[0]?.id);
    expect(await plan(app)).toBe("pro");
  });

  it("a webhook after the claim goes straight to the account", async () => {
    const { app, db, token, sessionId } = await setupStripe();
    await app.inject({ method: "GET", url: "/v1/me", headers: auth });
    await app.inject({
      method: "POST",
      url: "/v1/funnel/claim",
      headers: auth,
      payload: { guestToken: token },
    });
    await stripeWebhook(app, paid(sessionId));
    expect(db.subscriptions[0]?.userId).toBe(db.users[0]?.id);
    expect(await plan(app)).toBe("pro");
  });

  it("plans carry Stripe's prices", async () => {
    const { app, payments } = await setupStripe();
    const pricing = {
      currency: "usd",
      amount: 2999,
      introAmount: 1999,
      billing: { interval: "week" as const, frequency: 4 },
      trial: null,
    };
    payments.quotes.set("price_4w", pricing);
    const res = await app.inject({ method: "GET", url: "/v1/billing/plans?ids=four-weeks" });
    expect(res.json().plans[0].pricing).toEqual(pricing);
  });
});

describe("the paywall's timer", () => {
  const offer = (app: Awaited<ReturnType<typeof buildTestServer>>, token: string) =>
    app.inject({
      method: "POST",
      url: "/v1/funnel/sessions/current/offer",
      headers: { authorization: `Guest ${token}` },
    });

  async function setupTimed() {
    const db = new FakeDb();
    const payments = new FakePayments("stripe");
    const app = await buildTestServer({ db, payments });
    db.billingPlans.push(
      FakeDb.plan({ id: "four-weeks", paddlePriceId: "price_4w", paddleDiscountId: "INTRO" }),
    );
    const definition = {
      version: 2,
      start: "email",
      nodes: {
        email: { template: "email_gate", content: {} },
        pay: {
          template: "paywall",
          content: { plans: { ids: ["four-weeks"] }, timer: { minutes: 10 } },
        },
      },
      edges: [{ from: "email", exit: "next", to: "pay" }],
    };
    db.funnels.push({ id: "fn_t", slug: "timed", status: "live", version: 1, definition });
    db.funnelVersions.push({ funnelId: "fn_t", version: 1, createdAt: new Date(), definition });
    const created = await app.inject({
      method: "POST",
      url: "/v1/funnel/sessions",
      payload: { funnel: { slug: "timed", version: 1 } },
    });
    return { app, db, payments, token: created.json().token as string };
  }

  it("starts once, for the paywall's own minutes, whatever the client says", async () => {
    vi.useFakeTimers({ now: new Date("2026-12-01T10:00:00Z"), toFake: ["Date"] });
    try {
      const { app, token } = await setupTimed();
      const first = await offer(app, token);
      expect(first.statusCode).toBe(200);
      expect(first.json()).toEqual({ expiresAt: "2026-12-01T10:10:00.000Z" });
      vi.setSystemTime(new Date("2026-12-01T10:05:00Z"));
      expect((await offer(app, token)).json()).toEqual({ expiresAt: "2026-12-01T10:10:00.000Z" });
    } finally {
      vi.useRealTimers();
    }
  });

  it("after it ends, the intro is gone: checkout sells the full price", async () => {
    vi.useFakeTimers({ now: new Date("2026-12-01T10:00:00Z"), toFake: ["Date"] });
    try {
      const { app, payments, token } = await setupTimed();
      await offer(app, token);
      const buy = () =>
        app.inject({
          method: "POST",
          url: "/v1/funnel/checkout",
          headers: { authorization: `Guest ${token}` },
          payload: { planId: "four-weeks", returnPath: "/f/timed/pay" },
        });
      await buy();
      expect(payments.checkouts[0]?.sale.discountId).toBe("INTRO");
      vi.setSystemTime(new Date("2026-12-01T10:11:00Z"));
      await buy();
      expect(payments.checkouts[1]?.sale.discountId).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });
});
