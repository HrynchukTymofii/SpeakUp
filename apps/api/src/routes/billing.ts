import type { DbClient } from "@speakup/db";
import {
  BillingPlansQuerySchema,
  BillingPlansResponseSchema,
  CheckoutBodySchema,
  CheckoutResponseSchema,
  ErrorCode,
  LEGACY_PLAN_ID,
  PortalResponseSchema,
} from "@speakup/shared";
import type { FastifyPluginAsyncZod } from "fastify-type-provider-zod";
import { currentUser } from "../plugins/auth.js";
import { AppError } from "../plugins/error-handler.js";
import { getEntitlements, latestSubscription } from "../services/entitlements.js";
import type { PaymentProvider } from "../services/payments/types.js";
import { checkoutPlan, plansByIds, pricingPlans, withPricing } from "../services/plans.js";

/** Billing keys missing (local dev without Paddle): a clear 503 instead of a crash. */
function requireProvider(payments: PaymentProvider | null): PaymentProvider {
  if (!payments) {
    throw new AppError(503, ErrorCode.NOT_CONFIGURED, "Billing is not configured on this server");
  }
  return payments;
}

/**
 * Public: the plans on sale. /pricing gets its plans; a funnel paywall asks for its own (`?ids=`).
 * Pages preview each price with Paddle.js, localized, so no price is hard-coded anywhere.
 */
export const billingPublicRoutes: FastifyPluginAsyncZod<{
  db: DbClient;
  payments: PaymentProvider | null;
  legacyPriceId: string;
}> = async (app, { db, payments, legacyPriceId }) => {
  app.get(
    "/billing/plans",
    {
      schema: {
        querystring: BillingPlansQuerySchema,
        response: { 200: BillingPlansResponseSchema },
      },
    },
    async (request) => {
      const provider = requireProvider(payments);
      const { ids } = request.query;
      const plans = ids ? await plansByIds(db, ids) : await pricingPlans(db, legacyPriceId);
      return { plans: await withPricing(provider, plans) };
    },
  );
};

/** Signed-in billing routes. Must be registered inside a `requireAuth` scope. */
export const billingRoutes: FastifyPluginAsyncZod<{
  db: DbClient;
  payments: PaymentProvider | null;
  limits: { free: number; pro: number };
  legacyPriceId: string;
  /** The web app's origin: where Stripe sends the buyer back. */
  webAppUrl: string;
}> = async (app, { db, payments, limits, legacyPriceId, webAppUrl }) => {
  /**
   * Data for Paddle.js to open the checkout. We don't grant anything here: the user becomes Pro
   * only when Paddle's webhook says the subscription is active (never trust the client's
   * "payment succeeded" redirect — SPEC §8).
   *
   * Only a plan offered to this user is sold (services/plans.ts `checkoutPlan`); the price and
   * any intro discount come from the catalog, never from the client.
   */
  app.post(
    "/billing/checkout",
    { schema: { body: CheckoutBodySchema, response: { 200: CheckoutResponseSchema } } },
    async (request) => {
      const provider = requireProvider(payments);
      const user = currentUser(request);
      const { plan } = await getEntitlements(db, user.id, limits);
      if (plan === "pro") {
        throw new AppError(409, ErrorCode.WRONG_STATE, "You already have SpeakUp Pro");
      }
      const body = request.body;
      // "pro_monthly" (the body of web builds from before the catalog, or a page loaded while
      // the catalog was empty) buys the first /pricing plan.
      const planId =
        "planId" in body && body.planId !== LEGACY_PLAN_ID
          ? body.planId
          : (await pricingPlans(db, legacyPriceId))[0]?.id;
      const sale = planId ? await checkoutPlan(db, user.id, planId, legacyPriceId) : null;
      if (!sale) {
        throw new AppError(404, ErrorCode.NOT_FOUND, "This plan isn't on sale");
      }
      request.log.info({ userId: user.id, planId: sale.id }, "checkout started");
      return provider.createCheckout(
        { userId: user.id, email: user.email, funnelSessionId: null },
        { priceId: sale.priceId, discountId: sale.discountId },
        { success: `${webAppUrl}/app?checkout=success`, cancel: `${webAppUrl}/pricing` },
      );
    },
  );

  /** A one-time link to Paddle's customer portal: change card, see invoices, cancel. */
  app.post(
    "/billing/portal",
    { schema: { response: { 200: PortalResponseSchema } } },
    async (request) => {
      const provider = requireProvider(payments);
      const sub = await latestSubscription(db, currentUser(request).id);
      if (!sub || sub.source !== provider.source || !sub.providerCustomerId) {
        throw new AppError(404, ErrorCode.NOT_FOUND, "No subscription to manage");
      }
      return {
        url: await provider.getPortalUrl(
          {
            providerCustomerId: sub.providerCustomerId,
            providerSubscriptionId: sub.providerSubscriptionId,
          },
          `${webAppUrl}/app/billing`,
        ),
      };
    },
  );
};
