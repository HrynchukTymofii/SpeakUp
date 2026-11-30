import { z } from "zod";
import { PlanIdSchema } from "../billing-plans.js";

/** How often a Paddle price bills, or the length of its trial. */
export const BillingPeriodSchema = z.strictObject({
  interval: z.enum(["day", "week", "month", "year"]),
  frequency: z.number().int().min(1),
});
export type BillingPeriod = z.infer<typeof BillingPeriodSchema>;

/** A Paddle price id (`pri_…`) or discount id (`dsc_…`). */
const PaddleId = (prefix: "pri" | "dsc") =>
  z
    .string()
    .trim()
    .regex(new RegExp(`^${prefix}_[a-z0-9]{10,64}$`), `A Paddle id starting with ${prefix}_`);

/** A plan's price: a Stripe price id (`price_…`), or a Paddle one while Paddle is still on. */
const PriceIdSchema = z
  .string()
  .trim()
  .regex(/^(price_[A-Za-z0-9]{8,64}|pri_[a-z0-9]{10,64})$/, "A Stripe price id (price_…)");
/**
 * A plan's paid intro: a Stripe coupon id (any id the dashboard allows, e.g. `INTRO33`), or a
 * Paddle discount id (`dsc_…`) while Paddle is still on.
 */
const DiscountIdSchema = z
  .string()
  .trim()
  .regex(/^[A-Za-z0-9_-]{1,64}$/, "A Stripe coupon id");

/**
 * One plan of the catalog (`/v1/admin/plans`, admins only). `billing` and `trial` are what Paddle
 * said about the price when the plan was saved (shown in the admin list and the paywall picker);
 * visitors are always shown Paddle's live terms. Archived plans aren't sold any more, but their
 * subscribers stay Pro: plans are never deleted.
 */
export const AdminPlanSchema = z.strictObject({
  id: PlanIdSchema,
  name: z.string(),
  label: z.string().nullable(),
  priceId: z.string(),
  discountId: z.string().nullable(),
  billing: BillingPeriodSchema,
  trial: BillingPeriodSchema.nullable(),
  showOnPricing: z.boolean(),
  pricingOrder: z.number().int(),
  archived: z.boolean(),
});
export type AdminPlan = z.infer<typeof AdminPlanSchema>;

/** GET /v1/admin/plans — every plan, archived last. */
export const AdminPlansResponseSchema = z.strictObject({ plans: z.array(AdminPlanSchema) });
export type AdminPlansResponse = z.infer<typeof AdminPlansResponseSchema>;

/** POST, PATCH and archive answer with the plan as saved. */
export const AdminPlanResponseSchema = z.strictObject({ plan: AdminPlanSchema });
export type AdminPlanResponse = z.infer<typeof AdminPlanResponseSchema>;

const editable = {
  name: z.string().trim().min(1).max(60),
  label: z.string().trim().max(30).nullable(),
  discountId: DiscountIdSchema.nullable(),
  showOnPricing: z.boolean(),
  pricingOrder: z.number().int().min(0).max(1000),
};

/**
 * POST /v1/admin/plans. The API checks the price with Paddle (it exists, is active and bills on a
 * schedule) and the discount, if any, before saving.
 */
export const CreatePlanBodySchema = z.strictObject({ ...editable, priceId: PriceIdSchema });
export type CreatePlanBody = z.infer<typeof CreatePlanBodySchema>;

/**
 * PATCH /v1/admin/plans/:id. The price can't change: subscribers keep the price they bought, so a
 * new price is a new plan (archive the old one).
 */
export const UpdatePlanBodySchema = z
  .strictObject(editable)
  .partial()
  .refine((body) => Object.keys(body).length > 0, "Change at least one thing");
export type UpdatePlanBody = z.infer<typeof UpdatePlanBodySchema>;

/** POST /v1/admin/plans/:id/archive. Refused while a funnel's paywall offers the plan. */
export const ArchivePlanBodySchema = z.strictObject({ archived: z.boolean() });
export type ArchivePlanBody = z.infer<typeof ArchivePlanBodySchema>;

export const PlanParamsSchema = z.object({ id: PlanIdSchema });
