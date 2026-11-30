import { z } from "zod";
import { PAYWALL_PLANS_MAX, PlanIdSchema } from "../billing-plans.js";

/**
 * Billing contracts (SPEC §8). The web app never decides who is Pro: it only opens the checkout.
 * Paddle's webhook is the source of truth for entitlements.
 */

/**
 * What a plan costs, as the provider charges it (Stripe: worked out by the API, since the browser
 * can't ask Stripe). Amounts are in minor units (cents). `amount`: each billing period after any
 * intro; `introAmount`: the first period with the plan's coupon (null without one); `trial`: a
 * paid trial before the first period (`days`, and its one-off `fee`), or null.
 */
export const PlanPricingSchema = z.strictObject({
  currency: z.string().length(3),
  amount: z.number().int().min(0),
  introAmount: z.number().int().min(0).nullable(),
  billing: z.strictObject({
    interval: z.enum(["day", "week", "month", "year"]),
    frequency: z.number().int().min(1),
  }),
  trial: z.strictObject({ days: z.number().int().min(1), fee: z.number().int().min(0) }).nullable(),
});
export type PlanPricing = z.infer<typeof PlanPricingSchema>;

/**
 * A plan on sale, as /pricing and a funnel paywall show it. What it costs, how often it bills and
 * any trial come from the provider: Stripe's are worked out by the API (`pricing`); Paddle's from
 * Paddle.js (PricePreview of `priceId`, with `discountId` for a paid intro).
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
  /** Set when the API knows the price (Stripe); Paddle pages ask Paddle.js instead. */
  pricing: PlanPricingSchema.nullable().default(null),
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
 * POST /v1/billing/checkout → Paddle: everything Paddle.js needs to open the overlay checkout
 * (`customData.userId` comes back on every webhook, which is how a payment is tied to our user).
 * Stripe: the Checkout Session page to send the buyer to.
 */
export const PaddleCheckoutSchema = z.object({
  priceId: z.string(),
  /** A paid intro (the plan's Paddle discount), applied by the checkout. Absent from old APIs. */
  discountId: z.string().nullable().default(null),
  customData: z.object({ userId: z.string() }),
  customerEmail: z.string().nullable(),
});
/** Stripe: a Checkout Session's page (Apple Pay, Google Pay, cards) to send the buyer to. */
export const StripeCheckoutSchema = z.object({ provider: z.literal("stripe"), url: z.url() });
export const CheckoutResponseSchema = z.union([StripeCheckoutSchema, PaddleCheckoutSchema]);
export type CheckoutResponse = z.infer<typeof CheckoutResponseSchema>;

/**
 * POST /v1/funnel/checkout (guest): buy a plan of the funnel's paywall before any account
 * exists (Stripe only). `returnPath`: the paywall's page, where the buyer comes back to create
 * their account (`?checkout=success`) or to try again (`?checkout=cancel`).
 */
export const FunnelCheckoutBodySchema = z.strictObject({
  planId: PlanIdSchema,
  returnPath: z.string().regex(/^\/(start|f\/[a-z0-9-]{1,64})\/[a-z0-9-]{1,64}$/),
});
export type FunnelCheckoutBody = z.infer<typeof FunnelCheckoutBodySchema>;
export const FunnelCheckoutResponseSchema = StripeCheckoutSchema;

/** POST /v1/billing/portal → a short-lived link to Paddle's customer portal (manage / cancel). */
export const PortalResponseSchema = z.object({ url: z.url() });
export type PortalResponse = z.infer<typeof PortalResponseSchema>;
