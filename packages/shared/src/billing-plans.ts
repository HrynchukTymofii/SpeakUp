import { z } from "zod";
import type { FunnelDefinitionV2 } from "./funnel-graph.js";

/**
 * Sellable plans (funnel builder phase 6, brief §3.6b). A plan is a row of the admin's plan
 * catalog pointing at a Paddle price (and, for a paid intro, a Paddle discount); prices, billing
 * cycles and trials live in Paddle. `pro_monthly` is the plan sold before the catalog existed
 * (the API's PADDLE_PRICE_ID_PRO_MONTHLY), still sold while no plan is shown on /pricing.
 */
export const LEGACY_PLAN_ID = "pro_monthly";

/** A plan's id: a catalog row's id, or the legacy plan's. */
export const PlanIdSchema = z.string().regex(/^[a-z0-9_-]{1,64}$/);
export type PlanId = z.infer<typeof PlanIdSchema>;

/** Most plans one paywall offers. */
export const PAYWALL_PLANS_MAX = 4;

/**
 * The plans a paywall offers, in order: `preselected` is picked when it opens (else the first),
 * `highlighted` gets the "best value" look. A paywall without them sells the /pricing plans.
 */
export const PaywallPlansSchema = z
  .strictObject({
    ids: z.array(PlanIdSchema).min(1).max(PAYWALL_PLANS_MAX),
    preselected: PlanIdSchema.optional(),
    highlighted: PlanIdSchema.optional(),
  })
  .superRefine((plans, ctx) => {
    if (new Set(plans.ids).size !== plans.ids.length) {
      ctx.addIssue({ code: "custom", path: ["ids"], message: "A plan is offered once" });
    }
    for (const key of ["preselected", "highlighted"] as const) {
      const id = plans[key];
      if (id !== undefined && !plans.ids.includes(id)) {
        ctx.addIssue({ code: "custom", path: [key], message: "Pick one of the offered plans" });
      }
    }
  });
export type PaywallPlans = z.infer<typeof PaywallPlansSchema>;

/**
 * What a funnel's paywalls sell: the plans they name, in order of first mention, and whether
 * one of them sells the /pricing plans (a paywall without its own). Checkout accepts these.
 */
export function offeredPlanIds(def: FunnelDefinitionV2): { ids: PlanId[]; pricing: boolean } {
  const ids: PlanId[] = [];
  let pricing = false;
  for (const node of Object.values(def.nodes)) {
    if (node.template !== "paywall") continue;
    const plans = node.content.plans;
    if (!plans) {
      pricing = true;
      continue;
    }
    for (const id of plans.ids) if (!ids.includes(id)) ids.push(id);
  }
  return { ids, pricing };
}
