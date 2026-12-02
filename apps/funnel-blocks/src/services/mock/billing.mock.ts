/**
 * MOCK TO BE REPLACED — Payments (Stripe).
 *
 * Real integration (never call Stripe secret APIs from the browser):
 *  - getPlans(): static config, or GET /api/billing/plans → Stripe Prices. Intro offers are Subscription Schedules
 *    or a first-period coupon; `stripePriceId` here names the price to charge today.
 *  - createCheckout(): POST /api/billing/checkout → server creates a Customer (email, metadata: leadId, sessionId,
 *    fbp, fbc) and a Subscription with payment_behavior="default_incomplete", expand latest_invoice.payment_intent;
 *    returns { clientSecret, subscriptionId }.
 *  - Card fields: mount Stripe's Payment Element (or Card Element) in place of components/checkout/CardFields.tsx.
 *  - confirmCard(): stripe.confirmPayment({ elements, clientSecret, redirect: "if_required" }). 3-D Secure opens
 *    Stripe's own modal inside the page — no redirect, which matters in Meta in-app browsers.
 *  - walletSupport(): stripe.paymentRequest({...}).canMakePayment(). Apple Pay / Google Pay are unavailable in
 *    Facebook / Instagram in-app browsers, so the UI hides wallets there.
 *  - Purchase confirmation must come from the webhook (invoice.paid) → also send CAPI Purchase from the server
 *    with event_id "purchase.<subscriptionId>" (same id as the browser Pixel event, for deduplication).
 *
 * Mock behaviour follows Stripe's test cards:
 *   4242 4242 4242 4242 → succeeds          4000 0027 6000 3184 → 3-D Secure, then succeeds/fails
 *   4000 0000 0000 0002 → generic decline   4000 0000 0000 9995 → insufficient funds
 *   4000 0000 0000 0069 → expired card      any other valid number → succeeds
 */
import { PRICE_SETS } from "@/config/funnel";
import { isInAppBrowser, isAndroid, isIOS } from "@/lib/device";
import { devlog } from "../devlog";
import type { BillingService, CheckoutIntent, ConfirmResult } from "../types";
import { delay, rid } from "./delay";

const pending = new Map<string, "3ds">();

export const mockBilling: BillingService = {
  getPlans(priceSet = "control") {
    return PRICE_SETS[priceSet] ?? PRICE_SETS.control;
  },

  async createCheckout({ planId, priceSet, email, leadId, sessionId, attribution, variants }) {
    const plans = PRICE_SETS[priceSet] ?? PRICE_SETS.control;
    const plan = plans.find((p) => p.id === planId) ?? plans[plans.length - 1];
    const intent: CheckoutIntent = {
      clientSecret: rid("pi") + "_secret_" + rid("s"),
      subscriptionId: rid("sub"),
      amount: plan.introAmount,
      currency: plan.currency,
    };
    devlog("stripe", "POST /api/billing/checkout", {
      request: {
        price: plan.stripePriceId,
        email,
        metadata: { leadId, sessionId, fbp: attribution.fbp, fbc: attribution.fbc, ...variants },
      },
      response: intent,
    });
    await delay(350);
    return intent;
  },

  async walletSupport() {
    await delay(50);
    if (isInAppBrowser()) return { applePay: false, googlePay: false };
    return { applePay: isIOS(), googlePay: isAndroid() };
  },

  async confirmCard(intent, card) {
    const n = card.number.replace(/\D/g, "");
    devlog("stripe", "stripe.confirmPayment", {
      clientSecret: intent.clientSecret,
      card: `•••• ${n.slice(-4)}`,
    });
    await delay(1200);
    let r: ConfirmResult;
    if (n === "4000000000000002")
      r = {
        status: "declined",
        code: "card_declined",
        message: "Your bank declined this card. Try another card or method.",
      };
    else if (n === "4000000000009995")
      r = {
        status: "declined",
        code: "insufficient_funds",
        message: "Your card has insufficient funds. Try another card or method.",
      };
    else if (n === "4000000000000069")
      r = {
        status: "declined",
        code: "expired_card",
        message: "Your card has expired. Try another card.",
      };
    else if (n === "4000002760003184" || n === "4000002500003155") {
      pending.set(intent.clientSecret, "3ds");
      r = { status: "requires_action" };
    } else r = { status: "succeeded", subscriptionId: intent.subscriptionId };
    devlog("stripe", "result", r);
    return r;
  },

  async confirmWallet(intent) {
    devlog("stripe", "paymentRequest.show", { clientSecret: intent.clientSecret });
    await delay(900);
    return { status: "succeeded", subscriptionId: intent.subscriptionId };
  },

  async finish3ds(intent, approved) {
    pending.delete(intent.clientSecret);
    await delay(800);
    const r: ConfirmResult = approved
      ? { status: "succeeded", subscriptionId: intent.subscriptionId }
      : {
          status: "declined",
          code: "authentication_failed",
          message:
            "We couldn’t confirm this payment with your bank. Try again or use another card.",
        };
    devlog("stripe", "3ds result", r);
    return r;
  },
};
