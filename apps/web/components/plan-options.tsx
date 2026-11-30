"use client";

import type { SellablePlan } from "@speakup/shared";
import { useQuery } from "@tanstack/react-query";
import { useId, useState } from "react";
import { UpgradeButton } from "@/components/upgrade-button";
import { track } from "@/funnel/analytics";
import { useIsFunnelPreview } from "@/funnel/preview";
import { getPaddle } from "@/lib/paddle";
import {
  planTerms,
  stripePlanTerms,
  type Intro,
  type Period,
  type PlanTerms,
} from "@/lib/plan-terms";
import { useApi } from "@/lib/use-api";
import { useMe } from "@/lib/use-me";

/**
 * The plans a page sells (`GET /v1/billing/plans`): /pricing's, or with `ids` a funnel paywall's
 * own. Plans no longer on sale are left out by the API; if none of a paywall's are left, the
 * /pricing plans are sold instead, so a paywall is never empty.
 */
export function useSellablePlans(ids?: readonly string[]) {
  const api = useApi();
  const key = ids && ids.length > 0 ? ids.join(",") : null;
  return useQuery({
    queryKey: ["billing-plans", key ?? "pricing"],
    staleTime: 5 * 60 * 1000,
    retry: false,
    queryFn: async () => {
      const own = key ? (await api.getBillingPlans(key.split(","))).plans : [];
      return own.length > 0 ? own : (await api.getBillingPlans()).plans;
    },
  });
}

/**
 * Each plan's terms as Paddle prices them for this visitor (local currency and tax, detected from
 * their IP): one preview of every price, and one per paid intro with its discount. Null terms
 * while Paddle loads, or where it isn't configured.
 */
/** A plan to price: on sale (with Stripe's pricing), or a catalog row (admin pages, none). */
type PricedPlan = Omit<SellablePlan, "pricing"> & { pricing?: SellablePlan["pricing"] };

export function usePlanTerms(plans: readonly PricedPlan[]) {
  const key = plans
    .map((p) => `${p.priceId}:${p.discountId ?? ""}:${p.pricing ? JSON.stringify(p.pricing) : ""}`)
    .join(",");
  return useQuery({
    queryKey: ["plan-terms", key],
    enabled: plans.length > 0,
    staleTime: 60 * 60 * 1000,
    retry: false,
    queryFn: async (): Promise<Record<string, PlanTerms>> => {
      // Stripe: the API already worked out each plan's price.
      const quoted: Record<string, PlanTerms> = {};
      for (const plan of plans) if (plan.pricing) quoted[plan.id] = stripePlanTerms(plan.pricing);
      if (Object.keys(quoted).length === plans.length) return quoted;
      const paddle = await getPaddle();
      if (!paddle) return {};
      const items = [...new Set(plans.map((p) => p.priceId))].map((priceId) => ({
        priceId,
        quantity: 1,
      }));
      const regular = await paddle.PricePreview({ items });
      const intros = await Promise.all(
        plans.map(async (plan): Promise<Intro | null> => {
          if (!plan.discountId) return null;
          const preview = await paddle.PricePreview({
            items: [{ priceId: plan.priceId, quantity: 1 }],
            discountId: plan.discountId,
          });
          const line = preview.data.details.lineItems[0];
          const discount = line?.discounts[0]?.discount;
          if (!line || !discount) return null;
          return {
            total: line.formattedTotals.total,
            recur: discount.recur,
            maxIntervals: discount.maximumRecurringIntervals,
          };
        }),
      );
      const terms: Record<string, PlanTerms> = {};
      plans.forEach((plan, i) => {
        const line = regular.data.details.lineItems.find((l) => l.price.id === plan.priceId);
        if (!line?.price.billingCycle) return;
        terms[plan.id] = planTerms({
          price: line.formattedTotals.total,
          billing: line.price.billingCycle as Period,
          trial: (line.price.trialPeriod as Period | null) ?? null,
          intro: intros[i] ?? null,
        });
      });
      return terms;
    },
  });
}

/**
 * The plans to choose from, as radio cards: name, badge, Paddle's price per period and any trial
 * or intro. One plan is shown as a single card, with nothing to choose. `tone`: the dark Pro card
 * of /pricing, or the page's light background.
 */
export function PlanOptions({
  plans,
  selected,
  onSelect,
  highlighted,
  tone = "light",
}: {
  plans: readonly SellablePlan[];
  selected: string | null;
  onSelect: (id: string) => void;
  highlighted?: string | undefined;
  tone?: "light" | "dark";
}) {
  const name = useId();
  const terms = usePlanTerms(plans).data ?? {};
  const single = plans.length === 1;
  const dark = tone === "dark";
  return (
    <div
      role={single ? undefined : "radiogroup"}
      aria-label={single ? undefined : "Choose a plan"}
      className="flex flex-col gap-2"
    >
      {plans.map((plan) => {
        const t = terms[plan.id];
        const isSelected = single || selected === plan.id;
        const isHighlighted = !single && highlighted === plan.id;
        const body = (
          <>
            <span className="flex min-w-0 flex-col gap-0.5">
              <span className="flex flex-wrap items-center gap-2">
                <span className="font-display text-lg font-semibold">{plan.name}</span>
                {plan.label && (
                  <span className="rounded-full bg-peach px-2 py-0.5 text-xs font-bold text-on-pastel">
                    {plan.label}
                  </span>
                )}
              </span>
              {t?.note && (
                <span className={`text-sm ${dark ? "text-page/70" : "text-muted"}`}>{t.note}</span>
              )}
            </span>
            <span className="shrink-0 text-right font-display text-xl font-semibold tabular-nums">
              {t ? t.price : "…"}
              <span
                className={`block font-sans text-xs font-medium ${dark ? "text-page/60" : "text-muted"}`}
              >
                {t ? `per ${t.per}` : ""}
              </span>
            </span>
          </>
        );
        const card = `flex w-full items-center justify-between gap-3 rounded-[20px] border-2 p-4 text-left ${
          dark
            ? isSelected
              ? "border-peach bg-page/10"
              : "border-page/20"
            : isSelected
              ? "border-ink bg-card"
              : isHighlighted
                ? "border-peach bg-card"
                : "border-line bg-card"
        }`;
        if (single) {
          return (
            <div key={plan.id} className={card}>
              {body}
            </div>
          );
        }
        return (
          <label
            key={plan.id}
            className={`${card} cursor-pointer has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2`}
          >
            <input
              type="radio"
              name={name}
              value={plan.id}
              checked={isSelected}
              onChange={() => onSelect(plan.id)}
              className="sr-only"
            />
            {body}
          </label>
        );
      })}
    </div>
  );
}

/**
 * Choose a plan, then "Upgrade to Pro": what /pricing, Billing and a funnel paywall sell. `ids`:
 * a paywall's own plans (else the /pricing ones); `preselected` is chosen first (else the first
 * plan). Someone already on Pro sees no plans, only UpgradeButton's way to the dashboard.
 */
export function PlanCheckout({
  ids,
  preselected,
  highlighted,
  placement,
  tone = "light",
  onActivated,
  guestCheckout,
  chosen: shared,
  onChoose,
  withoutIntro = false,
}: {
  guestCheckout?: ((planId: string) => Promise<{ url: string }>) | undefined;
  /** A choice shared with another picker on the page (the paywall's two places to buy). */
  chosen?: string | null | undefined;
  onChoose?: ((planId: string) => void) | undefined;
  /** The paywall's offer has ended: show the full prices (the API sells them, too). */
  withoutIntro?: boolean;
  ids?: readonly string[] | undefined;
  preselected?: string | undefined;
  highlighted?: string | undefined;
  placement: "pricing" | "funnel" | "lesson";
  tone?: "light" | "dark";
  onActivated?: () => void;
}) {
  const plans = useSellablePlans(ids);
  const me = useMe();
  const preview = useIsFunnelPreview();
  const alreadyPro = !preview && me.data?.entitlements.plan === "pro";
  const list = (plans.data ?? []).map((plan) =>
    withoutIntro
      ? {
          ...plan,
          discountId: null,
          pricing: plan.pricing && { ...plan.pricing, introAmount: null },
        }
      : plan,
  );
  const [own, setOwn] = useState<string | null>(null);
  const chosen = shared === undefined ? own : shared;
  const choose = onChoose ?? setOwn;
  const setChosen = (planId: string) => {
    track("plan_selected", { plan_id: planId, placement });
    choose(planId);
  };
  const has = (id: string | null | undefined): id is string =>
    !!id && list.some((plan) => plan.id === id);
  const selected = has(chosen) ? chosen : has(preselected) ? preselected : (list[0]?.id ?? null);
  return (
    <div className="flex flex-col gap-4">
      {!alreadyPro && list.length > 0 && (
        <PlanOptions
          plans={list}
          selected={selected}
          onSelect={setChosen}
          highlighted={highlighted}
          tone={tone}
        />
      )}
      {plans.isError && (
        <p role="alert" className="text-sm font-medium text-danger">
          We couldn’t load the plans. Please refresh the page.
        </p>
      )}
      <UpgradeButton
        placement={placement}
        planId={selected}
        {...(onActivated && { onActivated })}
        {...(guestCheckout && { guestCheckout })}
      />
    </div>
  );
}
