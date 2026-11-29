import type { DbClient } from "@speakup/db";
import {
  AdminPlanResponseSchema,
  AdminPlansResponseSchema,
  ArchivePlanBodySchema,
  CreatePlanBodySchema,
  ErrorCode,
  offeredPlanIds,
  PlanParamsSchema,
  UpdatePlanBodySchema,
} from "@speakup/shared";
import type { FastifyPluginAsyncZod } from "fastify-type-provider-zod";
import { AppError } from "../plugins/error-handler.js";
import type { PaymentProvider } from "../services/payments/types.js";
import { isMissingTable, toAdminPlan } from "../services/plans.js";
import { readGraph } from "./admin-funnels.js";

const notFound = () => new AppError(404, ErrorCode.NOT_FOUND, "Plan not found");
const isUniqueViolation = (err: unknown) =>
  typeof err === "object" && err !== null && "code" in err && err.code === "P2002";

/**
 * The plan catalog (issue #71, brief §3.6b): the subscriptions funnels' paywalls and /pricing
 * sell. A plan names a Paddle price (checked with Paddle when it's added: active, recurring) and
 * may carry a Paddle discount for a paid intro. Plans are archived, never deleted, and a plan's
 * price never changes: subscribers keep renewing at it, and the webhook must keep it Pro.
 *
 * Must be registered inside a `requireAdmin` scope.
 */
export const adminPlanRoutes: FastifyPluginAsyncZod<{
  db: DbClient;
  payments: PaymentProvider | null;
}> = async (app, { db, payments }) => {
  app.addHook("onSend", async (_request, reply) => {
    reply.header("cache-control", "no-store");
  });

  /** Runs a catalog query; before the migration has run, answers 503 instead of a 500. */
  async function catalog<T>(query: () => Promise<T>): Promise<T> {
    try {
      return await query();
    } catch (err) {
      if (isMissingTable(err)) {
        throw new AppError(503, ErrorCode.NOT_CONFIGURED, "Plans aren't set up on this server yet");
      }
      throw err;
    }
  }

  function provider(): PaymentProvider {
    if (!payments) {
      throw new AppError(503, ErrorCode.NOT_CONFIGURED, "Billing is not configured on this server");
    }
    return payments;
  }

  async function assertDiscountUsable(discountId: string | null | undefined) {
    if (!discountId) return;
    if (!(await provider().discountUsable(discountId))) {
      throw new AppError(
        400,
        ErrorCode.VALIDATION_ERROR,
        "Paddle has no active discount with this id that can be used at checkout",
      );
    }
  }

  app.get("/admin/plans", { schema: { response: { 200: AdminPlansResponseSchema } } }, async () => {
    const rows = await catalog(() =>
      db.billingPlan.findMany({ orderBy: [{ pricingOrder: "asc" }, { createdAt: "asc" }] }),
    );
    const plans = rows.map(toAdminPlan);
    return { plans: [...plans.filter((p) => !p.archived), ...plans.filter((p) => p.archived)] };
  });

  app.post(
    "/admin/plans",
    { schema: { body: CreatePlanBodySchema, response: { 201: AdminPlanResponseSchema } } },
    async (request, reply) => {
      const { priceId, discountId, ...rest } = request.body;
      const terms = await provider().describePrice(priceId);
      if (!terms) {
        throw new AppError(
          400,
          ErrorCode.VALIDATION_ERROR,
          "Paddle has no active subscription price with this id",
        );
      }
      await assertDiscountUsable(discountId);
      try {
        const row = await catalog(() =>
          db.billingPlan.create({
            data: {
              ...rest,
              paddlePriceId: priceId,
              paddleDiscountId: discountId,
              billingInterval: terms.billing.interval,
              billingFrequency: terms.billing.frequency,
              trialInterval: terms.trial?.interval ?? null,
              trialFrequency: terms.trial?.frequency ?? null,
            },
          }),
        );
        request.log.info({ planId: row.id }, "plan created");
        return reply.code(201).send({ plan: toAdminPlan(row) });
      } catch (err) {
        if (isUniqueViolation(err)) {
          throw new AppError(409, ErrorCode.WRONG_STATE, "A plan already sells this price");
        }
        throw err;
      }
    },
  );

  async function findPlan(id: string) {
    const row = await catalog(() => db.billingPlan.findUnique({ where: { id } }));
    if (!row) throw notFound();
    return row;
  }

  app.patch(
    "/admin/plans/:id",
    {
      schema: {
        params: PlanParamsSchema,
        body: UpdatePlanBodySchema,
        response: { 200: AdminPlanResponseSchema },
      },
    },
    async (request) => {
      const { id } = request.params;
      await findPlan(id);
      const { discountId, ...rest } = request.body;
      await assertDiscountUsable(discountId);
      const row = await db.billingPlan.update({
        where: { id },
        data: { ...rest, ...(discountId !== undefined && { paddleDiscountId: discountId }) },
      });
      request.log.info({ planId: id }, "plan updated");
      return { plan: toAdminPlan(row) };
    },
  );

  /** The funnels whose draft or published paywall offers the plan. */
  async function funnelsOffering(planId: string): Promise<string[]> {
    const funnels = await db.funnel.findMany({
      select: { name: true, definition: true, draftDefinition: true },
    });
    return funnels
      .filter((f) =>
        [f.definition, f.draftDefinition].some((stored) => {
          const graph = stored === null ? null : readGraph(stored);
          return graph !== null && offeredPlanIds(graph).ids.includes(planId);
        }),
      )
      .map((f) => f.name);
  }

  app.post(
    "/admin/plans/:id/archive",
    {
      schema: {
        params: PlanParamsSchema,
        body: ArchivePlanBodySchema,
        response: { 200: AdminPlanResponseSchema },
      },
    },
    async (request) => {
      const { id } = request.params;
      const { archived } = request.body;
      const plan = await findPlan(id);
      if (archived && plan.archivedAt === null) {
        const offering = await funnelsOffering(id);
        if (offering.length > 0) {
          throw new AppError(
            409,
            ErrorCode.WRONG_STATE,
            `Still offered by: ${offering.join(", ")}. Take it off their paywalls first.`,
          );
        }
      }
      const row = await db.billingPlan.update({
        where: { id },
        // Archiving keeps the first date; unarchiving clears it.
        data: { archivedAt: archived ? (plan.archivedAt ?? new Date()) : null },
      });
      request.log.info({ planId: id, archived }, "plan archive changed");
      return { plan: toAdminPlan(row) };
    },
  );
};
