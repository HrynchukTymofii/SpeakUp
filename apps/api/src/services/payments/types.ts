import type { BillingPeriod, CheckoutResponse, PlanPricing } from "@speakup/shared";

/** Our own subscription vocabulary (matches the `SubStatus` / `Plan` DB enums). */
export type SubscriptionStatus = "active" | "trialing" | "past_due" | "canceled";
export type PaymentSource = "paddle" | "stripe" | "app_store" | "play_store";

/**
 * A provider webhook translated into our terms. Routes and DB code only ever see this shape, so
 * adding Stripe (or RevenueCat for app stores) = a new provider file, no route changes (SPEC §8).
 */
export type NormalizedEvent =
  | {
      kind: "subscription";
      eventId: string;
      eventType: string;
      occurredAt: Date;
      subscription: {
        providerSubscriptionId: string;
        providerCustomerId: string | null;
        /** From the checkout's customData — how the payment is tied to our user. */
        userId: string | null;
        /**
         * A purchase made in a funnel before any account (Stripe guest checkout): the guest
         * session it's tied to until the buyer signs up and the session is claimed.
         */
        funnelSessionId: string | null;
        /**
         * The prices the subscription bills. Whether they grant Pro is the plan catalog's call
         * (webhook-processor.ts), not the provider's.
         */
        priceIds: string[];
        status: SubscriptionStatus;
        currentPeriodEnd: Date | null;
      };
    }
  /** Events we don't act on (transactions, customers…) — still recorded for idempotency. */
  | { kind: "ignored"; eventId: string; eventType: string; occurredAt: Date };

/** The webhook's signature didn't verify → 401, never processed. */
export class WebhookSignatureError extends Error {
  constructor(message = "Invalid webhook signature") {
    super(message);
    this.name = "WebhookSignatureError";
  }
}

/** SPEC §8 `PaymentProvider`. */
export interface PaymentProvider {
  readonly source: PaymentSource;
  /**
   * Starts a checkout. Paddle: the data for its client-side overlay (no API call; needs an
   * account). Stripe: a Checkout Session's page, for an account or a funnel's guest session.
   * `urls`: where Stripe sends the buyer back after paying or cancelling.
   */
  createCheckout(
    buyer: { userId: string | null; email: string | null; funnelSessionId: string | null },
    sale: { priceId: string; discountId: string | null },
    urls: { success: string; cancel: string },
  ): Promise<CheckoutResponse>;
  /**
   * What a plan costs, for pages to show (Stripe: the browser can't ask it). Null when the
   * provider leaves that to its own client library (Paddle.js), or the price is gone.
   */
  quote(priceId: string, discountId: string | null): Promise<PlanPricing | null>;
  /**
   * A price as the provider has it, for the plan catalog: null when it doesn't exist, isn't
   * active or doesn't bill on a schedule (only subscriptions are sold).
   */
  describePrice(
    priceId: string,
  ): Promise<{ billing: BillingPeriod; trial: BillingPeriod | null } | null>;
  /** Whether a discount exists, is active and can be used at checkout. */
  discountUsable(discountId: string): Promise<boolean>;
  /** A short-lived link to the provider's customer portal (manage, cancel, update card). */
  getPortalUrl(
    sub: { providerCustomerId: string; providerSubscriptionId: string },
    returnUrl: string,
  ): Promise<string>;
  /** Verifies the signature and normalizes the event. Throws WebhookSignatureError if invalid. */
  verifyAndParseWebhook(
    rawBody: string,
    headers: Record<string, unknown>,
  ): Promise<NormalizedEvent>;
}
