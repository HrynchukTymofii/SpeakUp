import { z } from "zod";
import type { FunnelAnswers } from "./funnel.js";
import { FunnelStepIdSchema } from "./funnel-definition.js";
import { matchesFunnelRule, type FunnelDefinitionV2 } from "./funnel-graph.js";
import {
  ELSE_EXIT,
  isSplitNode,
  type FunnelRouterNodeDef,
  type FunnelSplitNodeDef,
} from "./funnel-templates.js";

/**
 * Nodes without UI that pick where a visitor goes next (funnel builder phase 7, brief §3.1 and
 * §3.6b): a router checks earlier answers, a split follows the branch the API drew for the
 * session. The engine (apps/web/funnel/engine.ts) passes straight through them, like a union, and
 * reports each wire walked (FunnelHop).
 */

/**
 * The exit a visitor leaves a router through: the first rule that holds for the app's view of
 * their answers (`toAppAnswers`, from the screens on their path), else "else".
 */
export function routerExit(node: FunnelRouterNodeDef, answers: FunnelAnswers): string {
  return node.content.rules.find((rule) => matchesFunnelRule(rule.when, answers))?.id ?? ELSE_EXIT;
}

/**
 * A session's split draws (`FunnelSession.splits`): split node id → the branch id it drew. Branch
 * ids are exit names, so the same pattern.
 */
export const SessionSplitsSchema = z.record(
  FunnelStepIdSchema,
  z.string().regex(/^[a-z0-9-]{1,64}$/),
);
export type SessionSplits = z.infer<typeof SessionSplitsSchema>;

/**
 * The branch a roll of 0–99 lands on: each branch takes `weight` consecutive numbers, in order,
 * so a branch weighted 0 is never drawn. A roll outside 0–99 (a bug) takes the first branch.
 */
export function pickSplitBranch(node: FunnelSplitNodeDef, roll: number): string {
  const { branches } = node.content;
  let upTo = 0;
  for (const branch of branches) {
    upTo += branch.weight;
    if (roll < upTo) return branch.id;
  }
  return branches[0]?.id ?? "";
}

/**
 * The exit a visitor leaves split `nodeId` through: the branch their session drew. Without one
 * (offline, a session from before splits, a draw the API hasn't sent yet) the first branch, so the
 * funnel still goes on; the client never draws by itself, or a reload could change the branch.
 */
export function splitExit(node: FunnelSplitNodeDef, nodeId: string, splits: SessionSplits): string {
  const drawn = Object.hasOwn(splits, nodeId) ? splits[nodeId] : undefined;
  const { branches } = node.content;
  return branches.find((branch) => branch.id === drawn)?.id ?? branches[0]?.id ?? "";
}

/**
 * Every split of `def` drawn for one session: draws in `assigned` that are still a branch of
 * their split are kept (so a visitor never changes branch), the rest are drawn with `roll` (a
 * whole number from 0 to 99; the API passes `crypto.randomInt(100)`). Entries for nodes that
 * aren't splits of `def` are dropped.
 */
export function assignSplits(
  def: FunnelDefinitionV2,
  assigned: SessionSplits,
  roll: () => number,
): SessionSplits {
  const out: SessionSplits = {};
  for (const [id, node] of Object.entries(def.nodes)) {
    if (!isSplitNode(node)) continue;
    const kept = Object.hasOwn(assigned, id) ? assigned[id] : undefined;
    out[id] = node.content.branches.some((branch) => branch.id === kept)
      ? (kept ?? "")
      : pickSplitBranch(node, roll());
  }
  return out;
}
