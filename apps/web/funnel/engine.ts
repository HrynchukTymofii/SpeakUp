import {
  NEXT_EXIT,
  nodeExits,
  toAppAnswers,
  type FunnelRule,
  type FunnelSessionAnswers,
} from "@speakup/shared";
import { PROGRESS_STEP_TYPES } from "./config";
import type { FunnelContext, FunnelGraph, FunnelNode } from "./types";

/**
 * Pure navigation rules for the funnel (no React, no storage) — unit-tested in funnel.test.ts.
 * The funnel is a graph (definition v2): the next screen is the edge out of the exit the visitor
 * took, and the visitor's `path` (the screens they went through, in order) is what Back and the
 * deep-link guard work from.
 */

export interface EngineState {
  /** The visitor's answers, by question key. */
  answers: FunnelSessionAnswers;
  topIssues: string[];
  completed: string[];
  attemptId: string | null;
  claimed: boolean;
  /** Node ids the visitor went through, in order; the last one is where they are. */
  path: string[];
}

/** One node of the graph, with its id; undefined for an unknown id. */
export function nodeOf(graph: FunnelGraph, id: string): FunnelNode | undefined {
  const node = Object.hasOwn(graph.nodes, id) ? graph.nodes[id] : undefined;
  return node && { ...node, id };
}

/** What steps read: the app's view of the answers (for copy and rules) and the raw answers. */
export function contextOf(
  graph: FunnelGraph,
  state: Pick<EngineState, "answers" | "topIssues">,
): FunnelContext {
  return {
    answers: toAppAnswers(graph, state.answers),
    questionAnswers: state.answers,
    topIssues: state.topIssues,
  };
}

/**
 * Evaluates a declarative `showIf` rule (FunnelRuleSchema) against the app's view of the answers.
 * No rule → the node applies. An unanswered field equals nothing, so `notEquals` on it is true
 * and `in` false.
 */
export function matchesRule(rule: FunnelRule | undefined, ctx: FunnelContext): boolean {
  if (!rule) return true;
  if ("all" in rule) return rule.all.every((r) => matchesRule(r, ctx));
  if ("any" in rule) return rule.any.some((r) => matchesRule(r, ctx));
  if ("not" in rule) return !matchesRule(rule.not, ctx);

  const value = ctx.answers[rule.answer];
  switch (rule.op) {
    case "equals":
      return value === rule.value;
    case "notEquals":
      return value !== rule.value;
    case "in":
      return rule.values.some((v) => v === value);
    case "includes":
      return Array.isArray(value) && (value as readonly string[]).includes(rule.value);
    case "answered":
      return isAnswered(value);
    case "notAnswered":
      return !isAnswered(value);
  }
}

/** An emptied multi-choice list counts as unanswered, like `isStepDone` does. */
function isAnswered(value: unknown): boolean {
  return Array.isArray(value) ? value.length > 0 : value !== undefined;
}

/** Whether a node's requirement is met, so the visitor may move past it. */
export function isStepDone(step: FunnelNode, state: EngineState): boolean {
  switch (step.type) {
    case "single_choice":
    case "slider":
      return state.answers[step.question.key] !== undefined;
    case "multi_choice":
      return isAnswered(state.answers[step.question.key]);
    case "recording":
      return state.attemptId !== null && state.completed.includes(step.id);
    case "auth_gate":
      return state.claimed;
    case "paywall":
      return false; // the end
    default:
      return state.completed.includes(step.id);
  }
}

/** The exit the visitor took out of a node: their answer on a routing choice, else "next". */
function exitTaken(node: FunnelNode, answers: FunnelSessionAnswers): string | undefined {
  const exits = nodeExits(node);
  if (node.type === "single_choice" && node.routeByAnswer) {
    const answer = answers[node.question.key];
    return typeof answer === "string" && exits.includes(answer) ? answer : undefined;
  }
  return exits.includes(NEXT_EXIT) ? NEXT_EXIT : undefined;
}

function edgeTarget(graph: FunnelGraph, from: string, exit: string | undefined) {
  if (exit === undefined) return undefined;
  return graph.edges.find((edge) => edge.from === from && edge.exit === exit)?.to;
}

/**
 * From node `id`, the first node that applies: `id` itself if its `showIf` holds, else whatever
 * its "next" (or first) exit leads to, and so on. Undefined at the end of the funnel. Bounded by
 * the node count, so even an unvalidated definition with a loop can't hang the page.
 */
function firstApplying(graph: FunnelGraph, id: string | undefined, ctx: FunnelContext) {
  const limit = Object.keys(graph.nodes).length;
  let at = id;
  for (let hops = 0; at !== undefined && hops <= limit; hops++) {
    const node = nodeOf(graph, at);
    if (!node) return undefined;
    if (matchesRule(node.showIf, ctx)) return node;
    at = edgeTarget(graph, at, nodeExits(node)[0]);
  }
  return undefined;
}

/** The first node a visitor sees. */
export function startNode(graph: FunnelGraph, state: EngineState): FunnelNode | undefined {
  return firstApplying(graph, graph.start, contextOf(graph, state));
}

/** Where the visitor goes after `id`, given their answers; undefined when the funnel ends there. */
export function nextNode(
  graph: FunnelGraph,
  id: string,
  state: EngineState,
): FunnelNode | undefined {
  const node = nodeOf(graph, id);
  if (!node) return undefined;
  const to = edgeTarget(graph, id, exitTaken(node, state.answers));
  return firstApplying(graph, to, contextOf(graph, state));
}

/**
 * The visitor's path, checked against this graph. A stored path that's empty or names a node the
 * graph doesn't have (another version, a store from before paths) is rebuilt: from the start,
 * through every node already done, up to the first one that isn't. So a visitor from before
 * paths existed resumes exactly where the old list engine would have put them.
 */
export function resolvePath(graph: FunnelGraph, state: EngineState): string[] {
  if (state.path.length > 0 && state.path.every((id) => nodeOf(graph, id))) return state.path;
  const path: string[] = [];
  for (let node = startNode(graph, state); node && !path.includes(node.id);) {
    path.push(node.id);
    if (!isStepDone(node, state)) break;
    node = nextNode(graph, node.id, state);
  }
  return path;
}

/**
 * Guard (SPEC §15.3): the furthest node the visitor may open. That's the last one on their path,
 * or the one after it once it's done. Undefined only for a funnel with no screens.
 */
export function furthestAllowed(
  graph: FunnelGraph,
  state: EngineState,
  path: string[],
): FunnelNode | undefined {
  const lastId = path.at(-1);
  const last = lastId === undefined ? startNode(graph, state) : nodeOf(graph, lastId);
  if (!last || !isStepDone(last, state)) return last;
  return nextNode(graph, last.id, state) ?? last;
}

/**
 * May the visitor open node `id`? Only a node already on their path (going back to it) or the
 * furthest allowed one. Opening any other URL directly (e.g. /results without a claimed attempt)
 * redirects to the furthest allowed node.
 */
export function canOpen(graph: FunnelGraph, state: EngineState, path: string[], id: string) {
  return path.includes(id) || furthestAllowed(graph, state, path)?.id === id;
}

/** The path once the visitor is on node `id`: cut back to it, or extended by it. */
export function pathAt(path: string[], id: string): string[] {
  const at = path.indexOf(id);
  return at === -1 ? [...path, id] : path.slice(0, at + 1);
}

/** Where Back goes from `id`: the previous node on the path, skipping loaders (never re-entered). */
export function previousNode(graph: FunnelGraph, path: string[], id: string) {
  const at = path.indexOf(id);
  for (let i = (at === -1 ? path.length : at) - 1; i >= 0; i--) {
    const node = nodeOf(graph, path[i] ?? "");
    if (node && node.type !== "loader_with_questions") return node;
  }
  return undefined;
}

/**
 * 0..1 for the progress bar: the progress screens on the path so far, against those plus the most
 * that can still come (the longest remaining path to an end), so it never jumps back much when an
 * answer picks a shorter branch. Screens whose `showIf` doesn't hold now aren't counted.
 */
export function progressOf(
  graph: FunnelGraph,
  path: string[],
  current: FunnelNode,
  ctx: FunnelContext,
): number {
  const counts = (node: FunnelNode | undefined) =>
    node !== undefined && PROGRESS_STEP_TYPES.has(node.type) && matchesRule(node.showIf, ctx);
  if (!counts(current)) return 1;

  const done = pathAt(path, current.id).filter((id) => counts(nodeOf(graph, id))).length;
  const limit = Object.keys(graph.nodes).length;
  const longest = new Map<string, number>();
  const remainingFrom = (id: string, depth: number): number => {
    const known = longest.get(id);
    if (known !== undefined) return known;
    if (depth > limit) return 0; // a loop in an unvalidated graph
    const after = graph.edges
      .filter((edge) => edge.from === id)
      .map((edge) => (counts(nodeOf(graph, edge.to)) ? 1 : 0) + remainingFrom(edge.to, depth + 1));
    const most = Math.max(0, ...after);
    longest.set(id, most);
    return most;
  };
  return done / (done + remainingFrom(current.id, 0));
}
