import Stripe from "stripe";
import { describe, expect, it, vi } from "vitest";
import { createStripeProvider, type StripeClient } from "./stripe.js";
import { WebhookSignatureError } from "./types.js";

const SECRET = "whsec_test_secret";

/** Stripe objects as its API returns them: only the fields the provider reads. */
const price = (over: object = {}) => ({
  id: "price_4weeks",
  active: true,
  currency: "usd",
  unit_amount: 2999,
  recurring: { interval: "week", interval_count: 4 },
  metadata: {},
  ...over,
});
const subscription = (over: object = {}) => ({
  id: "sub_1",
  customer: "cus_1",
  status: "active",
  metadata: { funnelSessionId: "fs_1" },
  items: { data: [{ price: { id: "price_4weeks" }, current_period_end: 1_767_225_600 }] },
  ...over,
});

function fakeClient() {
  const prices = new Map<string, object>([
    ["price_4weeks", price()],
    [
      "price_week",
      price({ id: "price_week", metadata: { trial_days: "7", trial_fee_price: "price_fee" } }),
    ],
    ["price_fee", price({ id: "price_fee", unit_amount: 699, recurring: null })],
  ]);
  const client = {
    prices: {
      retrieve: vi.fn(async (id: string) => {
        const found = prices.get(id);
        if (!found) throw Object.assign(new Error("No such price"), { code: "resource_missing" });
        return found;
      }),
    },
    coupons: {
      retrieve: vi.fn(async (id: string) => {
        if (id === "INTRO") return { id, valid: true, amount_off: 1000, percent_off: null };
        if (id === "HALF") return { id, valid: true, amount_off: null, percent_off: 50 };
        throw Object.assign(new Error("No such coupon"), { code: "resource_missing" });
      }),
    },
    checkout: {
      sessions: {
        create: vi.fn(async () => ({ url: "https://checkout.stripe.com/c/pay/cs_1" })),
      },
    },
    subscriptions: { retrieve: vi.fn(async () => subscription()) },
    billingPortal: {
      sessions: { create: vi.fn(async () => ({ url: "https://billing.stripe.com/p/session/1" })) },
    },
  };
  return client;
}

const provider = (client = fakeClient()) =>
  createStripeProvider({
    secretKey: "sk_test_x",
    webhookSecret: SECRET,
    client: client as unknown as StripeClient,
  });

/** A webhook as Stripe would send it, signed with the test secret. */
function signed(event: object) {
  const payload = JSON.stringify(event);
  const header = new Stripe("sk_test_x").webhooks.generateTestHeaderString({
    payload,
    secret: SECRET,
  });
  return { payload, headers: { "stripe-signature": header } };
}

describe("Stripe provider", () => {
  it("opens a Checkout Session for a funnel guest, tagged with the session", async () => {
    const client = fakeClient();
    const res = await provider(client).createCheckout(
      { userId: null, email: "anna@gmail.com", funnelSessionId: "fs_1" },
      { priceId: "price_4weeks", discountId: "INTRO" },
      { success: "https://app.example/f/main/paywall?checkout=success", cancel: "https://c" },
    );
    expect(res).toEqual({ provider: "stripe", url: "https://checkout.stripe.com/c/pay/cs_1" });
    expect(client.checkout.sessions.create).toHaveBeenCalledWith(
      expect.objectContaining({
        mode: "subscription",
        line_items: [{ price: "price_4weeks", quantity: 1 }],
        discounts: [{ coupon: "INTRO" }],
        customer_email: "anna@gmail.com",
        metadata: { funnelSessionId: "fs_1" },
        subscription_data: { metadata: { funnelSessionId: "fs_1" } },
        success_url: "https://app.example/f/main/paywall?checkout=success",
      }),
    );
  });

  it("a paid trial: trial days and the one-off fee come from the price's metadata", async () => {
    const client = fakeClient();
    await provider(client).createCheckout(
      { userId: "u_1", email: null, funnelSessionId: null },
      { priceId: "price_week", discountId: null },
      { success: "https://a", cancel: "https://c" },
    );
    expect(client.checkout.sessions.create).toHaveBeenCalledWith(
      expect.objectContaining({
        line_items: [
          { price: "price_week", quantity: 1 },
          { price: "price_fee", quantity: 1 },
        ],
        subscription_data: { metadata: { userId: "u_1" }, trial_period_days: 7 },
      }),
    );
  });

  it("quotes the price, the intro with a coupon and the paid trial", async () => {
    const stripe = provider();
    expect(await stripe.quote("price_4weeks", "INTRO")).toEqual({
      currency: "usd",
      amount: 2999,
      introAmount: 1999,
      billing: { interval: "week", frequency: 4 },
      trial: null,
    });
    expect((await stripe.quote("price_4weeks", "HALF"))?.introAmount).toBe(1500);
    expect((await stripe.quote("price_week", null))?.trial).toEqual({ days: 7, fee: 699 });
    expect(await stripe.quote("price_gone", null)).toBeNull();
  });

  it("describes only active recurring prices; checks coupons", async () => {
    const stripe = provider();
    expect(await stripe.describePrice("price_week")).toEqual({
      billing: { interval: "week", frequency: 4 },
      trial: { interval: "day", frequency: 7 },
    });
    expect(await stripe.describePrice("price_fee")).toBeNull();
    expect(await stripe.describePrice("price_gone")).toBeNull();
    expect(await stripe.discountUsable("INTRO")).toBe(true);
    expect(await stripe.discountUsable("NOPE")).toBe(false);
  });

  it("normalizes subscription webhooks, with the guest session from the metadata", async () => {
    const { payload, headers } = signed({
      id: "evt_1",
      type: "customer.subscription.updated",
      created: 1_764_547_200,
      data: { object: subscription({ status: "trialing" }) },
    });
    expect(await provider().verifyAndParseWebhook(payload, headers)).toEqual({
      kind: "subscription",
      eventId: "evt_1",
      eventType: "customer.subscription.updated",
      occurredAt: new Date(1_764_547_200_000),
      subscription: {
        providerSubscriptionId: "sub_1",
        providerCustomerId: "cus_1",
        userId: null,
        funnelSessionId: "fs_1",
        priceIds: ["price_4weeks"],
        status: "trialing",
        currentPeriodEnd: new Date(1_767_225_600_000),
      },
    });
  });

  it("a completed checkout reads its subscription; other events are ignored", async () => {
    const client = fakeClient();
    const completed = signed({
      id: "evt_2",
      type: "checkout.session.completed",
      created: 1_764_547_200,
      data: { object: { mode: "subscription", subscription: "sub_1" } },
    });
    const event = await provider(client).verifyAndParseWebhook(
      completed.payload,
      completed.headers,
    );
    expect(client.subscriptions.retrieve).toHaveBeenCalledWith("sub_1");
    expect(event.kind).toBe("subscription");

    const invoice = signed({ id: "evt_3", type: "invoice.paid", created: 1, data: { object: {} } });
    expect((await provider().verifyAndParseWebhook(invoice.payload, invoice.headers)).kind).toBe(
      "ignored",
    );
  });

  it("maps Stripe's statuses to ours", async () => {
    const status = async (s: string) => {
      const { payload, headers } = signed({
        id: `evt_${s}`,
        type: "customer.subscription.updated",
        created: 1,
        data: { object: subscription({ status: s }) },
      });
      const event = await provider().verifyAndParseWebhook(payload, headers);
      return event.kind === "subscription" ? event.subscription.status : null;
    };
    expect(await status("unpaid")).toBe("past_due");
    expect(await status("incomplete")).toBe("canceled");
    expect(await status("paused")).toBe("canceled");
  });

  it("refuses a bad or missing signature", async () => {
    const stripe = provider();
    await expect(stripe.verifyAndParseWebhook("{}", {})).rejects.toBeInstanceOf(
      WebhookSignatureError,
    );
    await expect(
      stripe.verifyAndParseWebhook("{}", { "stripe-signature": "t=1,v1=bad" }),
    ).rejects.toBeInstanceOf(WebhookSignatureError);
  });

  it("opens the customer portal", async () => {
    const client = fakeClient();
    const url = await provider(client).getPortalUrl(
      { providerCustomerId: "cus_1", providerSubscriptionId: "sub_1" },
      "https://app.example/app/billing",
    );
    expect(url).toBe("https://billing.stripe.com/p/session/1");
    expect(client.billingPortal.sessions.create).toHaveBeenCalledWith({
      customer: "cus_1",
      return_url: "https://app.example/app/billing",
    });
  });
});
