"use client";

import { PAYWALL_PLANS_MAX, type AdminPlan, type PaywallPlans } from "@speakup/shared";
import Link from "next/link";
import { useId } from "react";
import { scheduleText } from "@/lib/plan-terms";
import { useAdminPlans } from "../../../plans/plans-view";
import { IconButton, move, withContent, type NodeDraft } from "./node-form";

/**
 * A paywall's plans (funnel builder phase 6, brief §3.6b): which plans of the catalog it offers
 * (1–4, in order), which is picked when it opens and which gets the badge look. None picked: it
 * sells the /pricing plans. Plans themselves are made on the Plans page.
 */
export function PaywallPlansField({ draft }: { draft: NodeDraft }) {
  const ids = useId();
  const catalog = useAdminPlans();
  const node = draft.node;
  if (node.template !== "paywall") return null;
  const current: PaywallPlans | undefined = node.content.plans;
  const offered = current?.ids ?? [];
  const byId = new Map((catalog.data?.plans ?? []).map((plan) => [plan.id, plan]));
  const onSale = (catalog.data?.plans ?? []).filter((plan) => !plan.archived);

  /** Writes the plans; empty means "the /pricing plans". Picks that left the list are dropped. */
  const save = (next: { ids: string[]; preselected?: string; highlighted?: string }) => {
    const keep = (id: string | undefined) => (id && next.ids.includes(id) ? id : undefined);
    const plans =
      next.ids.length === 0
        ? undefined
        : {
            ids: next.ids,
            ...(keep(next.preselected) && { preselected: keep(next.preselected) }),
            ...(keep(next.highlighted) && { highlighted: keep(next.highlighted) }),
          };
    draft.update(withContent(node, { plans }));
  };
  const picks = {
    ids: offered,
    preselected: current?.preselected,
    highlighted: current?.highlighted,
  };
  const toggle = (id: string, on: boolean) =>
    save({ ...picks, ids: on ? [...offered, id] : offered.filter((x) => x !== id) });
  const name = (id: string) => byId.get(id)?.name ?? id;
  const error = draft.errorAt("content.plans") ?? draft.errorAt("content.plans.ids");

  return (
    <section aria-labelledby={`${ids}-title`} className="flex flex-col gap-3">
      <h3 id={`${ids}-title`} className="text-base font-bold">
        Plans
      </h3>
      <p className="text-xs text-muted">
        Up to {PAYWALL_PLANS_MAX}. None picked: this paywall sells the /pricing plans. Prices and
        trials come from Paddle.{" "}
        <Link href="/admin/plans" className="link font-bold">
          Manage plans
        </Link>
      </p>
      {catalog.isPending ? (
        <p className="text-sm text-muted">Loading plans…</p>
      ) : catalog.isError ? (
        <p role="alert" className="text-sm font-medium text-danger">
          Couldn’t load the plans.
        </p>
      ) : onSale.length === 0 && offered.length === 0 ? (
        <p className="text-sm text-muted">No plans yet: add them on the Plans page.</p>
      ) : (
        <ul className="flex flex-col gap-1" aria-label="Plans to offer">
          {onSale.map((plan) => {
            const on = offered.includes(plan.id);
            return (
              <li key={plan.id}>
                <label className="flex min-h-11 items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    className="size-5"
                    checked={on}
                    disabled={!on && offered.length >= PAYWALL_PLANS_MAX}
                    onChange={(event) => toggle(plan.id, event.target.checked)}
                  />
                  <span className="font-bold">{plan.name}</span>
                  <span className="text-muted">{scheduleText(plan.billing, plan.trial)}</span>
                </label>
              </li>
            );
          })}
        </ul>
      )}

      {offered.length > 0 && (
        <>
          <ol aria-label="Offered, in order" className="flex flex-col gap-1">
            {offered.map((id, i) => {
              const plan: AdminPlan | undefined = byId.get(id);
              return (
                <li key={id} className="flex items-center gap-2 text-sm">
                  <span className="min-w-0 flex-1">
                    {i + 1}. {name(id)}
                    {plan?.archived && (
                      <span className="font-medium text-danger"> (archived: not on sale)</span>
                    )}
                    {!plan && catalog.isSuccess && (
                      <span className="font-medium text-danger"> (no such plan)</span>
                    )}
                  </span>
                  <IconButton
                    icon="arrowUp"
                    label={`Move “${name(id)}” up`}
                    disabled={i === 0}
                    onClick={() => save({ ...picks, ids: move(offered, i, -1) })}
                  />
                  <IconButton
                    icon="arrowDown"
                    label={`Move “${name(id)}” down`}
                    disabled={i === offered.length - 1}
                    onClick={() => save({ ...picks, ids: move(offered, i, 1) })}
                  />
                  <IconButton
                    icon="close"
                    label={`Stop offering “${name(id)}”`}
                    onClick={() => toggle(id, false)}
                  />
                </li>
              );
            })}
          </ol>
          {(["preselected", "highlighted"] as const).map((key) => (
            <div key={key} className="flex flex-col gap-1.5">
              <label htmlFor={`${ids}-${key}`} className="text-sm font-bold">
                {key === "preselected" ? "Picked when it opens" : "Highlighted"}
              </label>
              <select
                id={`${ids}-${key}`}
                className="min-h-11 rounded-2xl border border-line bg-card px-3 text-sm"
                value={picks[key] ?? ""}
                onChange={(event) => save({ ...picks, [key]: event.target.value || undefined })}
              >
                <option value="">{key === "preselected" ? "The first plan" : "None"}</option>
                {offered.map((id) => (
                  <option key={id} value={id}>
                    {name(id)}
                  </option>
                ))}
              </select>
            </div>
          ))}
        </>
      )}
      {error && (
        <p role="alert" className="text-sm font-medium text-danger">
          {error}
        </p>
      )}
    </section>
  );
}
