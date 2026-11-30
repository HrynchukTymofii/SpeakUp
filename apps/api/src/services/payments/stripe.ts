import type { PlanPricing } from "@speakup/shared";
import Stripe from "stripe";
import { z } from "zod";
import {
  WebhookSignatureError,
  type NormalizedEvent,
  type PaymentProvider,
  type SubscriptionStatus,
} from "./types.js";

/**
 * The Stripe calls the provider makes. Tests pass a fake with the same shape; production the
 * real client (`new Stripe(secretKey)`).
 */
export type StripeClient = Pick<
  Stripe,
  "prices" | "coupons" | "checkout" | "subscriptions" | "billingPortal"
>;

/** Stripe → our statuses. Anything that grants no access is `canceled` for entitlements. */
const STATUS: Record<Stripe.Subscription.Status, SubscriptionStatus> = {
  active: "active",
  trialing: "trialing",
  past_due: "past_due",
  unpaid: "past_due",
  canceled: "canceled",
  incomplete: "canceled", // the first payment hasn't gone through
  incomplete_expired: "canceled",
  paused: "canceled",
};

const SUBSCRIPTION_EVENTS = new Set([
  "customer.subscription.created",
  "customer.subscription.updated",
  "customer.subscription.deleted",
]);

/** Who a subscription is for: an account, or a funnel's guest session until it's claimed. */
const MetadataSchema = z.object({
  userId: z.string().min(1).optional(),
  funnelSessionId: z.string().min(1).optional(),
});

/**
 * A paid trial lives on the Stripe price's metadata (Stripe prices carry no trial of their own):
 * `trial_days` and `trial_fee_price` (a one-off price charged at checkout).
 */
const TrialMetadataSchema = z.object({
  trial_days: z.coerce.number().int().min(1).max(365),
  trial_fee_price: z.string().startsWith("price_").optional(),
});

/** Stripe's "No such …" (a mistyped or deleted id): any other failure is thrown. */
const isMissing = (err: unknown) =>
  typeof err === "object" && err !== null && "code" in err && err.code === "resource_missing";

async function orNull<T>(load: () => Promise<T>): Promise<T | null> {
  try {
    return await load();
  } catch (err) {
    if (isMissing(err)) return null;
    throw err;
  }
}

const INTERVALS = ["day", "week", "month", "year"] as const;
/** A recurring price's billing period in our terms (Stripe's interval is one of these four). */
const periodOf = (recurring: Stripe.Price.Recurring) => ({
  interval: INTERVALS.find((i) => i === recurring.interval) ?? "month",
  frequency: recurring.interval_count,
});

const idOf = (value: string | { id: string } | null | undefined) =>
  typeof value === "string" ? value : (value?.id ?? null);

/**
 * Stripe (replaces Paddle, #92). Checkout is Stripe's hosted Checkout page (cards, Apple Pay,
 * Google Pay); a funnel guest can buy before any account exists, and the subscription carries
 * the guest session in its metadata until the buyer signs up and claims it.
 */
export function createStripeProvider(opts: {
  secretKey: string;
  webhookSecret: string;
  client?: StripeClient;
}): PaymentProvider {
  const stripe = opts.client ?? new Stripe(opts.secretKey);
  // Signature checks need no API call; the static helper works with any client.
  const webhooks = new Stripe(opts.secretKey).webhooks;

  const getPrice = (id: string) => orNull(() => stripe.prices.retrieve(id));
  const trialOf = (price: Stripe.Price) => {
    const trial = TrialMetadataSchema.safeParse(price.metadata);
    return trial.success ? trial.data : null;
  };

  async function normalizeSubscription(
    sub: Stripe.Subscription,
    base: { eventId: string; eventType: string; occurredAt: Date },
  ): Promise<NormalizedEvent> {
    const metadata = MetadataSchema.safeParse(sub.metadata);
    const items = sub.items.data;
    // Newer API versions keep the period on the item; older ones on the subscription.
    const periodEnd =
      items[0]?.current_period_end ??
      (sub as unknown as { current_period_end?: number }).current_period_end ??
      null;
    return {
      kind: "subscription",
      ...base,
      subscription: {
        providerSubscriptionId: sub.id,
        providerCustomerId: idOf(sub.customer),
        userId: metadata.success ? (metadata.data.userId ?? null) : null,
        funnelSessionId: metadata.success ? (metadata.data.funnelSessionId ?? null) : null,
        priceIds: items.map((item) => item.price.id),
        // A status newer than this SDK grants nothing until we map it.
        status: STATUS[sub.status] ?? "canceled",
        currentPeriodEnd: periodEnd ? new Date(periodEnd * 1000) : null,
      },
    };
  }

  return {
    source: "stripe",

    async createCheckout(buyer, sale, urls) {
      const price = await getPrice(sale.priceId);
      const trial = price ? trialOf(price) : null;
      const metadata: Record<string, string> = buyer.userId
        ? { userId: buyer.userId }
        : buyer.funnelSessionId
          ? { funnelSessionId: buyer.funnelSessionId }
          : {};
      const session = await stripe.checkout.sessions.create({
        mode: "subscription",
        line_items: [
          { price: sale.priceId, quantity: 1 },
          ...(trial?.trial_fee_price ? [{ price: trial.trial_fee_price, quantity: 1 }] : []),
        ],
        ...(sale.discountId && { discounts: [{ coupon: sale.discountId }] }),
        ...(buyer.email && { customer_email: buyer.email }),
        metadata,
        subscription_data: {
          metadata,
          ...(trial && { trial_period_days: trial.trial_days }),
        },
        success_url: urls.success,
        cancel_url: urls.cancel,
      });
      if (!session.url) throw new Error("Stripe returned a Checkout Session without a URL");
      return { provider: "stripe", url: session.url };
    },

    async quote(priceId, discountId): Promise<PlanPricing | null> {
      const price = await getPrice(priceId);
      if (!price?.recurring || price.unit_amount === null) return null;
      const amount = price.unit_amount;
      const coupon = discountId ? await orNull(() => stripe.coupons.retrieve(discountId)) : null;
      const introAmount = !coupon?.valid
        ? null
        : coupon.amount_off !== null
          ? Math.max(0, amount - coupon.amount_off)
          : coupon.percent_off !== null
            ? Math.round(amount * (1 - coupon.percent_off / 100))
            : null;
      const trial = trialOf(price);
      const fee = trial?.trial_fee_price ? await getPrice(trial.trial_fee_price) : null;
      return {
        currency: price.currency,
        amount,
        introAmount,
        billing: periodOf(price.recurring),
        trial: trial ? { days: trial.trial_days, fee: fee?.unit_amount ?? 0 } : null,
      };
    },

    async describePrice(priceId) {
      const price = await getPrice(priceId);
      if (!price?.active || !price.recurring) return null;
      const trial = trialOf(price);
      return {
        billing: periodOf(price.recurring),
        trial: trial ? { interval: "day", frequency: trial.trial_days } : null,
      };
    },

    async discountUsable(couponId) {
      const coupon = await orNull(() => stripe.coupons.retrieve(couponId));
      return coupon?.valid === true;
    },

    async getPortalUrl({ providerCustomerId }, returnUrl) {
      const session = await stripe.billingPortal.sessions.create({
        customer: providerCustomerId,
        return_url: returnUrl,
      });
      return session.url;
    },

    async verifyAndParseWebhook(rawBody, headers) {
      const signature = headers["stripe-signature"];
      if (typeof signature !== "string" || !signature) throw new WebhookSignatureError();
      let event: Stripe.Event;
      try {
        // Verifies the HMAC over the exact raw body and rejects old timestamps (replays).
        event = webhooks.constructEvent(rawBody, signature, opts.webhookSecret);
      } catch {
        throw new WebhookSignatureError();
      }
      const base = {
        eventId: event.id,
        eventType: event.type,
        occurredAt: new Date(event.created * 1000),
      };
      if (event.type === "checkout.session.completed") {
        const session = event.data.object;
        const subscriptionId = idOf(session.subscription);
        if (session.mode !== "subscription" || !subscriptionId) return { kind: "ignored", ...base };
        return normalizeSubscription(await stripe.subscriptions.retrieve(subscriptionId), base);
      }
      if (SUBSCRIPTION_EVENTS.has(event.type)) {
        return normalizeSubscription(event.data.object as Stripe.Subscription, base);
      }
      // invoice.* and the rest: the subscription events that follow carry the state.
      return { kind: "ignored", ...base };
    },
  };
}
