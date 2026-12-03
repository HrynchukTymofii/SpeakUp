import {
  exitTaken,
  isBlockScreen,
  isRouterNode,
  isScreenNode,
  isSplitNode,
  isUnionNode,
  matchesFunnelRule,
  pickVariant,
  routerExit,
  skippedExit,
  splitExit,
  toAppAnswers,
  UNION_EXIT,
  type FunnelEdge,
  type FunnelHop,
  type FunnelRule,
  type FunnelSessionAnswers,
  type SessionSplits,
  isLoader,
} from "@speakup/shared";
import { PROGRESS_STEP_TYPES } from "./config";
import type { FunnelContext, FunnelGraph, FunnelNode } from "./types";

/**
 * Pure navigation rules for the funnel (no React, no storage) — unit-tested in funnel.test.ts.
 * The funnel is a graph (definition v2): the next screen is the edge out of the exit the visitor
 * took, and the visitor's `path` (the screens they went through, in order) is what Back and the
 * deep-link guard work from. Nodes without UI (unions, routers, splits) are passed straight
 * through, never shown.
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
  /**
   * The branch the API drew for each split (`FunnelSession.splits`). Null: not known yet, so a walk
   * that meets a split waits (`awaitsDraws`). Left out: none, every split takes its first branch.
   */
  splits?: SessionSplits | null;
}

/** One screen of the graph, with its id; undefined for an unknown id or a node without UI. */
export function nodeOf(graph: FunnelGraph, id: string): FunnelNode | undefined {
  const node = Object.hasOwn(graph.nodes, id) ? graph.nodes[id] : undefined;
  return node && isScreenNode(node) && !isBlockScreen(node) ? { ...node, id } : undefined;
}

/**
 * What steps read: the app's view of the answers (for copy and rules) and the raw answers. App
 * fields come only from screens on the visitor's `path`: two branches may save the same field,
 * and an answer left on a branch the visitor went back from must not count. Without a path (none
 * yet, or a store from before paths) every answer counts.
 */
export function contextOf(
  graph: FunnelGraph,
  state: Pick<EngineState, "answers" | "topIssues"> & { path?: readonly string[] },
): FunnelContext {
  const path = state.path && state.path.length > 0 ? state.path : undefined;
  return {
    answers: toAppAnswers(graph, state.answers, path),
    questionAnswers: state.answers,
    topIssues: state.topIssues,
    labels: optionLabels(graph),
  };
}

/** Every choice's option labels, by question key then value (for `{{q:<key>}}`). */
function optionLabels(graph: FunnelGraph): Record<string, Record<string, string>> {
  const labels: Record<string, Record<string, string>> = {};
  for (const node of Object.values(graph.nodes)) {
    const content = node.content as {
      question?: { key: string };
      options?: unknown;
      archetypes?: unknown;
    };
    if (!content.question) continue;
    // A choice's options, or a profile's archetypes (id → name).
    const named = Array.isArray(content.options)
      ? (content.options as { value: string; label: string }[])
      : Array.isArray(content.archetypes)
        ? (content.archetypes as { id: string; name: string }[]).map((a) => ({
            value: a.id,
            label: a.name,
          }))
        : [];
    const byValue = (labels[content.question.key] ??= {});
    for (const option of named) byValue[option.value] ??= option.label;
  }
  return labels;
}

/**
 * Evaluates a declarative `showIf` rule (FunnelRuleSchema) against the app's view of the answers.
 * No rule → the node applies. An unanswered field equals nothing, so `notEquals` on it is true
 * and `in` false.
 */
export function matchesRule(rule: FunnelRule | undefined, ctx: FunnelContext): boolean {
  return !rule || matchesFunnelRule(rule, ctx.answers);
}

/** An emptied multi-choice list counts as unanswered, like `isStepDone` does. */
function isAnswered(value: unknown): boolean {
  return Array.isArray(value) ? value.length > 0 : value !== undefined;
}

/**
 * Whether a node's requirement is met, so the visitor may move past it. A choice counts as
 * answered only if its answer picks an exit: on a screen that routes by answer, a stored answer
 * that isn't one of its options (kept from another version, say) leads nowhere, so the visitor
 * answers again instead of being sent past the end of the funnel.
 */
export function isStepDone(step: FunnelNode, state: EngineState): boolean {
  switch (step.template) {
    case "single_choice":
    case "single_choice_bottom":
      return (
        state.answers[step.content.question.key] !== undefined &&
        exitTaken(step, state.answers) !== undefined
      );
    case "slider":
      return state.answers[step.content.question.key] !== undefined;
    case "multi_choice":
    case "multi_choice_bottom":
      return (
        isAnswered(state.answers[step.content.question.key]) &&
        exitTaken(step, state.answers) !== undefined
      );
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

function edgeOut(graph: FunnelGraph, from: string, exit: string | undefined) {
  if (exit === undefined) return undefined;
  return graph.edges.find((edge) => edge.from === from && edge.exit === exit);
}

/**
 * A screen the visitor reaches, the last edge followed to it (none for the start), and every edge
 * followed from where the walk began (through skipped screens and nodes without UI), in order.
 */
type Arrival = { node: FunnelNode; via: FunnelEdge | undefined; walked: FunnelEdge[] };

/** A walk that met a split before the session's draws were known: it can't go on yet. */
const AWAITING = "awaiting-draws";
type Walk = Arrival | typeof AWAITING | undefined;
const arrived = (walk: Walk): Arrival | undefined => (walk === AWAITING ? undefined : walk);

/**
 * From node `id` (reached through `via`), the first screen that applies: `id` itself if its
 * `showIf` holds, else whatever the exit a skipped screen is passed through (`skippedExit`) leads
 * to, and so on; a union is passed straight through its one exit, a router through the exit its
 * rules pick from the answers on the path so far (`ctx`), a split through the branch the session
 * drew (`splits`; AWAITING when they aren't known yet). Undefined at the end of the funnel.
 * Bounded by the node count, so even an unvalidated definition with a loop can't hang the page.
 */
function firstApplying(
  graph: FunnelGraph,
  id: string | undefined,
  ctx: FunnelContext,
  via: FunnelEdge | undefined,
  splits: SessionSplits | null = {},
): Walk {
  const limit = Object.keys(graph.nodes).length;
  let at = id;
  let edge = via;
  const walked = via ? [via] : [];
  const follow = (next: FunnelEdge | undefined) => {
    if (next) walked.push(next);
    return next?.to;
  };
  for (let hops = 0; at !== undefined && hops <= limit; hops++) {
    const node = Object.hasOwn(graph.nodes, at) ? graph.nodes[at] : undefined;
    // This app can't draw a block screen (loadFunnel refuses such funnels): the walk ends there.
    if (!node || isBlockScreen(node)) return undefined;
    if (isUnionNode(node)) {
      // Not a screen: on through its exit. The edge in still counts as the way the visitor came,
      // so the union's variation shows only when the union holds (pickVariant), like any union.
      at = follow(edgeOut(graph, at, UNION_EXIT));
      continue;
    }
    if (isSplitNode(node) && splits === null) return AWAITING;
    if (isRouterNode(node) || isSplitNode(node)) {
      // The wire out is the way the visitor came: it may point at a variation (an A/B test of copy).
      const exit = isRouterNode(node)
        ? routerExit(node, ctx.answers)
        : splitExit(node, at, splits ?? {});
      edge = edgeOut(graph, at, exit);
      at = follow(edge);
      continue;
    }
    if (matchesRule(node.showIf, ctx)) return { node: { ...node, id: at }, via: edge, walked };
    edge = edgeOut(graph, at, skippedExit(node));
    at = follow(edge);
  }
  return undefined;
}

function startArrival(graph: FunnelGraph, state: EngineState): Walk {
  const ctx = contextOf(graph, { ...state, path: [] });
  return firstApplying(graph, graph.start, ctx, undefined, state.splits);
}

function nextArrival(graph: FunnelGraph, id: string, state: EngineState): Walk {
  const node = nodeOf(graph, id);
  if (!node) return undefined;
  const edge = edgeOut(graph, id, exitTaken(node, state.answers));
  const path = state.path.length > 0 ? pathAt(state.path, id) : [];
  return firstApplying(graph, edge?.to, contextOf(graph, { ...state, path }), edge, state.splits);
}

/**
 * The wires walked to the next screen shown (FunnelHop, for the funnel insights): from screen
 * `from` given the visitor's answers, or from the start (`from` undefined; its first hop has no
 * `from`), through any skipped screens, unions, routers and splits on the way. Empty when the
 * funnel ends there.
 */
export function walkFrom(
  graph: FunnelGraph,
  from: string | undefined,
  state: EngineState,
): FunnelHop[] {
  const arrival = arrived(
    from === undefined ? startArrival(graph, state) : nextArrival(graph, from, state),
  );
  if (!arrival) return [];
  const wires = arrival.walked.map(({ from: f, exit, to }) => ({ from: f, exit, to }));
  return from === undefined ? [{ from: null, exit: null, to: graph.start }, ...wires] : wires;
}

/**
 * Whether the walk to the next screen (from screen `from`, or from the start) meets a split before
 * the session's draws are known (`splits` null): the visitor waits there instead of being shown a
 * branch the server may not have drawn.
 */
export function awaitsDraws(
  graph: FunnelGraph,
  from: string | undefined,
  state: EngineState,
): boolean {
  const walk = from === undefined ? startArrival(graph, state) : nextArrival(graph, from, state);
  return walk === AWAITING;
}

/** The first node a visitor sees (nothing is on their path before it). */
export function startNode(graph: FunnelGraph, state: EngineState): FunnelNode | undefined {
  return arrived(startArrival(graph, state))?.node;
}

/**
 * Where the visitor goes after `id`, given their answers on their path up to `id`; undefined
 * when the funnel ends there.
 */
export function nextNode(
  graph: FunnelGraph,
  id: string,
  state: EngineState,
): FunnelNode | undefined {
  return arrived(nextArrival(graph, id, state))?.node;
}

/**
 * The edge the visitor reached the last screen on `path` through: the edge out of the exit they
 * took on the screen before it (or, past skipped screens, the last edge followed; a union passed
 * through doesn't count, so the edge into it does).
 * Undefined for the start, or when that way no longer leads there. The path holds screens only;
 * each edge is worked out again from it, as the answers given on the way pick the same exits.
 */
export function arrivedVia(
  graph: FunnelGraph,
  state: EngineState,
  path: readonly string[],
): FunnelEdge | undefined {
  const id = path.at(-1);
  if (id === undefined) return undefined;
  const before = path.slice(0, -1);
  const from = before.at(-1);
  const arrival = arrived(
    from === undefined
      ? startArrival(graph, state)
      : nextArrival(graph, from, { ...state, path: before }),
  );
  return arrival?.node.id === id ? arrival.via : undefined;
}

/**
 * The variation the last screen on `path` shows this visitor (`pickVariant`: the wire they came
 * through, else a union whose options they all picked, else a rule, else the default), for the
 * screen and its view event. Undefined: its base content.
 */
export function shownVariant(
  graph: FunnelGraph,
  state: EngineState,
  path: readonly string[],
): string | undefined {
  const id = path.at(-1);
  if (id === undefined) return undefined;
  return pickVariant(graph, id, {
    arrivedVia: arrivedVia(graph, state, path),
    answers: state.answers,
    path,
  })?.id;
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
    node = nextNode(graph, node.id, { ...state, path });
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
  return nextNode(graph, last.id, { ...state, path }) ?? last;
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
    if (node && !isLoader(node)) return node;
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
  return progressAmong(graph, path, current, ctx, () => true);
}

/** progressOf, counting only the screens `among` accepts. */
function progressAmong(
  graph: FunnelGraph,
  path: string[],
  current: FunnelNode,
  ctx: FunnelContext,
  among: (node: FunnelNode) => boolean,
): number {
  const counts = (node: FunnelNode | undefined) =>
    node !== undefined &&
    PROGRESS_STEP_TYPES.has(node.template) &&
    among(node) &&
    matchesRule(node.showIf, ctx);
  if (!counts(current)) return 1;

  const done = pathAt(path, current.id).filter((id) => counts(nodeOf(graph, id))).length;
  const limit = Object.keys(graph.nodes).length;
  const longest = new Map<string, number>();
  // A draft may hold a loop (only published graphs are checked for them): a screen already on
  // the way being followed counts as an end, so the search never goes round it.
  const onWay = new Set<string>();
  const remainingFrom = (id: string, depth: number): number => {
    const known = longest.get(id);
    if (known !== undefined) return known;
    if (depth > limit) return 0;
    onWay.add(id);
    const after = graph.edges
      .filter((edge) => edge.from === id)
      .map((edge) =>
        onWay.has(edge.to)
          ? 0
          : (counts(nodeOf(graph, edge.to)) ? 1 : 0) + remainingFrom(edge.to, depth + 1),
      );
    onWay.delete(id);
    const most = Math.max(0, ...after);
    longest.set(id, most);
    return most;
  };
  return done / (done + remainingFrom(current.id, 0));
}

/** A screen's progress-bar section, if it has one (routers, unions and splits have none). */
const sectionOf = (node: FunnelNode | undefined): string | undefined =>
  node && "section" in node ? node.section : undefined;

/**
 * The sectioned progress bar: the funnel's sections in the order a walk from the start first
 * reaches them, the current one's index, and how full it is (progressOf, counting only its own
 * screens). Null on a screen without a section: the plain bar is drawn instead.
 */
export function sectionProgressOf(
  graph: FunnelGraph,
  path: string[],
  current: FunnelNode,
  ctx: FunnelContext,
): { sections: string[]; index: number; value: number } | null {
  const section = sectionOf(current);
  if (section === undefined) return null;
  const sections: string[] = [];
  const seen = new Set<string>([graph.start]);
  const queue = [graph.start];
  for (let id = queue.shift(); id !== undefined; id = queue.shift()) {
    const label = sectionOf(nodeOf(graph, id));
    if (label !== undefined && !sections.includes(label)) sections.push(label);
    for (const edge of graph.edges) {
      if (edge.from !== id || seen.has(edge.to)) continue;
      seen.add(edge.to);
      queue.push(edge.to);
    }
  }
  return {
    sections,
    index: sections.indexOf(section),
    value: progressAmong(graph, path, current, ctx, (node) => sectionOf(node) === section),
  };
}
