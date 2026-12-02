"use client";

import type { AdminPlan, CreatePlanBody } from "@speakup/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useId, useState, type FormEvent } from "react";
import { Mascot } from "@/components/mascot";
import { adminApi as api, ApiClientError } from "@/lib/api";
import { scheduleText, stripePlanTerms } from "@/lib/plan-terms";
import { SignOutButton } from "./sign-out-button";

export const PLANS_KEY = ["admin-plans"];

/** 44 px tap targets for admin actions (design-system.md). */
const SMALL_BUTTON = "btn btn-sm min-h-11";
const INPUT = "min-h-11 w-full rounded-2xl border border-line bg-card px-3 text-sm";

function errorText(error: unknown): string {
  if (error instanceof ApiClientError && error.status < 500) return error.message;
  return "Something went wrong. Please try again.";
}

/** The plan catalog (GET /v1/admin/plans); the editor's paywall settings use it too. */
export function useAdminPlans() {
  return useQuery({
    queryKey: PLANS_KEY,
    queryFn: () => api.getAdminPlans(),
    retry: (count, err) => !(err instanceof ApiClientError && err.status < 500) && count < 1,
  });
}

/**
 * What each plan on sale costs now, as the API works it out from Stripe (GET /v1/billing/plans):
 * "$9.99 per week · 3 days free, then $9.99 per week", or null where Stripe gave no price.
 * Archived plans aren't on sale, so they aren't asked for.
 */
function usePriceNow(plans: readonly AdminPlan[]) {
  const ids = plans.filter((plan) => !plan.archived).map((plan) => plan.id);
  return useQuery({
    queryKey: ["admin-plan-pricing", ids.join(",")],
    enabled: ids.length > 0,
    staleTime: 5 * 60 * 1000,
    retry: false,
    queryFn: async (): Promise<Record<string, string | null>> => {
      const { plans: onSale } = await api.getPlanPricing(ids);
      const now: Record<string, string | null> = {};
      for (const plan of onSale) {
        const terms = plan.pricing && stripePlanTerms(plan.pricing);
        now[plan.id] = terms
          ? `${terms.price} per ${terms.per}${terms.note ? ` · ${terms.note}` : ""}`
          : null;
      }
      return now;
    },
  });
}

/** The page's top row: where you are, and signing out. */
function Header() {
  return (
    <div className="flex items-center justify-between gap-3">
      <p className="eyebrow">SpeakUp admin</p>
      <SignOutButton />
    </div>
  );
}

/**
 * Plans (funnel builder phase 6, brief §3.6b): the subscriptions funnels' paywalls and /pricing
 * sell. A plan names a Stripe price (the API checks it with Stripe) and may carry a Stripe coupon
 * for a paid intro; what it costs now, as the API prices it, is shown next to each to confirm.
 * Plans are archived, never deleted, and their price never changes: a new price is a new plan.
 */
export function PlansView() {
  const plans = useAdminPlans();
  const priceNow = usePriceNow(plans.data?.plans ?? []);

  if (plans.isPending) return <p className="text-muted">Loading…</p>;
  if (plans.isError) {
    const status = plans.error instanceof ApiClientError ? plans.error.status : 0;
    return (
      <div className="flex flex-col items-center gap-5 pt-10 text-center">
        <Mascot mood="thinking" size={96} />
        <h1 className="text-[28px] leading-tight font-bold tracking-[-0.02em]">
          {status === 403 ? "This page is for admins" : "Couldn’t load the plans"}
        </h1>
        {status !== 403 && (
          <p role="alert" className="text-muted">
            {errorText(plans.error)}
          </p>
        )}
        <SignOutButton />
      </div>
    );
  }

  return (
    <>
      <Header />
      <div>
        <h1 className="font-display text-[40px] leading-none font-semibold tracking-tight">
          Plans
        </h1>
        <p className="mt-2 text-muted">
          The subscriptions you sell. Prices and billing periods are set in Stripe; a plan points at
          a Stripe price, a Stripe coupon gives it a paid intro, and a paid trial is set on the
          price&apos;s metadata (trial_days, trial_fee_price). Plans shown on /pricing are sold
          there and in the app, in their order; a funnel’s paywall can offer any plans (pick them in
          the paywall’s settings in the editor). Until a plan is shown on /pricing, /pricing sells
          the original monthly price.
        </p>
      </div>
      <NewPlan />
      {plans.data.plans.length === 0 ? (
        <p className="text-muted">No plans yet.</p>
      ) : (
        <ul className="flex flex-col gap-4">
          {plans.data.plans.map((plan) => (
            <li key={plan.id}>
              <PlanCard plan={plan} priceNow={priceNowText(plan, priceNow)} />
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

/** The "Price now" line: the price, "…" while asking, or why there is none. */
function priceNowText(plan: AdminPlan, priceNow: ReturnType<typeof usePriceNow>): string {
  if (plan.archived) return "Not on sale";
  if (priceNow.isPending) return "…";
  if (priceNow.isError) return "Couldn’t load the price";
  return priceNow.data[plan.id] ?? "No Stripe price";
}

type FormValues = {
  name: string;
  label: string;
  priceId: string;
  discountId: string;
  showOnPricing: boolean;
  pricingOrder: string;
};

const EMPTY: FormValues = {
  name: "",
  label: "",
  priceId: "",
  discountId: "",
  showOnPricing: false,
  pricingOrder: "0",
};

/** The editable fields as the API takes them (empty optional text is null). */
function toBody(values: FormValues) {
  return {
    name: values.name.trim(),
    label: values.label.trim() || null,
    discountId: values.discountId.trim() || null,
    showOnPricing: values.showOnPricing,
    pricingOrder: Number.parseInt(values.pricingOrder, 10) || 0,
  };
}

/** The plan form's fields; the price only when adding (it never changes). */
function PlanFields({
  values,
  onChange,
  withPrice,
}: {
  values: FormValues;
  onChange: (values: FormValues) => void;
  withPrice: boolean;
}) {
  const id = useId();
  const set = (key: keyof FormValues) => (event: { target: { value: string } }) =>
    onChange({ ...values, [key]: event.target.value });
  const field = (key: keyof FormValues, label: string, hint?: string, required = false) => (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={`${id}-${key}`} className="text-sm font-bold">
        {label}
      </label>
      {hint && (
        <p id={`${id}-${key}-hint`} className="text-xs text-muted">
          {hint}
        </p>
      )}
      <input
        id={`${id}-${key}`}
        className={INPUT}
        value={String(values[key])}
        onChange={set(key)}
        required={required}
        {...(hint && { "aria-describedby": `${id}-${key}-hint` })}
      />
    </div>
  );
  return (
    <div className="flex flex-col gap-4">
      {field("name", "Name", "What visitors read, e.g. “Weekly” or “Yearly”.", true)}
      {withPrice &&
        field(
          "priceId",
          "Price id",
          "price_… of a recurring price in Stripe (a paid trial: trial_days and trial_fee_price in its metadata).",
          true,
        )}
      {field(
        "discountId",
        "Coupon id (optional)",
        "A Stripe coupon for a paid intro, e.g. $10 off the first 4 weeks.",
      )}
      {field("label", "Badge (optional)", "e.g. “Best value”.")}
      <label className="flex min-h-11 items-center gap-2 text-sm font-bold">
        <input
          type="checkbox"
          className="size-5"
          checked={values.showOnPricing}
          onChange={(event) => onChange({ ...values, showOnPricing: event.target.checked })}
        />
        Show on /pricing and in the app
      </label>
      <div className="flex flex-col gap-1.5">
        <label htmlFor={`${id}-order`} className="text-sm font-bold">
          Order on /pricing
        </label>
        <input
          id={`${id}-order`}
          type="number"
          min={0}
          max={1000}
          className={INPUT}
          value={values.pricingOrder}
          onChange={set("pricingOrder")}
        />
      </div>
    </div>
  );
}

function NewPlan() {
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [values, setValues] = useState(EMPTY);
  const create = useMutation({
    mutationFn: (body: CreatePlanBody) => api.createPlan(body),
    onSuccess: () => {
      setValues(EMPTY);
      setOpen(false);
      void queryClient.invalidateQueries({ queryKey: PLANS_KEY });
    },
  });
  if (!open) {
    return (
      <button
        type="button"
        className={`${SMALL_BUTTON} btn-primary w-fit`}
        onClick={() => setOpen(true)}
      >
        Add plan
      </button>
    );
  }
  const submit = (event: FormEvent) => {
    event.preventDefault();
    create.mutate({ ...toBody(values), priceId: values.priceId.trim() });
  };
  return (
    <form onSubmit={submit} aria-label="New plan" className="card flex flex-col gap-4">
      <h2 className="font-display text-xl font-semibold">New plan</h2>
      <PlanFields values={values} onChange={setValues} withPrice />
      {create.error && (
        <p role="alert" className="text-sm font-medium text-danger">
          {errorText(create.error)}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <button type="submit" className={`${SMALL_BUTTON} btn-primary`} disabled={create.isPending}>
          {create.isPending ? "Checking the price…" : "Add plan"}
        </button>
        <button
          type="button"
          className={`${SMALL_BUTTON} btn-secondary`}
          onClick={() => setOpen(false)}
        >
          Cancel
        </button>
      </div>
    </form>
  );
}

function PlanCard({ plan, priceNow }: { plan: AdminPlan; priceNow: string }) {
  const queryClient = useQueryClient();
  const [editing, setEditing] = useState(false);
  const [values, setValues] = useState<FormValues>(() => ({
    name: plan.name,
    label: plan.label ?? "",
    priceId: plan.priceId,
    discountId: plan.discountId ?? "",
    showOnPricing: plan.showOnPricing,
    pricingOrder: String(plan.pricingOrder),
  }));
  const refresh = () => queryClient.invalidateQueries({ queryKey: PLANS_KEY });
  const update = useMutation({
    mutationFn: () => api.updatePlan(plan.id, toBody(values)),
    onSuccess: () => {
      setEditing(false);
      void refresh();
    },
  });
  const archive = useMutation({
    mutationFn: (archived: boolean) => api.archivePlan(plan.id, archived),
    onSuccess: () => void refresh(),
  });
  const failed = update.error ?? archive.error;

  return (
    <article
      aria-labelledby={`plan-${plan.id}`}
      className={`card flex flex-col gap-3 ${plan.archived ? "opacity-70" : ""}`}
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id={`plan-${plan.id}`} className="font-display text-xl font-semibold">
          {plan.name}
        </h2>
        <span className="text-sm text-muted">
          {plan.archived
            ? "Archived"
            : plan.showOnPricing
              ? `On /pricing · #${plan.pricingOrder}`
              : "Paywalls only"}
        </span>
      </div>
      <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm">
        <dt className="text-muted">Schedule</dt>
        <dd>{scheduleText(plan.billing, plan.trial)}</dd>
        <dt className="text-muted">Price now</dt>
        <dd>{priceNow}</dd>
        <dt className="text-muted">Price</dt>
        <dd className="break-all">{plan.priceId}</dd>
        {plan.discountId && (
          <>
            <dt className="text-muted">Intro</dt>
            <dd className="break-all">{plan.discountId}</dd>
          </>
        )}
        {plan.label && (
          <>
            <dt className="text-muted">Badge</dt>
            <dd>{plan.label}</dd>
          </>
        )}
      </dl>
      {editing && (
        <form
          aria-label={`Edit ${plan.name}`}
          onSubmit={(event) => {
            event.preventDefault();
            update.mutate();
          }}
          className="flex flex-col gap-4 border-t border-line pt-4"
        >
          <PlanFields values={values} onChange={setValues} withPrice={false} />
          <div className="flex flex-wrap gap-2">
            <button
              type="submit"
              className={`${SMALL_BUTTON} btn-primary`}
              disabled={update.isPending}
            >
              Save
            </button>
            <button
              type="button"
              className={`${SMALL_BUTTON} btn-secondary`}
              onClick={() => setEditing(false)}
            >
              Cancel
            </button>
          </div>
        </form>
      )}
      {failed && (
        <p role="alert" className="text-sm font-medium text-danger">
          {errorText(failed)}
        </p>
      )}
      {!editing && (
        <div className="flex flex-wrap gap-2">
          {!plan.archived && (
            <button
              type="button"
              className={`${SMALL_BUTTON} btn-secondary`}
              onClick={() => setEditing(true)}
            >
              Edit
            </button>
          )}
          <button
            type="button"
            className={`${SMALL_BUTTON} btn-secondary`}
            disabled={archive.isPending}
            onClick={() => archive.mutate(!plan.archived)}
          >
            {plan.archived ? "Sell again" : "Archive"}
          </button>
        </div>
      )}
    </article>
  );
}
