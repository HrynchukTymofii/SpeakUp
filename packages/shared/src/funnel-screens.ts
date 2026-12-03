import { z } from "zod";
import { DEFAULT_FUNNEL_DEFINITION } from "./funnel-default.js";
import {
  FunnelDraftDefinitionSchema,
  NEEDS_BEFORE,
  TYPE_NAMES,
  type FunnelDraftDefinition,
  type FunnelStepDef,
  type FunnelStepType,
} from "./funnel-definition.js";
import {
  FunnelDraftDefinitionV2Schema,
  graphRuleIssues,
  toV2,
  type FunnelDefinitionV2,
} from "./funnel-graph.js";
import { nodeExits, nodeKinds } from "./funnel-templates.js";

/**
 * The screens the funnel editor can add to a funnel (funnel builder part 4). Screens are code: a
 * developer adds a new one here (and, for a new template, its renderer in apps/web/funnel/templates).
 * Admins only choose which of them a funnel shows and in what order. Today the library is every
 * screen of the bundled default funnel.
 */
export const FUNNEL_SCREEN_LIBRARY: readonly FunnelStepDef[] = DEFAULT_FUNNEL_DEFINITION.steps;

/**
 * Orders that pass FunnelDefinitionSchema but break for visitors: a screen that relies on one
 * that hasn't happened yet, or screens after the paywall (nobody gets past it). Indexes are
 * positions in `steps`.
 */
export function funnelFlowIssues(
  steps: readonly FunnelStepDef[],
): { index: number; message: string }[] {
  const issues: { index: number; message: string }[] = [];
  const seen = new Set<FunnelStepType>();
  steps.forEach((step, index) => {
    for (const { needs, why } of NEEDS_BEFORE[step.type] ?? []) {
      if (!seen.has(needs)) {
        issues.push({ index, message: `Needs the ${TYPE_NAMES[needs]} before it: ${why}.` });
      }
    }
    if (step.type === "paywall" && index !== steps.length - 1) {
      issues.push({ index, message: "Must be the last screen: nobody gets past the paywall." });
    }
    seen.add(step.type);
  });
  return issues;
}

/**
 * A screen every path of a funnel should reach, and whether it can be published without it.
 * `paths`: some paths that miss it (node ids from the start to where the path ends, at most
 * MISSING_PATHS_SHOWN), so the editor can point at them; empty when the funnel has no such
 * screen at all.
 */
export type MissingScreen = {
  type: Extract<FunnelStepType, "auth_gate" | "paywall">;
  required: boolean;
  message: string;
  paths: string[][];
};

/** How many of the paths missing a screen are named; a funnel can have very many paths. */
export const MISSING_PATHS_SHOWN = 5;

/**
 * Sign-up is required on every path: without it a visitor gets no account, so the funnel can't
 * keep their recording or sell them a plan. A paywall is only suggested: a path without one ends
 * in the app on the free plan, the same exit as "Continue with the free plan".
 */
const EXPECTED_SCREENS: readonly (Pick<MissingScreen, "type" | "required"> & {
  absent: string;
  onSomePaths: string;
})[] = [
  {
    type: "auth_gate",
    required: true,
    absent:
      "No sign-up screen. Visitors need one to create an account, so you can't publish without it.",
    onSomePaths:
      "Some paths don't reach a sign-up screen. Visitors on them can't create an account, so you can't publish until every path has one.",
  },
  {
    type: "paywall",
    required: false,
    absent: "No paywall. Visitors will go straight to the app on the free plan.",
    onSomePaths:
      "Some paths have no paywall. Visitors on them go straight to the app on the free plan.",
  },
];

/** Stops a path search on a looped draft (refused anyway) from running away. */
const PATH_SEARCH_BUDGET = 10_000;

/**
 * Up to `limit` paths from the start that never pass a screen of any of `templates` (its kinds:
 * nodeKinds). A path ends at a screen with no exits or with an exit not connected yet. Works on any
 * draft, loops included.
 */
function pathsWithout(
  def: FunnelDefinitionV2,
  templates: readonly string[],
  limit: number,
): string[][] {
  const { nodes, edges, start } = def;
  const node = (id: string) => (Object.hasOwn(nodes, id) ? nodes[id] : undefined);
  if (!node(start)) return [];

  const out = new Map<string, Map<string, string>>();
  for (const { from, exit, to } of edges) {
    if (!node(from) || !node(to)) continue;
    const exits = out.get(from) ?? new Map<string, string>();
    if (!exits.has(exit)) exits.set(exit, to);
    out.set(from, exits);
  }
  /** Where each exit leads; undefined where the path ends. */
  const targets = (id: string): (string | undefined)[] => {
    const n = node(id);
    return n ? nodeExits(n).map((exit) => out.get(id)?.get(exit)) : [];
  };

  // escapes(id): some path from `id` to an end avoids the template.
  const memo = new Map<string, boolean>();
  const onStack = new Set<string>();
  const escapes = (id: string): boolean => {
    const known = memo.get(id);
    if (known !== undefined) return known;
    const n = node(id);
    if ((n && nodeKinds(n).some((kind) => templates.includes(kind))) || onStack.has(id)) {
      return false;
    }
    onStack.add(id);
    const next = targets(id);
    const result = next.length === 0 || next.some((to) => to === undefined || escapes(to));
    onStack.delete(id);
    memo.set(id, result);
    return result;
  };

  // Steps only into screens that escape, so every step leads to a path: cheap even when the
  // funnel has very many paths.
  const paths: string[][] = [];
  let budget = PATH_SEARCH_BUDGET;
  const walk = (id: string, before: string[]) => {
    if (paths.length >= limit || budget-- <= 0) return;
    const path = [...before, id];
    const next = targets(id);
    if (next.length === 0 || next.includes(undefined)) paths.push(path);
    for (const to of new Set(next)) {
      if (to !== undefined && !path.includes(to) && escapes(to)) walk(to, path);
    }
  };
  if (escapes(start)) walk(start, []);
  return paths.slice(0, limit);
}

/**
 * The expected screens this funnel doesn't reach on every path, in the order above. A v1 list is
 * checked as the chain it plays as (`toV2`).
 */
export function missingScreens(def: FunnelDraftDefinition | FunnelDefinitionV2): MissingScreen[] {
  const graph = toV2(def);
  const templates = new Set<string>(Object.values(graph.nodes).flatMap(nodeKinds));
  return EXPECTED_SCREENS.flatMap(({ type, required, absent, onSomePaths }) => {
    // An email gate (or a block screen asking for the email) stands in for sign-up: the account
    // is made after payment (Unmuted v1).
    const counted: string[] = type === "auth_gate" ? [type, "email_gate"] : [type];
    if (!counted.some((t) => templates.has(t))) {
      return [{ type, required, message: absent, paths: [] }];
    }
    const paths = pathsWithout(graph, counted, MISSING_PATHS_SHOWN);
    return paths.length === 0 ? [] : [{ type, required, message: onSomePaths, paths }];
  });
}

/** A v1 list the editor may save: valid, and its screens run in a working order. */
const EditableListSchema = FunnelDraftDefinitionSchema.superRefine(({ steps }, ctx) => {
  for (const { index, message } of funnelFlowIssues(steps)) {
    ctx.addIssue({ code: "custom", path: ["steps", index], message });
  }
});

/**
 * What the admin editor may save: a v2 graph with a sound structure (FunnelDraftDefinitionV2Schema:
 * it may be half-built, with screens nothing leads to yet, exits not connected yet, even a loop or
 * a broken order on some path), or a v1 list whose screens run in a working order. It may be empty,
 * and may lack screens publishing needs, so work in progress can always be kept. Serving stays on
 * the served schemas, so a stricter rule here never takes a funnel that's already live off the air.
 */
export const EditableFunnelDefinitionSchema = z.discriminatedUnion("version", [
  EditableListSchema,
  FunnelDraftDefinitionV2Schema,
]);
export type EditableFunnelDefinition = z.infer<typeof EditableFunnelDefinitionSchema>;

/**
 * What may be published: an editable definition with at least one screen that passes the graph
 * rules (graphRuleIssues: every exit connected once any is, no loops, every screen reachable, the
 * order rules on every path), and whose every path reaches a sign-up screen (missingScreens). A
 * path without a paywall is only a warning the editor shows.
 */
export const PublishableFunnelDefinitionSchema = EditableFunnelDefinitionSchema.superRefine(
  (def, ctx) => {
    const path = [def.version === 1 ? "steps" : "nodes"];
    const empty = def.version === 1 ? def.steps.length === 0 : Object.keys(def.nodes).length === 0;
    if (empty) {
      ctx.addIssue({ code: "custom", path, message: "Add at least one screen." });
      return;
    }
    if (def.version === 2) {
      for (const issue of graphRuleIssues(def)) ctx.addIssue({ code: "custom", ...issue });
    }
    for (const { required, message } of missingScreens(def)) {
      if (required) ctx.addIssue({ code: "custom", path, message });
    }
  },
);
export type PublishableFunnelDefinition = z.infer<typeof PublishableFunnelDefinitionSchema>;
