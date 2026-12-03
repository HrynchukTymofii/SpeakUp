import {
  blockScreenExits,
  blockScreenExitTaken,
  ELSE_EXIT,
  exitTaken,
  isBlockScreen,
  isLoader,
  isRouterNode,
  isRoutingOptions,
  isSplitNode,
  isUnionNode,
  matchesFunnelRule,
  nodeExits,
  routerExit,
  skippedExit,
  splitExit,
  UNION_EXIT,
  walkBlocks,
  type FunnelEdge,
  type FunnelLogicNodeDef,
  type FunnelSessionAnswers,
  type SessionSplits,
} from "@speakup/shared";
import {
  blockAppAnswers,
  pickBlockVariant,
  type BlockFunnelDefinition,
  type BlockFunnelNode,
} from "./graph";

/**
 * How a visitor moves through a block funnel: pure functions of the definition and the visitor's
 * state (no React, no storage), ported from apps/web/funnel/engine.ts for graphs that may hold
 * block screens. Unions, routers and splits are passed straight through, never shown; a screen
 * whose `showIf` doesn't hold is skipped through the exit a skipped screen takes.
 */

export interface WalkState {
  /** The visitor's answers, by question key. */
  answers: FunnelSessionAnswers;
  /** The screens the visitor went through, in order; the last one is where they are. */
  path: string[];
  /** The branch drawn for each split of the session (session.ts `drawSplits`). */
  splits: SessionSplits;
  /** The exit button pressed on a screen, by screen id (it leaves without the answer's exit). */
  pressed?: Record<string, string>;
}

/** A node visitors see: a template screen or a block screen. */
export type ScreenNode = Exclude<BlockFunnelNode, FunnelLogicNodeDef>;

const isLogicNode = (node: BlockFunnelNode): node is FunnelLogicNodeDef =>
  !isBlockScreen(node) && (isUnionNode(node) || isRouterNode(node) || isSplitNode(node));

/**
 * A screen the visitor reaches: its id, the edge followed into it (none for the start), and every
 * edge followed from where the walk began, through skipped screens and logic nodes, in order.
 */
export interface Arrival {
  id: string;
  node: ScreenNode;
  via: FunnelEdge | undefined;
  walked: FunnelEdge[];
}

const nodeOf = (def: BlockFunnelDefinition, id: string): BlockFunnelNode | undefined =>
  Object.hasOwn(def.nodes, id) ? def.nodes[id] : undefined;

/** A screen of `def`, undefined for an unknown id or a logic node. */
export function screenOf(def: BlockFunnelDefinition, id: string): ScreenNode | undefined {
  const node = nodeOf(def, id);
  return node && !isLogicNode(node) ? node : undefined;
}

/**
 * The exit a visitor leaves screen `node` through: the exit button they pressed, else the one
 * their answer picks, else "next". Undefined while the answer it needs is missing.
 */
export function exitOf(
  node: ScreenNode,
  answers: FunnelSessionAnswers,
  pressedExit?: string,
): string | undefined {
  if (isBlockScreen(node)) return blockScreenExitTaken(node.content, answers, pressedExit);
  // A system screen (the app draws the template) leaves through the exit it passes to `next`,
  // as its contract says; one the template doesn't have is ignored.
  if (pressedExit !== undefined && nodeExits(node).includes(pressedExit)) return pressedExit;
  return exitTaken(node, answers);
}

/** The exit a skipped screen (its `showIf` is false) is passed through, as `skippedExit`. */
function skipExit(node: ScreenNode): string | undefined {
  if (!isBlockScreen(node)) return skippedExit(node);
  let routesMulti = false;
  walkBlocks(node.content.blocks, (block) => {
    if (isRoutingOptions(block) && block.mode === "multi") routesMulti = true;
  });
  return routesMulti ? ELSE_EXIT : blockScreenExits(node.content)[0];
}

/**
 * A screen that moves on by itself and is never gone back to: a loader template, or a block
 * screen with a progress block that advances when done.
 */
export function isLoaderScreen(node: BlockFunnelNode): boolean {
  if (!isBlockScreen(node)) return isLoader(node);
  let advances = false;
  walkBlocks(node.content.blocks, (block) => {
    if (block.type === "progress" && block.advanceWhenDone) advances = true;
  });
  return advances;
}

function edgeOut(def: BlockFunnelDefinition, from: string, exit: string | undefined) {
  if (exit === undefined) return undefined;
  return def.edges.find((edge) => edge.from === from && edge.exit === exit);
}

/** The path once the visitor is on screen `id`: cut back to it, or extended by it. */
export function pathAt(path: readonly string[], id: string): string[] {
  const at = path.indexOf(id);
  return at === -1 ? [...path, id] : path.slice(0, at + 1);
}

/**
 * From node `id` (reached through `via`), the first screen that applies, passing through logic
 * nodes and skipped screens. Routers and `showIf` read the app's view of the answers on `path`
 * (every answer when it's empty). Undefined at the end of the funnel. Bounded by the node count,
 * so even a definition with a loop can't hang the page.
 */
function firstApplying(
  def: BlockFunnelDefinition,
  id: string | undefined,
  state: WalkState,
  path: readonly string[],
  via: FunnelEdge | undefined,
): Arrival | undefined {
  const app = blockAppAnswers(def, state.answers, path);
  const limit = Object.keys(def.nodes).length;
  let at = id;
  let edge = via;
  const walked = via ? [via] : [];
  const follow = (next: FunnelEdge | undefined) => {
    if (next) walked.push(next);
    return next?.to;
  };
  for (let hops = 0; at !== undefined && hops <= limit; hops++) {
    const node = nodeOf(def, at);
    if (!node) return undefined;
    if (!isBlockScreen(node) && isUnionNode(node)) {
      // The edge into the union stays the way the visitor came, so its variation shows only when
      // the union holds (pickBlockVariant), as in apps/web.
      at = follow(edgeOut(def, at, UNION_EXIT));
      continue;
    }
    if (!isBlockScreen(node) && (isRouterNode(node) || isSplitNode(node))) {
      // The wire out is the way the visitor came: it may point at a variation.
      const exit = isRouterNode(node) ? routerExit(node, app) : splitExit(node, at, state.splits);
      edge = edgeOut(def, at, exit);
      at = follow(edge);
      continue;
    }
    const screen = node as ScreenNode;
    if (!screen.showIf || matchesFunnelRule(screen.showIf, app)) {
      return { id: at, node: screen, via: edge, walked };
    }
    edge = edgeOut(def, at, skipExit(screen));
    at = follow(edge);
  }
  return undefined;
}

/** The first screen a visitor sees. */
export function startScreen(def: BlockFunnelDefinition, state: WalkState): Arrival | undefined {
  return firstApplying(def, def.start, state, [], undefined);
}

/**
 * Where the visitor goes after screen `id`, given their answers on their path up to it and the
 * exit button they pressed there (`state.pressed`). Undefined when the funnel ends there or the
 * answer that picks the exit is missing.
 */
export function nextScreen(
  def: BlockFunnelDefinition,
  id: string,
  state: WalkState,
): Arrival | undefined {
  const node = screenOf(def, id);
  if (!node) return undefined;
  const pressed = state.pressed && Object.hasOwn(state.pressed, id) ? state.pressed[id] : undefined;
  const edge = edgeOut(def, id, exitOf(node, state.answers, pressed));
  const path = state.path.length > 0 ? pathAt(state.path, id) : [];
  return firstApplying(def, edge?.to, state, path, edge);
}

/**
 * The edge the visitor reached the last screen on `path` through, worked out again from the
 * screen before it (the same answers pick the same exits). Undefined for the start, or when that
 * way no longer leads there.
 */
export function arrivedVia(
  def: BlockFunnelDefinition,
  state: WalkState,
  path: readonly string[] = state.path,
): FunnelEdge | undefined {
  const id = path.at(-1);
  if (id === undefined) return undefined;
  const before = path.slice(0, -1);
  const from = before.at(-1);
  const arrival =
    from === undefined
      ? startScreen(def, state)
      : nextScreen(def, from, { ...state, path: before });
  return arrival?.id === id ? arrival.via : undefined;
}

/**
 * The variation the last screen on `path` shows (pickBlockVariant: the wire the visitor came
 * through, else a union whose options they all picked, else a rule, else the default).
 * Undefined: its base content.
 */
export function shownVariant(
  def: BlockFunnelDefinition,
  state: WalkState,
  path: readonly string[] = state.path,
): string | undefined {
  const id = path.at(-1);
  if (id === undefined) return undefined;
  return pickBlockVariant(def, id, {
    arrivedVia: arrivedVia(def, state, path),
    answers: state.answers,
    path,
  })?.id;
}

/** Where Back goes from screen `id`: the screen before it on `path`, skipping loaders. */
export function previousScreen(
  def: BlockFunnelDefinition,
  path: readonly string[],
  id: string,
): string | undefined {
  const at = path.indexOf(id);
  for (let i = (at === -1 ? path.length : at) - 1; i >= 0; i--) {
    const prev = path[i];
    const node = prev === undefined ? undefined : screenOf(def, prev);
    if (prev !== undefined && node && !isLoaderScreen(node)) return prev;
  }
  return undefined;
}

/**
 * 0..1 for the progress bar: the screens on the path so far, against those plus the most that
 * can still come (the longest way from here to an end), so it never jumps back much when an
 * answer picks a shorter branch. Logic nodes never count, nor screens whose `showIf` doesn't hold
 * now, nor any `counts` refuses (say, the paywall). A screen that doesn't count shows 1.
 */
export function progressOf(
  def: BlockFunnelDefinition,
  path: readonly string[],
  currentId: string,
  state: WalkState,
  counts: (id: string, node: ScreenNode) => boolean = () => true,
): number {
  const app = blockAppAnswers(def, state.answers, path.length > 0 ? path : undefined);
  const counted = (id: string) => {
    const node = screenOf(def, id);
    return (
      node !== undefined &&
      counts(id, node) &&
      (!node.showIf || matchesFunnelRule(node.showIf, app))
    );
  };
  if (!counted(currentId)) return 1;

  const done = pathAt(path, currentId).filter(counted).length;
  const limit = Object.keys(def.nodes).length;
  const longest = new Map<string, number>();
  // A screen already on the way being followed counts as an end, so a loop is never gone round.
  const onWay = new Set<string>();
  const remainingFrom = (id: string, depth: number): number => {
    const known = longest.get(id);
    if (known !== undefined) return known;
    if (depth > limit) return 0;
    onWay.add(id);
    const after = def.edges
      .filter((edge) => edge.from === id)
      .map((edge) =>
        onWay.has(edge.to) ? 0 : (counted(edge.to) ? 1 : 0) + remainingFrom(edge.to, depth + 1),
      );
    onWay.delete(id);
    const most = Math.max(0, ...after);
    longest.set(id, most);
    return most;
  };
  return done / (done + remainingFrom(currentId, 0));
}

/** Where a screen sits in the funnel's chapters (the screens' `section`), for the header's rail. */
export interface Chapter {
  /** The chapter's name (the screen's `section`). */
  label: string;
  /** Its place among the funnel's chapters, from 0, in the order the graph reaches them. */
  index: number;
  count: number;
  /** 0..1 through the chapter: 0 on its first screen, 1 on its last (the longest way on). */
  fill: number;
}

/** The funnel's chapters in the order a walk from the start reaches them (breadth first). */
function chapters(def: BlockFunnelDefinition): string[] {
  const order: string[] = [];
  const seen = new Set<string>([def.start]);
  const queue = [def.start];
  for (let id = queue.shift(); id !== undefined; id = queue.shift()) {
    const section = screenOf(def, id)?.section;
    if (section && !order.includes(section)) order.push(section);
    for (const edge of def.edges) {
      if (edge.from === id && !seen.has(edge.to)) {
        seen.add(edge.to);
        queue.push(edge.to);
      }
    }
  }
  return order;
}

/**
 * The chapter screen `currentId` is in, or undefined outside every chapter (a screen with no
 * `section`). How far into it follows `progressOf`, counting only the chapter's screens.
 */
export function chapterOf(
  def: BlockFunnelDefinition,
  path: readonly string[],
  currentId: string,
  state: WalkState,
): Chapter | undefined {
  const label = screenOf(def, currentId)?.section;
  if (!label) return undefined;
  const all = chapters(def);
  const inChapter = (_: string, node: ScreenNode) => node.section === label;
  const share = progressOf(def, path, currentId, state, inChapter);
  const done = pathAt(path, currentId).filter((id) => screenOf(def, id)?.section === label).length;
  const total = share > 0 ? Math.round(done / share) : done;
  return {
    label,
    index: Math.max(0, all.indexOf(label)),
    count: Math.max(1, all.length),
    fill: total > 1 ? Math.min(1, (done - 1) / (total - 1)) : 0,
  };
}
