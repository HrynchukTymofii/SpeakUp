import { Environment, EventName, Paddle } from "@paddle/paddle-node-sdk";
import { z } from "zod";
import {
  WebhookSignatureError,
  type NormalizedEvent,
  type PaymentProvider,
  type SubscriptionStatus,
} from "./types.js";

/** The fields of a Paddle subscription event we use (SDK entity, camelCase). */
interface PaddleSubscriptionData {
  id: string;
  status: "active" | "canceled" | "past_due" | "paused" | "trialing";
  customerId: string;
  customData: unknown;
  currentBillingPeriod: { endsAt: string } | null;
  items: { price: { id: string } | null }[];
}

const SUBSCRIPTION_EVENTS = new Set<string>([
  EventName.SubscriptionCreated,
  EventName.SubscriptionActivated,
  EventName.SubscriptionUpdated,
  EventName.SubscriptionCanceled,
  EventName.SubscriptionPastDue,
  EventName.SubscriptionPaused,
  EventName.SubscriptionResumed,
  EventName.SubscriptionTrialing,
]);

/**
 * Paddle → our statuses. Paddle's `paused` has no own value in our enum; a paused subscription
 * grants no access, which is exactly what `canceled` means for entitlements.
 */
const STATUS: Record<PaddleSubscriptionData["status"], SubscriptionStatus> = {
  active: "active",
  trialing: "trialing",
  past_due: "past_due",
  canceled: "canceled",
  paused: "canceled",
};

const CustomDataSchema = z.object({ userId: z.string().min(1) });

/** Paddle's "not found" (a mistyped id): any other failure is thrown, not reported as missing. */
const isNotFound = (err: unknown) =>
  typeof err === "object" && err !== null && "code" in err && err.code === "not_found";

type Period = { interval: "day" | "week" | "month" | "year"; frequency: number };

/**
 * What the plan catalog keeps of a Paddle price: how often it bills and its free trial. Null for
 * a price that can't be sold as a plan: archived, or one-time (subscriptions only, brief §3.6b).
 */
export function priceTerms(price: {
  status: string;
  billingCycle: Period | null;
  trialPeriod: Period | null;
}): { billing: Period; trial: Period | null } | null {
  if (price.status !== "active" || !price.billingCycle) return null;
  const period = ({ interval, frequency }: Period) => ({ interval, frequency });
  return {
    billing: period(price.billingCycle),
    trial: price.trialPeriod ? period(price.trialPeriod) : null,
  };
}

export function createPaddleProvider(opts: {
  apiKey: string;
  webhookSecret: string;
  environment: "sandbox" | "production";
}): PaymentProvider {
  const paddle = new Paddle(opts.apiKey, {
    environment: opts.environment === "production" ? Environment.production : Environment.sandbox,
  });

  return {
    source: "paddle",

    // Paddle's overlay ties the payment to an account: it can't sell to a funnel guest.
    async createCheckout(buyer, sale) {
      if (!buyer.userId) throw new Error("Paddle checkout needs an account");
      return {
        priceId: sale.priceId,
        discountId: sale.discountId,
        customData: { userId: buyer.userId },
        customerEmail: buyer.email,
      };
    },

    // Paddle.js shows the price in the browser (PricePreview).
    quote: async () => null,

    async describePrice(priceId) {
      let price;
      try {
        price = await paddle.prices.get(priceId);
      } catch (err) {
        if (isNotFound(err)) return null;
        throw err;
      }
      return priceTerms(price);
    },

    async discountUsable(discountId) {
      try {
        const discount = await paddle.discounts.get(discountId);
        return discount.status === "active" && discount.enabledForCheckout;
      } catch (err) {
        if (isNotFound(err)) return false;
        throw err;
      }
    },

    async getPortalUrl({ providerCustomerId, providerSubscriptionId }) {
      const session = await paddle.customerPortalSessions.create(providerCustomerId, [
        providerSubscriptionId,
      ]);
      return session.urls.general.overview;
    },

    async verifyAndParseWebhook(rawBody, headers) {
      const signature = headers["paddle-signature"];
      if (typeof signature !== "string" || !signature) throw new WebhookSignatureError();

      let event;
      try {
        // Verifies the HMAC over the exact raw body and rejects old timestamps (replay attack).
        event = await paddle.webhooks.unmarshal(rawBody, opts.webhookSecret, signature);
      } catch {
        throw new WebhookSignatureError();
      }

      const base = {
        eventId: event.eventId,
        eventType: event.eventType,
        occurredAt: new Date(event.occurredAt),
      };
      if (!SUBSCRIPTION_EVENTS.has(event.eventType)) return { kind: "ignored", ...base };

      const data = event.data as PaddleSubscriptionData;
      const custom = CustomDataSchema.safeParse(data.customData);
      const priceIds = data.items.flatMap((item) => (item.price ? [item.price.id] : []));
      return {
        kind: "subscription",
        ...base,
        subscription: {
          providerSubscriptionId: data.id,
          providerCustomerId: data.customerId,
          userId: custom.success ? custom.data.userId : null,
          funnelSessionId: null,
          priceIds,
          status: STATUS[data.status],
          currentPeriodEnd: data.currentBillingPeriod
            ? new Date(data.currentBillingPeriod.endsAt)
            : null,
        },
      } satisfies NormalizedEvent;
    },
  };
}
