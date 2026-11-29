import { describe, expect, it } from "vitest";
import { FUNNEL_TEMPLATES } from "./funnel-templates.js";
import { offeredPlanIds, PaywallPlansSchema } from "./billing-plans.js";
import type { FunnelDefinitionV2 } from "./funnel-graph.js";

const paywall = (content: unknown) => FUNNEL_TEMPLATES.paywall.contentSchema.safeParse(content);

describe("paywall plans", () => {
  it("are optional: a paywall without them sells the /pricing plans", () => {
    expect(paywall({}).success).toBe(true);
  });

  it("offer 1 to 4 different plans, one of them preselected and one highlighted", () => {
    const plans = { ids: ["weekly", "yearly"], preselected: "yearly", highlighted: "yearly" };
    expect(paywall({ plans }).success).toBe(true);
    expect(PaywallPlansSchema.safeParse({ ids: [] }).success).toBe(false);
    expect(PaywallPlansSchema.safeParse({ ids: ["a", "b", "c", "d", "e"] }).success).toBe(false);
    expect(PaywallPlansSchema.safeParse({ ids: ["a", "a"] }).success).toBe(false);
  });

  it("preselect and highlight only plans they offer", () => {
    expect(PaywallPlansSchema.safeParse({ ids: ["a"], preselected: "b" }).success).toBe(false);
    expect(PaywallPlansSchema.safeParse({ ids: ["a"], highlighted: "b" }).success).toBe(false);
  });

  it("aren't something a variation changes (A/B tests of plans use a split, phase 7)", () => {
    expect(
      FUNNEL_TEMPLATES.paywall.variantSchema.safeParse({ plans: { ids: ["a"] } }).success,
    ).toBe(false);
  });
});

describe("offeredPlanIds", () => {
  const graph = (nodes: FunnelDefinitionV2["nodes"]): FunnelDefinitionV2 => ({
    version: 2,
    start: Object.keys(nodes)[0] ?? "",
    nodes,
    edges: [],
  });

  it("lists every paywall's plans, and whether a paywall sells the /pricing plans", () => {
    const def = graph({
      a: { template: "paywall", content: { plans: { ids: ["weekly", "yearly"] } } },
      b: { template: "paywall", content: { plans: { ids: ["yearly", "monthly"] } } },
      c: { template: "statement", content: { heading: "Hi", body: "There" } },
    });
    expect(offeredPlanIds(def)).toEqual({ ids: ["weekly", "yearly", "monthly"], pricing: false });
    const withDefault = graph({ ...def.nodes, d: { template: "paywall", content: {} } });
    expect(offeredPlanIds(withDefault)).toEqual({
      ids: ["weekly", "yearly", "monthly"],
      pricing: true,
    });
  });

  it("is nothing for a funnel without a paywall", () => {
    const def = graph({ c: { template: "statement", content: { heading: "Hi", body: "x" } } });
    expect(offeredPlanIds(def)).toEqual({ ids: [], pricing: false });
  });
});
