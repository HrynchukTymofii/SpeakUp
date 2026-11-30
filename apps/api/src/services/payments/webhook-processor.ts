import type { DbClient } from "@speakup/db";
import type { FastifyBaseLogger } from "fastify";
import type { NormalizedEvent, PaymentSource } from "./types.js";

export type WebhookOutcome = "processed" | "duplicate" | "stale" | "unlinked" | "ignored";

/** Prisma's "unique constraint failed" error code. */
const isUniqueViolation = (err: unknown) =>
  typeof err === "object" && err !== null && "code" in err && err.code === "P2002";

/**
 * Applies one verified webhook (SPEC §8):
 * 1. **Idempotency:** insert `WebhookEvent(source, eventId)`. The unique index makes a second
 *    delivery of the same event fail → we answer 200 and do nothing ("duplicate").
 * 2. In the **same transaction**, upsert the `Subscription`. If anything fails, the event row is
 *    rolled back too, so the provider's retry will process it again.
 * 3. **Ordering:** providers don't guarantee delivery order. An event older than the newest one
 *    already applied (`lastEventAt`) is recorded but doesn't change the subscription ("stale").
 *
 * The subscription is Pro when it bills one of `proPriceIds` (every plan of the catalog, archived
 * ones too, and the env price: services/plans.ts); anything else sold in the account isn't.
 */
export async function processWebhookEvent(
  db: DbClient,
  source: PaymentSource,
  event: NormalizedEvent,
  log: FastifyBaseLogger,
  proPriceIds: ReadonlySet<string>,
): Promise<WebhookOutcome> {
  try {
    return await db.$transaction(async (tx) => {
      await tx.webhookEvent.create({
        data: { source, eventId: event.eventId, type: event.eventType },
      });
      if (event.kind === "ignored") return "ignored";

      const sub = event.subscription;
      // Who it's for: the account named, else (a funnel guest's purchase) the account that has
      // claimed the guest session since, else nobody yet: it waits on the session for the claim.
      const guest = sub.funnelSessionId
        ? await tx.funnelSession.findUnique({
            where: { id: sub.funnelSessionId },
            select: { id: true, userId: true },
          })
        : null;
      const userId = sub.userId ?? guest?.userId ?? null;
      if (!userId && !guest) {
        log.warn({ eventId: event.eventId }, "subscription event without a user or funnel session");
        return "unlinked";
      }
      const user = userId
        ? await tx.user.findUnique({ where: { id: userId }, select: { id: true } })
        : null;
      if (userId && !user) {
        log.warn({ eventId: event.eventId }, "subscription event for an unknown user");
        return "unlinked";
      }

      const existing = await tx.subscription.findUnique({
        where: { providerSubscriptionId: sub.providerSubscriptionId },
        select: { lastEventAt: true },
      });
      if (existing?.lastEventAt && event.occurredAt < existing.lastEventAt) return "stale";

      const fields = {
        providerCustomerId: sub.providerCustomerId,
        plan: sub.priceIds.some((id) => proPriceIds.has(id)) ? ("pro" as const) : ("free" as const),
        status: sub.status,
        currentPeriodEnd: sub.currentPeriodEnd,
        lastEventAt: event.occurredAt,
      };
      await tx.subscription.upsert({
        where: { providerSubscriptionId: sub.providerSubscriptionId },
        create: {
          ...fields,
          userId: user?.id ?? null,
          funnelSessionId: guest?.id ?? null,
          source,
          providerSubscriptionId: sub.providerSubscriptionId,
        },
        // A purchase that waited for its account gets it from the first event after the claim.
        update: user ? { ...fields, userId: user.id } : fields,
      });
      return "processed";
    });
  } catch (err) {
    if (isUniqueViolation(err)) return "duplicate";
    throw err;
  }
}
