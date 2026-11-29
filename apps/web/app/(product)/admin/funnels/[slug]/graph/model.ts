import {
  ELSE_EXIT,
  funnelQuestions,
  NEXT_EXIT,
  nodeExits,
  type FunnelDefinitionV2,
  type FunnelEdge,
  type FunnelNodeDef,
} from "@speakup/shared";
import type { Edge, Node, XYPosition } from "@xyflow/react";

/**
 * The graph editor's model (funnel builder phase 4): pure functions over a v2 definition, so the
 * canvas never holds a second copy of the funnel. The definition is the editor's state; React Flow
 * gets nodes and edges derived from it (`toFlow`), and every edit (add, remove, connect, drag…)
 * returns a new definition. Nothing here checks the graph rules: the shared schema does, on the
 * same definition the API will see. `canConnect` only refuses connections that could never be
 * valid, so the canvas doesn't offer them.
 */

// ---------- Ids ----------

const ID_MAX = 64;

/**
 * A URL-safe id (`FunnelStepIdSchema`: lowercase letters, digits, hyphens) made from `base`, not in
 * `taken`: `base`, else `base-2`, `base-3`… Node ids are also URL segments, so they stay readable.
 */
export function uniqueId(taken: ReadonlySet<string>, base: string): string {
  const slug =
    base
      .toLowerCase()
      .replace(/[^a-z0-9-]+/g, "-")
      .replace(/-+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, ID_MAX - 4)
      .replace(/-$/, "") || "screen";
  if (!taken.has(slug)) return slug;
  for (let n = 2; ; n++) {
    const id = `${slug}-${n}`;
    if (!taken.has(id)) return id;
  }
}

/** An id for a new screen of `template` that no screen of this funnel has. */
export function newNodeId(def: FunnelDefinitionV2, template: string): string {
  return uniqueId(new Set(Object.keys(def.nodes)), template);
}

// ---------- Exits ----------

/** One exit of a screen: its id (the edge's `exit`, the handle's id) and what the canvas shows. */
export type ExitInfo = { id: string; label: string };

/**
 * A screen's exits with labels: the option's text on a choice that routes by answer, the picked
 * options of each rule ("Calls or Talks") and "Else" on a multiple choice that routes, otherwise
 * "Continue". The paywall has none.
 */
export function exitsOf(node: FunnelNodeDef): ExitInfo[] {
  const optionLabels = new Map<string, string>();
  if (
    (node.template === "single_choice" || node.template === "multi_choice") &&
    Array.isArray(node.content.options)
  ) {
    for (const option of node.content.options) optionLabels.set(option.id, option.label);
  }
  const rules = node.template === "multi_choice" ? (node.content.route?.rules ?? []) : [];
  return nodeExits(node).map((id) => {
    if (id === NEXT_EXIT) return { id, label: "Continue" };
    if (id === ELSE_EXIT) return { id, label: "Else" };
    const rule = rules.find((r) => r.exit === id);
    const label = rule
      ? rule.when.map((option) => optionLabels.get(option) ?? option).join(" or ")
      : (optionLabels.get(id) ?? id);
    return { id, label };
  });
}

const hasNode = (def: FunnelDefinitionV2, id: string) => Object.hasOwn(def.nodes, id);
const nodeAt = (def: FunnelDefinitionV2, id: string) =>
  hasNode(def, id) ? def.nodes[id] : undefined;

/** Edges between screens that exist, from exits that exist (a draft may hold stale ones). */
function liveEdges(def: FunnelDefinitionV2): FunnelEdge[] {
  return def.edges.filter((edge) => {
    const from = nodeAt(def, edge.from);
    return from !== undefined && hasNode(def, edge.to) && nodeExits(from).includes(edge.exit);
  });
}

// ---------- Groups ----------

/*
 * A collapsible group is the screens whose `group` (in the definition, layout only) has the same
 * id. A screen is in one group at most. Whether a group is drawn collapsed is the canvas's view,
 * not the funnel's.
 */

/** The canvas node that stands for a collapsed group. `:` can't appear in a screen id. */
export const groupNodeId = (groupId: string) => `group:${groupId}`;

/** The screen without a group. */
function withoutGroup(node: FunnelNodeDef): FunnelNodeDef {
  const { group: _group, ...rest } = node;
  void _group;
  return rest as FunnelNodeDef;
}

/** The ids of the groups this funnel has. */
export function groupIds(def: FunnelDefinitionV2): string[] {
  return [...new Set(Object.values(def.nodes).flatMap((node) => (node.group ? [node.group] : [])))];
}

/**
 * Puts the known screens among `ids` into a new group (moving any that were in another one).
 * Null when none of them is a screen of this funnel.
 */
export function groupNodes(
  def: FunnelDefinitionV2,
  ids: readonly string[],
): { def: FunnelDefinitionV2; groupId: string } | null {
  const members = [...new Set(ids)].filter((id) => hasNode(def, id));
  if (members.length === 0) return null;
  const groupId = uniqueId(new Set(groupIds(def)), "group");
  const nodes = { ...def.nodes };
  for (const id of members) {
    const node = nodes[id];
    if (node) nodes[id] = { ...node, group: groupId };
  }
  return { def: { ...def, nodes }, groupId };
}

/** The definition without `groupId`: its screens are on the canvas on their own again. */
export function ungroup(def: FunnelDefinitionV2, groupId: string): FunnelDefinitionV2 {
  const nodes = Object.fromEntries(
    Object.entries(def.nodes).map(([id, node]) => [
      id,
      node.group === groupId ? withoutGroup(node) : node,
    ]),
  );
  return { ...def, nodes };
}

const membersOf = (def: FunnelDefinitionV2, groupId: string) =>
  Object.keys(def.nodes).filter((id) => def.nodes[id]?.group === groupId);

/** Counting stops here: a collapsed group only needs to say "many". */
const PATHS_MAX = 999;

/**
 * What a collapsed group says about itself: its screens (in definition order) and how many paths
 * run through it, from where visitors enter it (the start, or an edge from outside) to where they
 * leave it (an edge out, an exit not connected yet, or a screen with no exits).
 */
export function groupSummary(
  def: FunnelDefinitionV2,
  groupId: string,
): { members: string[]; paths: number } {
  const members = membersOf(def, groupId);
  const inside = new Set(members);
  const edges = liveEdges(def);
  const target = (from: string, exit: string) =>
    edges.find((edge) => edge.from === from && edge.exit === exit)?.to;

  const memo = new Map<string, number>();
  const onStack = new Set<string>();
  const pathsFrom = (id: string): number => {
    const known = memo.get(id);
    if (known !== undefined) return known;
    const node = nodeAt(def, id);
    if (!node || onStack.has(id)) return 0; // a loop in an invalid draft
    onStack.add(id);
    const exits = nodeExits(node);
    let count = exits.length === 0 ? 1 : 0;
    for (const exit of exits) {
      const to = target(id, exit);
      count += to !== undefined && inside.has(to) ? pathsFrom(to) : 1;
    }
    onStack.delete(id);
    const capped = Math.min(count, PATHS_MAX);
    memo.set(id, capped);
    return capped;
  };

  const entries = members.filter(
    (id) => id === def.start || edges.some((edge) => edge.to === id && !inside.has(edge.from)),
  );
  const paths = entries.reduce((sum, id) => sum + pathsFrom(id), 0);
  return { members, paths: Math.min(paths, PATHS_MAX) };
}

/** A collapsed group's handle names the member exit it stands for: `<screen id>:<exit>`. */
export function splitGroupHandle(handle: string): { from: string; exit: string } | null {
  const at = handle.indexOf(":");
  if (at <= 0 || at === handle.length - 1) return null;
  return { from: handle.slice(0, at), exit: handle.slice(at + 1) };
}

// ---------- Definition → React Flow ----------

/** A problem on a node or an edge (the canvas fills these in from validation.ts). */
export type FlowProblem = { blocks: "save" | "publish" | null; message: string };

export type ScreenNodeData = {
  node: FunnelNodeDef;
  exits: ExitInfo[];
  isStart: boolean;
  /** The group the screen is in, when it's in one (drawn expanded). */
  groupId: string | undefined;
  problems?: readonly FlowProblem[];
};
export type GroupNodeData = {
  groupId: string;
  members: string[];
  /** "Conditional: N paths". */
  paths: number;
  isStart: boolean;
  /** One per member exit that leaves the group; ids are `<screen id>:<exit>` (splitGroupHandle). */
  exits: ExitInfo[];
  /** The members' titles, in the same order (the canvas fills these in). */
  titles?: string[];
  /** The members' problems, each naming its screen (the canvas fills these in). */
  problems?: readonly FlowProblem[];
};
export type ScreenFlowNode = Node<ScreenNodeData, "screen">;
export type GroupFlowNode = Node<GroupNodeData, "branchGroup">;
export type FunnelFlowNode = ScreenFlowNode | GroupFlowNode;
/** `data` names the definition's edge, whatever the edge is drawn between. */
export type FunnelFlowEdge = Edge<{
  from: string;
  exit: string;
  problems?: readonly FlowProblem[];
}>;

const ORIGIN: XYPosition = { x: 0, y: 0 };

/** The top-left corner of a group's screens: where its collapsed node is drawn. */
function groupPosition(def: FunnelDefinitionV2, members: readonly string[]): XYPosition {
  const spots = members.map((id) => nodeAt(def, id)?.position ?? ORIGIN);
  if (spots.length === 0) return ORIGIN;
  return { x: Math.min(...spots.map((p) => p.x)), y: Math.min(...spots.map((p) => p.y)) };
}

/**
 * The canvas for a definition: one node per screen (at its `position`; lay the definition out
 * first with `withLayout`) and one edge per connected exit, its handle the exit's id. A group in
 * `collapsed` is drawn as one node instead of its screens: edges inside it are hidden, edges into
 * it end at it, and edges out of it start at it, from a handle per member exit.
 */
export function toFlow(
  def: FunnelDefinitionV2,
  view: { collapsed?: ReadonlySet<string> } = {},
): { nodes: FunnelFlowNode[]; edges: FunnelFlowEdge[] } {
  const collapsed = view.collapsed ?? new Set<string>();
  const hiddenIn = (id: string) => {
    const group = nodeAt(def, id)?.group;
    return group !== undefined && collapsed.has(group) ? group : undefined;
  };
  const edges = liveEdges(def);

  const nodes: FunnelFlowNode[] = [];
  const drawnGroups = new Set<string>();
  for (const [id, node] of Object.entries(def.nodes)) {
    const group = hiddenIn(id);
    if (group === undefined) {
      nodes.push({
        id,
        type: "screen",
        position: node.position ?? ORIGIN,
        data: { node, exits: exitsOf(node), isStart: id === def.start, groupId: node.group },
      });
      continue;
    }
    if (drawnGroups.has(group)) continue;
    drawnGroups.add(group);
    const { members, paths } = groupSummary(def, group);
    const inside = new Set(members);
    const exits = members.flatMap((member) => {
      const memberNode = nodeAt(def, member);
      if (!memberNode) return [];
      return exitsOf(memberNode)
        .filter((exit) => {
          const to = edges.find((e) => e.from === member && e.exit === exit.id)?.to;
          return to === undefined || !inside.has(to);
        })
        .map((exit) => ({ id: `${member}:${exit.id}`, label: exit.label }));
    });
    nodes.push({
      id: groupNodeId(group),
      type: "branchGroup",
      position: groupPosition(def, members),
      data: { groupId: group, members, paths, isStart: inside.has(def.start), exits },
    });
  }

  const flowEdges: FunnelFlowEdge[] = [];
  for (const { from, exit, to } of edges) {
    const fromGroup = hiddenIn(from);
    const toGroup = hiddenIn(to);
    if (fromGroup !== undefined && fromGroup === toGroup) continue;
    flowEdges.push({
      id: `${from}:${exit}`,
      source: fromGroup === undefined ? from : groupNodeId(fromGroup),
      sourceHandle: fromGroup === undefined ? exit : `${from}:${exit}`,
      target: toGroup === undefined ? to : groupNodeId(toGroup),
      data: { from, exit },
    });
  }
  return { nodes, edges: flowEdges };
}

// ---------- Positions ----------

const round = ({ x, y }: XYPosition): XYPosition => ({ x: Math.round(x), y: Math.round(y) });

/**
 * Positions from the canvas (after a drag) written back, rounded. A collapsed group's node moves
 * all its screens by the same distance.
 */
export function applyPositions(
  def: FunnelDefinitionV2,
  moves: readonly { id: string; position: XYPosition }[],
): FunnelDefinitionV2 {
  const nodes = { ...def.nodes };
  const groups = groupIds(def);
  for (const { id, position } of moves) {
    const groupId = groups.find((group) => groupNodeId(group) === id);
    if (groupId === undefined) {
      const node = Object.hasOwn(nodes, id) ? nodes[id] : undefined;
      if (node) nodes[id] = { ...node, position: round(position) };
      continue;
    }
    const members = membersOf({ ...def, nodes }, groupId);
    const from = groupPosition({ ...def, nodes }, members);
    for (const member of members) {
      const node = nodes[member];
      const at = node?.position ?? ORIGIN;
      if (node) {
        nodes[member] = {
          ...node,
          position: round({ x: at.x + position.x - from.x, y: at.y + position.y - from.y }),
        };
      }
    }
  }
  return { ...def, nodes };
}

// ---------- Layout ----------

/** Distance between columns (one step along a path) and between rows (branches), in px. */
export const COLUMN_GAP = 320;
export const ROW_GAP = 200;

/**
 * A layered layout: each screen one column right of the furthest screen leading to it (so a
 * chain runs left to right and branches meet after both), branches stacked in rows around the
 * middle, ordered by the rows of the screens leading to them. Loops (an invalid draft) and
 * screens nothing leads to are still placed.
 */
function layeredPositions(def: FunnelDefinitionV2): Map<string, XYPosition> {
  const ids = Object.keys(def.nodes);
  const successors = new Map(ids.map((id) => [id, new Set<string>()]));
  const predecessors = new Map(ids.map((id) => [id, new Set<string>()]));
  for (const { from, to } of liveEdges(def)) {
    successors.get(from)?.add(to);
    predecessors.get(to)?.add(from);
  }

  // Longest-path layers, in topological order (Kahn), the start first.
  const layer = new Map<string, number>();
  const indegree = new Map(ids.map((id) => [id, predecessors.get(id)?.size ?? 0]));
  const ready = ids.filter((id) => indegree.get(id) === 0);
  ready.sort((a, b) => Number(b === def.start) - Number(a === def.start));
  for (let id = ready.shift(); id !== undefined; id = ready.shift()) {
    const at = layer.get(id) ?? 0;
    layer.set(id, at);
    for (const to of successors.get(id) ?? []) {
      layer.set(to, Math.max(layer.get(to) ?? 0, at + 1));
      const left = (indegree.get(to) ?? 0) - 1;
      indegree.set(to, left);
      if (left === 0) ready.push(to);
    }
  }
  // Screens on a loop never became ready: one column after everything else.
  const last = Math.max(-1, ...layer.values());
  for (const id of ids) {
    if (indegree.get(id) !== 0) layer.set(id, last + 1);
  }

  const columns = new Map<number, string[]>();
  for (const id of ids) {
    const at = layer.get(id) ?? 0;
    columns.set(at, [...(columns.get(at) ?? []), id]);
  }
  const order = new Map(ids.map((id, i) => [id, i]));
  const row = new Map<string, number>();
  const positions = new Map<string, XYPosition>();
  for (const at of [...columns.keys()].sort((a, b) => a - b)) {
    const column = columns.get(at) ?? [];
    // Barycenter: the average row of the screens leading here that are already placed.
    const weight = (id: string) => {
      if (id === def.start) return -Infinity;
      const rows = [...(predecessors.get(id) ?? [])].flatMap((p) => {
        const r = row.get(p);
        return r === undefined ? [] : [r];
      });
      return rows.length === 0 ? Infinity : rows.reduce((a, b) => a + b, 0) / rows.length;
    };
    const sorted = [...column].sort(
      (a, b) => weight(a) - weight(b) || (order.get(a) ?? 0) - (order.get(b) ?? 0),
    );
    sorted.forEach((id, i) => {
      const r = i - (sorted.length - 1) / 2;
      row.set(id, r);
      positions.set(id, { x: at * COLUMN_GAP, y: r * ROW_GAP });
    });
  }
  return positions;
}

/** Every screen placed by the layered layout, whatever positions it had. */
export function autoLayout(def: FunnelDefinitionV2): FunnelDefinitionV2 {
  const positions = layeredPositions(def);
  const nodes = Object.fromEntries(
    Object.entries(def.nodes).map(([id, node]) => [
      id,
      { ...node, position: positions.get(id) ?? ORIGIN },
    ]),
  );
  return { ...def, nodes };
}

/**
 * The definition with every screen placed: as it is when all have positions; laid out entirely
 * when none has (a converted v1 chain, a graph from before the editor); otherwise only the screens
 * without one are laid out, below the placed ones, so nothing the admin arranged moves.
 */
export function withLayout(def: FunnelDefinitionV2): FunnelDefinitionV2 {
  const entries = Object.entries(def.nodes);
  const spots = entries.flatMap(([, node]) => (node.position ? [node.position] : []));
  if (spots.length === entries.length) return def;
  if (spots.length === 0) return autoLayout(def);

  const layout = layeredPositions(def);
  const missing = entries.filter(([, node]) => node.position === undefined).map(([id]) => id);
  const fresh = missing.map((id) => layout.get(id) ?? ORIGIN);
  const dx = Math.min(...spots.map((p) => p.x)) - Math.min(...fresh.map((p) => p.x));
  const dy = Math.max(...spots.map((p) => p.y)) + ROW_GAP - Math.min(...fresh.map((p) => p.y));
  const nodes = { ...def.nodes };
  missing.forEach((id, i) => {
    const node = nodes[id];
    const at = fresh[i] ?? ORIGIN;
    if (node) nodes[id] = { ...node, position: { x: at.x + dx, y: at.y + dy } };
  });
  return { ...def, nodes };
}

// ---------- Editing ----------

/** A spot in column `x`, from row `y` down, that no screen takes. */
function freeSpot(def: FunnelDefinitionV2, x: number, y: number): XYPosition {
  const taken = Object.values(def.nodes).flatMap((node) => (node.position ? [node.position] : []));
  const busy = (at: number) =>
    taken.some((p) => Math.abs(p.x - x) < COLUMN_GAP / 2 && Math.abs(p.y - at) < ROW_GAP / 2);
  let at = y;
  while (busy(at)) at += ROW_GAP;
  return { x, y: at };
}

/**
 * Adds a screen and returns it with its new id. The first screen becomes the start. With `after`,
 * it goes one column right of that screen and, if that screen has an exit not connected yet, the
 * first such exit leads to it. Without, it goes below the others (or is left for `withLayout` in a
 * funnel not laid out yet).
 */
export function addNode(
  def: FunnelDefinitionV2,
  node: FunnelNodeDef,
  options: { after?: string } = {},
): { def: FunnelDefinitionV2; id: string } {
  const id = newNodeId(def, node.template);
  const others = Object.values(def.nodes).flatMap((n) => (n.position ? [n.position] : []));
  const afterId = options.after;
  const after = afterId === undefined ? undefined : nodeAt(def, afterId);

  let position: XYPosition | undefined;
  if (after?.position) {
    position = freeSpot(def, after.position.x + COLUMN_GAP, after.position.y);
  } else if (Object.keys(def.nodes).length === 0) {
    position = ORIGIN;
  } else if (others.length > 0) {
    position = {
      x: Math.min(...others.map((p) => p.x)),
      y: Math.max(...others.map((p) => p.y)) + ROW_GAP,
    };
  }

  const edges = [...def.edges];
  if (after && afterId !== undefined) {
    const open = nodeExits(after).find(
      (exit) => !def.edges.some((edge) => edge.from === afterId && edge.exit === exit),
    );
    if (open !== undefined) edges.push({ from: afterId, exit: open, to: id });
  }

  const added: FunnelNodeDef = position ? { ...node, position } : node;
  return {
    id,
    def: {
      ...def,
      start: hasNode(def, def.start) ? def.start : id,
      nodes: { ...def.nodes, [id]: added },
      edges,
    },
  };
}

/** Makes `id` the screen the funnel starts on. */
export function setStart(def: FunnelDefinitionV2, id: string): FunnelDefinitionV2 {
  return hasNode(def, id) ? { ...def, start: id } : def;
}

/**
 * Removes a screen and every edge into and out of it. When it was the start, the start moves to
 * a screen it led to that nothing else leads to, else to any screen nothing leads to ("" when the
 * funnel is now empty).
 */
export function removeNode(def: FunnelDefinitionV2, id: string): FunnelDefinitionV2 {
  if (!hasNode(def, id)) return def;
  const nodes = Object.fromEntries(Object.entries(def.nodes).filter(([key]) => key !== id));
  const edges = def.edges.filter((edge) => edge.from !== id && edge.to !== id);
  let start = def.start;
  if (start === id) {
    const ids = Object.keys(nodes);
    const unreached = (key: string) =>
      Object.hasOwn(nodes, key) && !edges.some((e) => e.to === key);
    const next = def.edges.filter((edge) => edge.from === id).map((edge) => edge.to);
    start = next.find(unreached) ?? ids.find(unreached) ?? ids[0] ?? "";
  }
  return { ...def, start, nodes, edges };
}

/** Where a copy goes: just below and right of the original, so both stay visible. */
const COPY_OFFSET = 40;

/**
 * A copy of a screen with a new id, placed beside the original and connected to nothing. Its
 * question keys are renamed (a question is asked once per funnel) and it's in no group;
 * everything else is copied. Null for an unknown screen.
 */
export function duplicateNode(
  def: FunnelDefinitionV2,
  id: string,
): { def: FunnelDefinitionV2; id: string } | null {
  const original = nodeAt(def, id);
  if (!original) return null;
  const copyId = uniqueId(new Set(Object.keys(def.nodes)), id);
  const keys = new Set(funnelQuestions(def).map((info) => info.question.key));
  const freshKey = (key: string) => {
    const next = uniqueId(keys, key);
    keys.add(next);
    return next;
  };
  // Beside the original, not in its group: a collapsed group would hide the copy at once.
  const copy = structuredClone(withoutGroup(original));
  switch (copy.template) {
    case "single_choice":
    case "multi_choice":
    case "slider":
      copy.content.question.key = freshKey(copy.content.question.key);
      break;
    case "loader_with_questions":
      for (const q of copy.content.questions) q.question.key = freshKey(q.question.key);
      break;
    default:
      break;
  }
  if (original.position) {
    copy.position = { x: original.position.x + COPY_OFFSET, y: original.position.y + COPY_OFFSET };
  }
  return { id: copyId, def: { ...def, nodes: { ...def.nodes, [copyId]: copy } } };
}

/**
 * Replaces a screen (after an edit in the inspector). Edges from exits it no longer has (an
 * option removed, routing switched off) are dropped, so the draft never points at missing exits.
 */
export function updateNode(
  def: FunnelDefinitionV2,
  id: string,
  node: FunnelNodeDef,
): FunnelDefinitionV2 {
  if (!hasNode(def, id)) return def;
  const exits = new Set(nodeExits(node));
  return {
    ...def,
    nodes: { ...def.nodes, [id]: node },
    edges: def.edges.filter((edge) => edge.from !== id || exits.has(edge.exit)),
  };
}

/** Can `to` be reached from `from` along edges? */
function reaches(def: FunnelDefinitionV2, from: string, to: string): boolean {
  const seen = new Set<string>();
  const stack = [from];
  for (let id = stack.pop(); id !== undefined; id = stack.pop()) {
    if (id === to) return true;
    if (seen.has(id)) continue;
    seen.add(id);
    for (const edge of def.edges) if (edge.from === id) stack.push(edge.to);
  }
  return false;
}

/**
 * Whether the canvas may connect exit `exit` of `from` to `to`: both screens exist, `from` has
 * that exit, and it wouldn't point at itself or close a loop (a funnel only goes forward).
 */
export function canConnect(
  def: FunnelDefinitionV2,
  from: string,
  exit: string,
  to: string,
): boolean {
  const source = nodeAt(def, from);
  if (!source || !hasNode(def, to) || from === to) return false;
  if (!nodeExits(source).includes(exit)) return false;
  return !reaches(def, to, from);
}

/** Exit `exit` of `from` now leads to `to`, replacing where it led before (if `canConnect`). */
export function connect(
  def: FunnelDefinitionV2,
  from: string,
  exit: string,
  to: string,
): FunnelDefinitionV2 {
  if (!canConnect(def, from, exit, to)) return def;
  const edges = def.edges.filter((edge) => edge.from !== from || edge.exit !== exit);
  return { ...def, edges: [...edges, { from, exit, to }] };
}

/** Exit `exit` of `from` leads nowhere now: the funnel ends there until it's connected again. */
export function disconnect(
  def: FunnelDefinitionV2,
  from: string,
  exit: string,
): FunnelDefinitionV2 {
  return { ...def, edges: def.edges.filter((edge) => edge.from !== from || edge.exit !== exit) };
}
