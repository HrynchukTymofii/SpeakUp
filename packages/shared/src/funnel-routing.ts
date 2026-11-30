import type { FunnelAnswers } from "./funnel.js";
import { matchesFunnelRule } from "./funnel-graph.js";
import { ELSE_EXIT, type FunnelRouterNodeDef } from "./funnel-templates.js";

/**
 * Nodes without UI that pick where a visitor goes next (funnel builder phase 7, brief §3.1):
 * a router checks earlier answers. The engine (apps/web/funnel/engine.ts) passes straight through
 * them, like a union, and reports each wire walked (FunnelHop).
 */

/**
 * The exit a visitor leaves a router through: the first rule that holds for the app's view of
 * their answers (`toAppAnswers`, from the screens on their path), else "else".
 */
export function routerExit(node: FunnelRouterNodeDef, answers: FunnelAnswers): string {
  return node.content.rules.find((rule) => matchesFunnelRule(rule.when, answers))?.id ?? ELSE_EXIT;
}
