import type { DbClient } from "@speakup/db";
import {
  LEGACY_PLAN_ID,
  offeredPlanIds,
  type AdminPlan,
  type BillingPeriod,
  type PlanId,
  type SellablePlan,
} from "@speakup/shared";
import { sessionDefinition } from "./funnel-versions.js";
import type { PaymentProvider } from "./payments/types.js";

/*
 * The plan catalog (issue #71, brief §3.6b): which Paddle prices are sold where. Prices, cycles
 * and trials live in Paddle; this decides which plan a page offers and which a buyer may check
 * out. With no plan on /pricing (or before the migration has run), the env price is sold as the
 * plan `pro_monthly`, exactly as before the catalog.
 */

type Db = DbClient;

export type PlanRow = {
  id: string;
  name: string;
  label: string | null;
  paddlePriceId: string;
  paddleDiscountId: string | null;
  billingInterval: string;
  billingFrequency: number;
  trialInterval: string | null;
  trialFrequency: number | null;
  showOnPricing: boolean;
  pricingOrder: number;
  archivedAt: Date | null;
};

/** Prisma's "table does not exist": the API is deployed but the catalog migration hasn't run. */
export const isMissingTable = (err: unknown) =>
  typeof err === "object" && err !== null && "code" in err && err.code === "P2021";
/** Prisma's "column does not exist": a migration that adds a column hasn't run yet. */
export const isMissingColumn = (err: unknown) =>
  typeof err === "object" && err !== null && "code" in err && err.code === "P2022";

/** Catalog rows, or none before the migration has run (the env price is sold meanwhile). */
async function rows(db: Db, where: object, orderBy?: object): Promise<PlanRow[]> {
  try {
    return await db.billingPlan.findMany({ where, ...(orderBy && { orderBy }) });
  } catch (err) {
    if (isMissingTable(err)) return [];
    throw err;
  }
}

const period = (interval: string, frequency: number) => ({ interval, frequency }) as BillingPeriod;

export function toSellable(row: PlanRow): SellablePlan {
  return {
    id: row.id,
    name: row.name,
    label: row.label,
    priceId: row.paddlePriceId,
    discountId: row.paddleDiscountId,
    pricing: null,
  };
}

/**
 * The plans with what they cost, where the provider says it here (Stripe: the browser can't ask
 * Stripe). A price Stripe can't quote is left without one rather than failing the page.
 */
export async function withPricing(
  payments: PaymentProvider,
  plans: SellablePlan[],
): Promise<SellablePlan[]> {
  return Promise.all(
    plans.map(async (plan) => ({
      ...plan,
      pricing: await payments.quote(plan.priceId, plan.discountId).catch(() => null),
    })),
  );
}

export function toAdminPlan(row: PlanRow): AdminPlan {
  const { pricing: _pricing, ...sellable } = toSellable(row);
  return {
    ...sellable,
    billing: period(row.billingInterval, row.billingFrequency),
    trial:
      row.trialInterval && row.trialFrequency
        ? period(row.trialInterval, row.trialFrequency)
        : null,
    showOnPricing: row.showOnPricing,
    pricingOrder: row.pricingOrder,
    archived: row.archivedAt !== null,
  };
}

/** The plan sold before the catalog: the env price, monthly. */
export const legacyPlan = (priceId: string): SellablePlan => ({
  id: LEGACY_PLAN_ID,
  name: "SpeakUp Pro",
  label: null,
  priceId,
  discountId: null,
  pricing: null,
});

/** What /pricing (and a paywall without its own plans) sells, in order. */
export async function pricingPlans(db: Db, legacyPriceId: string): Promise<SellablePlan[]> {
  const shown = await rows(db, { showOnPricing: true, archivedAt: null }, [
    { pricingOrder: "asc" },
    { createdAt: "asc" },
  ]);
  return shown.length > 0 ? shown.map(toSellable) : [legacyPlan(legacyPriceId)];
}

/** The named plans that are on sale, in the order asked; unknown and archived ones left out. */
export async function plansByIds(db: Db, ids: readonly PlanId[]): Promise<SellablePlan[]> {
  const found = await rows(db, { id: { in: [...ids] }, archivedAt: null });
  return ids.flatMap((id) => {
    const row = found.find((r) => r.id === id);
    return row ? [toSellable(row)] : [];
  });
}

/**
 * Every price whose subscription is Pro: every catalog plan's, archived ones included (their
 * subscribers keep renewing at it), and the env price.
 */
export async function proPriceIds(db: Db, legacyPriceId: string): Promise<Set<string>> {
  const all = await rows(db, {});
  return new Set([legacyPriceId, ...all.map((row) => row.paddlePriceId)]);
}

/** How many of a buyer's funnel sessions checkout looks at (the most recently claimed). */
const SESSIONS_CHECKED = 20;

/**
 * The plan a signed-in user may check out: one on /pricing, or one offered by a paywall of a
 * funnel version one of their claimed funnel sessions played (any of them: a buyer may come back
 * to an older funnel's open paywall). Null for any other plan.
 *
 * This decides what our pages sell; it can't stop someone opening Paddle.js's checkout for a
 * known price themselves (the price ids are public). Real price protection would need
 * server-created transactions or Paddle-side discount restrictions (SPEC §8).
 */
export async function checkoutPlan(
  db: Db,
  userId: string,
  planId: PlanId,
  legacyPriceId: string,
): Promise<SellablePlan | null> {
  const pricing = await pricingPlans(db, legacyPriceId);
  const onPricing = pricing.find((plan) => plan.id === planId);
  if (onPricing) return onPricing;

  const sessions = await db.funnelSession.findMany({
    where: { userId, funnelId: { not: null } },
    orderBy: { claimedAt: "desc" },
    take: SESSIONS_CHECKED,
    select: { funnelId: true, funnelVersion: true },
  });
  let offered = false;
  for (const session of sessions) {
    if (offeredPlanIds(await sessionDefinition(db, session)).ids.includes(planId)) {
      offered = true;
      break;
    }
  }
  if (!offered) return null;
  const [plan] = await plansByIds(db, [planId]);
  return plan ?? null;
}

/**
 * The plan a funnel guest may buy (Stripe guest checkout): one the paywall of the funnel version
 * their session plays offers (a paywall without its own plans offers the /pricing ones).
 */
export async function guestCheckoutPlan(
  db: Db,
  session: { funnelId: string | null; funnelVersion: number | null },
  planId: PlanId,
  legacyPriceId: string,
): Promise<SellablePlan | null> {
  const offered = offeredPlanIds(await sessionDefinition(db, session));
  if (offered.ids.includes(planId)) {
    const [plan] = await plansByIds(db, [planId]);
    return plan ?? null;
  }
  if (!offered.pricing) return null;
  return (await pricingPlans(db, legacyPriceId)).find((plan) => plan.id === planId) ?? null;
}
