import type { DbClient } from "@speakup/db";
import { ErrorCode } from "@speakup/shared";
import type { FastifyPluginAsync } from "fastify";
import { AppError } from "../plugins/error-handler.js";
import { WebhookSignatureError, type PaymentProvider } from "../services/payments/types.js";
import { processWebhookEvent } from "../services/payments/webhook-processor.js";
import { proPriceIds } from "../services/plans.js";

/**
 * `POST /v1/webhooks/stripe` and `/v1/webhooks/paddle` (SPEC §8). No Clerk auth: the provider
 * proves itself with a signature.
 *
 * The signature is an HMAC over the EXACT bytes Paddle sent, so this plugin swaps the JSON parser
 * for a raw-string one — for this route only (Fastify scopes). Parsing and re-serializing the
 * JSON would change whitespace/key order and break verification.
 */
export const webhookRoutes: FastifyPluginAsync<{
  db: DbClient;
  payments: PaymentProvider | null;
  /** The env price (PADDLE_PRICE_ID_PRO_MONTHLY): Pro, like every catalog plan's. */
  legacyPriceId: string;
}> = async (app, { db, payments, legacyPriceId }) => {
  app.addContentTypeParser("application/json", { parseAs: "string" }, (_req, body, done) => {
    done(null, body);
  });

  // One route per provider; only the one that sells (Stripe, or Paddle until it's removed) works.
  // Not rate-limited: providers send bursts from a few IPs; the signature check is the gate.
  for (const provider of ["paddle", "stripe"] as const) {
    app.post(`/webhooks/${provider}`, { config: { rateLimit: false } }, async (request, reply) => {
      if (!payments || payments.source !== provider) {
        throw new AppError(
          503,
          ErrorCode.NOT_CONFIGURED,
          "Billing is not configured on this server",
        );
      }
      if (typeof request.body !== "string") {
        throw new AppError(400, ErrorCode.VALIDATION_ERROR, "Expected a JSON body");
      }

      let event;
      try {
        event = await payments.verifyAndParseWebhook(request.body, request.headers);
      } catch (err) {
        if (err instanceof WebhookSignatureError) {
          request.log.warn({ provider }, "webhook with invalid signature");
          throw new AppError(401, ErrorCode.UNAUTHENTICATED, "Invalid signature");
        }
        throw err;
      }

      const outcome = await processWebhookEvent(
        db,
        payments.source,
        event,
        request.log,
        await proPriceIds(db, legacyPriceId),
      );
      request.log.info(
        { provider, eventId: event.eventId, eventType: event.eventType, outcome },
        "payment webhook handled",
      );
      // 200 for every verified event (duplicates and ignored ones too) so the provider stops
      // retrying. Errors (DB down…) throw → 500 → the provider retries later, as we want.
      return reply.code(200).send({ received: true });
    });
  }
};
