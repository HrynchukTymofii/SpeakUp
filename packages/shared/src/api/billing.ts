import { z } from "zod";
import { PAYWALL_PLANS_MAX, PlanIdSchema } from "../billing-plans.js";

/**
 * Billing contracts (SPEC §8). The web app never decides who is Pro: it only opens the checkout.
 * Paddle's webhook is the source of truth for entitlements.
 */

/**
 * A plan on sale, as /pricing and a funnel paywall show it. What it costs, how often it bills and
 * any trial come from Paddle (PricePreview of `priceId`, with `discountId` for a paid intro), so
 * the page always shows what Paddle charges.
 */
export const SellablePlanSchema = z.strictObject({
  id: PlanIdSchema,
  // The defaults read the API from before the plan catalog (`{ id: "pro_monthly", priceId }`),
  // which still answers while a new web build is deployed ahead of it.
  name: z.string().default("SpeakUp Pro"),
  /** A badge such as "Best value". */
  label: z.string().nullable().default(null),
  priceId: z.string(),
  discountId: z.string().nullable().default(null),
});
export type SellablePlan = z.output<typeof SellablePlanSchema>;

/**
 * GET /v1/billing/plans (public): the /pricing plans, in order. With `?ids=a,b` (a paywall's
 * plans), those plans instead, in that order; unknown or archived ones are left out.
 */
export const BillingPlansQuerySchema = z.object({
  ids: z
    .string()
    .optional()
    .transform((ids) => (ids ? ids.split(",") : undefined))
    .pipe(z.array(PlanIdSchema).min(1).max(PAYWALL_PLANS_MAX).optional()),
});
export const BillingPlansResponseSchema = z.object({ plans: z.array(SellablePlanSchema) });
export type BillingPlansResponse = z.infer<typeof BillingPlansResponseSchema>;

/**
 * POST /v1/billing/checkout body: the plan to buy. The API sells it only if it's on /pricing or
 * offered by a paywall of the funnel the buyer came through. `{ plan: "pro_monthly" }` is what
 * web builds before the plan catalog send: the first /pricing plan.
 */
export const CheckoutBodySchema = z.union([
  z.strictObject({ planId: PlanIdSchema }),
  z.strictObject({ plan: z.literal("pro_monthly") }),
]);
export type CheckoutBody = z.infer<typeof CheckoutBodySchema>;

/**
 * POST /v1/billing/checkout → everything Paddle.js needs to open the overlay checkout.
 * `customData.userId` comes back on every webhook, which is how a payment is tied to our user.
 */
export const CheckoutResponseSchema = z.object({
  priceId: z.string(),
  /** A paid intro (the plan's Paddle discount), applied by the checkout. Absent from old APIs. */
  discountId: z.string().nullable().default(null),
  customData: z.object({ userId: z.string() }),
  customerEmail: z.string().nullable(),
});
export type CheckoutResponse = z.infer<typeof CheckoutResponseSchema>;

/** POST /v1/billing/portal → a short-lived link to Paddle's customer portal (manage / cancel). */
export const PortalResponseSchema = z.object({ url: z.url() });
export type PortalResponse = z.infer<typeof PortalResponseSchema>;
