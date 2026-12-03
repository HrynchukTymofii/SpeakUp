import {
  ELSE_EXIT,
  FUNNEL_TEMPLATES,
  funnelQuestions,
  isBlockScreen,
  isRoutingOptions,
  isRouterNode,
  isRoutingNode,
  isScreenNode,
  isSplitNode,
  isUnionNode,
  NEXT_EXIT,
  nodeExits,
  UNION_EXIT,
  UNION_INPUTS_MAX,
  UNION_INPUTS_MIN,
  blockVariantContent,
  walkBlocks,
  type BlockScreenContent,
  type FunnelDefinitionV2,
  type FunnelEdge,
  type FunnelNodeDef,
  type FunnelRouterNodeDef,
  type FunnelScreenNodeDef,
  type FunnelSplitNodeDef,
  type FunnelUnionInput,
  type FunnelUnionNodeDef,
  type FunnelVariantDef,
  isMultiChoice,
  isSingleChoice,
} from "@speakup/shared";
import type { Edge, Node, XYPosition } from "@xyflow/react";
import { describeRule } from "./routing";
import { THUMB_HEIGHT, THUMB_WIDTH } from "./thumb-size";

/**
 * The graph editor's model (funnel builder phase 4): pure functions over a v2 definition, so the
 * canvas never holds a second copy of the funnel. The definition is the editor's state; React Flow
 * gets nodes and edges derived from it (`toFlow`), and every edit (add, remove, connect, drag…)
 * returns a new definition. Nothing here checks the graph rules: the shared schema does, on the
 * same definition the API will see. `canConnect` only refuses connections that could never be
 * valid, so the canvas doesn't offer them.
 *
 * Two kinds of wire: navigation (an exit to the screen it leads to, or to one of its variations)
 * and condition wires (an option of an earlier choice into a union's input: the union's `allOf`,
 * not an edge). A union's own exit is a navigation wire to the variation it picks.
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
 * What a block screen's own exits are called: each option of the options block that routes by
 * its text, each rule's exit by the options it names ("Calls or Talks"), and each exit button by
 * its label.
 */
function blockExitLabels(content: BlockScreenContent): Map<string, string> {
  const labels = new Map<string, string>();
  walkBlocks(content.blocks, (block) => {
    if (block.type === "button" && block.action.type === "exit") {
      labels.set(block.action.exit, block.label);
    }
    if (block.type !== "options" || !isRoutingOptions(block)) return;
    const optionLabel = new Map(block.options.map((option) => [option.id, option.label]));
    if (block.mode === "single") for (const [id, label] of optionLabel) labels.set(id, label);
    for (const rule of block.route?.rules ?? []) {
      labels.set(rule.exit, rule.when.map((id) => optionLabel.get(id) ?? id).join(" or "));
    }
  });
  return labels;
}

/**
 * A screen's exits with labels: the option's text on a choice that routes by answer, the picked
 * options of each rule ("Calls or Talks") and "Else" on a multiple choice that routes, otherwise
 * "Continue". A block screen's come from the shared rules (`nodeExits`), named the same way, and
 * its exit buttons by their labels. The paywall has none.
 */
export function exitsOf(node: FunnelNodeDef): ExitInfo[] {
  const optionLabels = isBlockScreen(node)
    ? blockExitLabels(node.content)
    : new Map<string, string>();
  if ((isSingleChoice(node) || isMultiChoice(node)) && Array.isArray(node.content.options)) {
    for (const option of node.content.options) optionLabels.set(option.id, option.label);
  }
  const rules = isMultiChoice(node) ? (node.content.route?.rules ?? []) : [];
  const routes = isRouterNode(node) ? node.content.rules : [];
  return nodeExits(node).map((id, i) => {
    if (isUnionNode(node)) return { id, label: "Then show" };
    if (isRouterNode(node) && id !== ELSE_EXIT) {
      const rule = routes[i];
      return { id, label: rule ? (rule.label ?? describeRule(rule.when)) : id };
    }
    if (isSplitNode(node)) {
      const branch = node.content.branches[i];
      return { id, label: branch ? `${branch.label} · ${branch.weight}%` : id };
    }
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

/** One variation of a screen on the canvas: a wire may end at its own target handle. */
export type VariantInfo = { id: string; isDefault: boolean; handle: string };
/** One option of a choice: a condition wire into a union starts at its handle. */
export type OptionInfo = { id: string; label: string; handle: string };

export type ScreenNodeData = {
  node: FunnelScreenNodeDef;
  exits: ExitInfo[];
  /** In stack order; empty for a screen without variations. */
  variants: VariantInfo[];
  /** A single or multiple choice's options (none for other screens, or provider options). */
  options: OptionInfo[];
  isStart: boolean;
  /** The group the screen is in, when it's in one (drawn expanded). */
  groupId: string | undefined;
  problems?: readonly FlowProblem[];
};
/** One input of a union: an option of an earlier screen, and the handle its wire ends at. */
export type UnionInputInfo = FunnelUnionInput & {
  label: string;
  handle: string;
  /** The title of the screen the option is on (the canvas fills this in). */
  screen?: string;
};
export type UnionNodeData = {
  node: FunnelUnionNodeDef;
  inputs: UnionInputInfo[];
  exits: ExitInfo[];
  groupId: string | undefined;
  problems?: readonly FlowProblem[];
};
/** A router (its rules in order, each an exit, and Else) or a split (a branch per exit). */
export type RouterNodeData = {
  node: FunnelRouterNodeDef | FunnelSplitNodeDef;
  exits: ExitInfo[];
  isStart: boolean;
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
export type UnionFlowNode = Node<UnionNodeData, "union">;
export type RouterFlowNode = Node<RouterNodeData, "router">;
export type SplitFlowNode = Node<RouterNodeData, "split">;
export type FunnelFlowNode =
  ScreenFlowNode | GroupFlowNode | UnionFlowNode | RouterFlowNode | SplitFlowNode;
/**
 * `data` names the definition's edge, whatever the edge is drawn between, and the variation it
 * shows. A condition wire (`condition` set: draw it dashed) is input `input` of union `union`
 * instead; its `from` is the union and its `exit` the input's handle, so it names no edge.
 */
export type FunnelFlowEdge = Edge<{
  from: string;
  exit: string;
  variant?: string;
  condition?: { union: string; input: number };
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
      nodes.push(flowNode(def, id, node));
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
  for (const { from, exit, to, variant } of edges) {
    const fromGroup = hiddenIn(from);
    const toGroup = hiddenIn(to);
    if (fromGroup !== undefined && fromGroup === toGroup) continue;
    // Into the variation's own handle, while the screen is drawn and still has it.
    const intoVariant =
      variant !== undefined &&
      toGroup === undefined &&
      variantsOf(nodeAt(def, to)).some((v) => v.id === variant);
    flowEdges.push({
      id: `${from}:${exit}`,
      source: fromGroup === undefined ? from : groupNodeId(fromGroup),
      sourceHandle: fromGroup === undefined ? exit : `${from}:${exit}`,
      target: toGroup === undefined ? to : groupNodeId(toGroup),
      ...(intoVariant ? { targetHandle: variantHandleId(variant) } : {}),
      data: { from, exit, ...(variant === undefined ? {} : { variant }) },
    });
  }

  // Condition wires: each union input, from its option's handle (or the collapsed group the
  // option's screen is in) to the input's handle on the union.
  for (const [id, node] of Object.entries(def.nodes)) {
    if (!isUnionNode(node)) continue;
    const unionGroup = hiddenIn(id);
    node.content.allOf.forEach(({ node: source, option }, input) => {
      const sourceNode = nodeAt(def, source);
      if (!sourceNode || !optionIdsOf(sourceNode).includes(option)) return;
      const sourceGroup = hiddenIn(source);
      if (sourceGroup !== undefined && sourceGroup === unionGroup) return;
      flowEdges.push({
        id: `condition:${id}:${input}`,
        source: sourceGroup === undefined ? source : groupNodeId(sourceGroup),
        ...(sourceGroup === undefined ? { sourceHandle: optionHandleId(option) } : {}),
        target: unionGroup === undefined ? id : groupNodeId(unionGroup),
        ...(unionGroup === undefined ? { targetHandle: unionInputHandleId(input) } : {}),
        data: { from: id, exit: unionInputHandleId(input), condition: { union: id, input } },
      });
    });
  }
  return { nodes, edges: flowEdges };
}

/** The canvas node for a screen, a union, a router or a split drawn on its own. */
function flowNode(def: FunnelDefinitionV2, id: string, node: FunnelNodeDef): FunnelFlowNode {
  const position = node.position ?? ORIGIN;
  if (isUnionNode(node)) {
    const inputs = node.content.allOf.map((input, i) => ({
      ...input,
      label:
        optionsOf(nodeAt(def, input.node)).find((o) => o.id === input.option)?.label ??
        input.option,
      handle: unionInputHandleId(i),
    }));
    const data = { node, inputs, exits: exitsOf(node), groupId: node.group };
    return { id, type: "union", position, data };
  }
  if (isRoutingNode(node)) {
    const data = { node, exits: exitsOf(node), isStart: id === def.start, groupId: node.group };
    return { id, type: isSplitNode(node) ? "split" : "router", position, data };
  }
  const variants = (node.variants ?? []).map((v) => ({
    id: v.id,
    isDefault: v.default === true,
    handle: variantHandleId(v.id),
  }));
  const options = optionsOf(node).map(({ id: option, label }) => ({
    id: option,
    label,
    handle: optionHandleId(option),
  }));
  return {
    id,
    type: "screen",
    position,
    data: {
      node,
      exits: exitsOf(node),
      variants,
      options,
      isStart: id === def.start,
      groupId: node.group,
    },
  };
}

/** A single or multiple choice's own options (a provider's aren't known here). */
function optionsOf(node: FunnelNodeDef | undefined): readonly { id: string; label: string }[] {
  if (isMultiChoice(node)) return node.content.options;
  if (isSingleChoice(node) && Array.isArray(node.content.options)) {
    return node.content.options;
  }
  return [];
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

/**
 * Distance between columns (one step along a path) and between rows (branches), in px: room for
 * a screen drawn as a phone (graph/screen-thumb.tsx) and its caption.
 */
export const COLUMN_GAP = 320;
export const ROW_GAP = 480;

/*
 * A node's footprint on the board, as funnel-canvas.tsx draws it: the caption, the phone (a stack
 * collapsed: the phones behind it offset down and right, and its "N variations" row), the exits
 * listed under it and a group's Collapse row; a union's card. Approximate, a little generous.
 */
const CAPTION = 30;
const STACK_OFFSET = 8;
const STACK_ROW = 32;
const EXIT_ROW = 28;
const GROUP_ROW = 56;
const UNION_WIDTH = 192;
const ROUTER_WIDTH = 224;

/** How much room a node takes on the board, from its top-left `position`. */
export function footprint(node: FunnelNodeDef): { width: number; height: number } {
  if (isUnionNode(node)) {
    return { width: UNION_WIDTH, height: 110 + node.content.allOf.length * 48 };
  }
  if (isRoutingNode(node)) {
    return { width: ROUTER_WIDTH, height: 90 + nodeExits(node).length * EXIT_ROW };
  }
  const variants = node.variants?.length ?? 0;
  const behind = variants > 0 ? Math.min(variants - 1, 2) * STACK_OFFSET : 0;
  const options = new Set(optionsOf(node).map((o) => o.id));
  const listed = nodeExits(node).filter((exit) => exit !== NEXT_EXIT && !options.has(exit));
  return {
    width: THUMB_WIDTH + behind,
    height:
      CAPTION +
      (variants > 0 ? STACK_ROW : 0) +
      THUMB_HEIGHT +
      behind +
      listed.length * EXIT_ROW +
      (node.group ? GROUP_ROW : 0),
  };
}

/**
 * Whether two placed nodes are drawn on top of each other (a draft laid out by the old card
 * editor, its rows 200 px apart). Nodes without a position aren't counted: `withLayout` places
 * those below the others.
 */
export function phonesOverlap(def: FunnelDefinitionV2): boolean {
  const boxes = Object.values(def.nodes).flatMap((node) =>
    node.position ? [{ ...node.position, ...footprint(node) }] : [],
  );
  return boxes.some((a, i) =>
    boxes
      .slice(i + 1)
      .some(
        (b) =>
          a.x < b.x + b.width &&
          b.x < a.x + a.width &&
          a.y < b.y + b.height &&
          b.y < a.y + a.height,
      ),
  );
}

/**
 * The draft laid out again (`autoLayout`) when its phones overlap, else as it is (the same
 * object). The editor runs it when a draft opens, like `withDefaultVariants`, so it isn't an
 * unsaved change until the admin edits something.
 */
export function arrangeIfOverlapping(def: FunnelDefinitionV2): FunnelDefinitionV2 {
  return phonesOverlap(def) ? autoLayout(def) : def;
}

/** Space left between two nodes in a column, below the taller one's footprint. */
const ROW_MARGIN = 40;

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
  // Rows at least ROW_GAP apart, more when some node is taller than that (a long rule list).
  const rowGap = Math.max(
    ROW_GAP,
    ...ids.map((id) => {
      const node = def.nodes[id];
      return node ? footprint(node).height + ROW_MARGIN : 0;
    }),
  );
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
      positions.set(id, { x: at * COLUMN_GAP, y: r * rowGap });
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
 * first such exit leads to it. With `at` (dropped on the board), it goes there, not connected.
 * Otherwise it goes below the others (or is left for `withLayout` in a funnel not laid out yet).
 */
export function addNode(
  def: FunnelDefinitionV2,
  node: FunnelNodeDef,
  options: { after?: string; at?: XYPosition } = {},
): { def: FunnelDefinitionV2; id: string } {
  const id = newNodeId(def, node.template);
  const others = Object.values(def.nodes).flatMap((n) => (n.position ? [n.position] : []));
  const afterId = options.after;
  const after = afterId === undefined ? undefined : nodeAt(def, afterId);

  let position: XYPosition | undefined;
  if (options.at) {
    position = options.at;
  } else if (after?.position) {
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

/**
 * The screen a node shows, for the preview: the node itself when it's a screen; for a router or
 * a split (no UI), the screen its first wired exit leads to, and so on. Undefined when there's
 * none (an exit not wired yet, a union).
 */
export function screenShownFrom(def: FunnelDefinitionV2, id: string): string | undefined {
  const seen = new Set<string>();
  for (let at: string | undefined = id; at !== undefined && !seen.has(at);) {
    seen.add(at);
    const node = nodeAt(def, at);
    if (!node || isUnionNode(node)) return undefined;
    if (isScreenNode(node)) return at;
    const from: string = at;
    at = nodeExits(node)
      .map((exit) => def.edges.find((e) => e.from === from && e.exit === exit)?.to)
      .find((to) => to !== undefined);
  }
  return undefined;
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
  return tidy({ ...def, start, nodes, edges });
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
    case "single_choice_bottom":
    case "multi_choice_bottom":
    case "slider":
      copy.content.question.key = freshKey(copy.content.question.key);
      break;
    case "loader_with_questions":
    case "loader_ring":
      for (const q of copy.content.questions) q.question.key = freshKey(q.question.key);
      break;
    case "blocks":
      rekeyBlockQuestions(copy.content, freshKey);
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
 * Gives every question a block screen asks (an options block, a text input, the minutes dials) a
 * key from `freshKey`, in place: a question is asked once per funnel. For a copy of a screen.
 */
export function rekeyBlockQuestions(
  content: BlockScreenContent,
  freshKey: (key: string) => string,
): void {
  walkBlocks(content.blocks, (block) => {
    if (block.type === "options" || block.type === "input") {
      if (block.question) block.question.key = freshKey(block.question.key);
      return;
    }
    // Custom props are only checked against their component's schema: look before writing.
    if (block.type !== "custom") return;
    const props: unknown = block.props;
    if (typeof props !== "object" || props === null || !("question" in props)) return;
    const { question } = props;
    if (typeof question === "object" && question !== null && "key" in question) {
      if (typeof question.key === "string") question.key = freshKey(question.key);
    }
  });
}

/**
 * Replaces a screen (after an edit in the inspector). Edges from exits it no longer has (an
 * option removed, routing switched off) are dropped, so the draft never points at missing exits;
 * so are wires' variations and union inputs it no longer has (`tidy`).
 */
export function updateNode(
  def: FunnelDefinitionV2,
  id: string,
  node: FunnelNodeDef,
): FunnelDefinitionV2 {
  if (!hasNode(def, id)) return def;
  const exits = new Set(nodeExits(node));
  return tidy({
    ...def,
    nodes: { ...def.nodes, [id]: node },
    edges: def.edges.filter((edge) => edge.from !== id || exits.has(edge.exit)),
  });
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
 * Whether the canvas may connect exit `exit` of `from` (a screen, a router, or a union's exit) to
 * `to`, or to its variation `variant`: both exist, `from` has that exit, `to` is a screen or a
 * router (a union is reached by condition wires, and its own exit picks a screen's variation), and
 * it wouldn't point at itself or close a loop (a funnel only goes forward).
 */
export function canConnect(
  def: FunnelDefinitionV2,
  from: string,
  exit: string,
  to: string,
  variant?: string,
): boolean {
  const source = nodeAt(def, from);
  const target = nodeAt(def, to);
  if (!source || !target || from === to) return false;
  if (isUnionNode(target) || (isUnionNode(source) && !isScreenNode(target))) return false;
  if (!nodeExits(source).includes(exit)) return false;
  if (variant !== undefined && !variantsOf(target).some((v) => v.id === variant)) return false;
  return !reaches(def, to, from);
}

/**
 * Exit `exit` of `from` now leads to `to` (to its variation `variant`, if given), replacing where
 * it led before (if `canConnect`).
 */
export function connect(
  def: FunnelDefinitionV2,
  from: string,
  exit: string,
  to: string,
  variant?: string,
): FunnelDefinitionV2 {
  if (!canConnect(def, from, exit, to, variant)) return def;
  const edges = def.edges.filter((edge) => edge.from !== from || edge.exit !== exit);
  const edge: FunnelEdge = variant === undefined ? { from, exit, to } : { from, exit, to, variant };
  return { ...def, edges: [...edges, edge] };
}

/**
 * The single choice `id` routing by answer: each option is then its own exit, leading where the
 * screen's Continue led (so nobody's path is cut). Unchanged for anything else.
 */
function routedByAnswer(def: FunnelDefinitionV2, id: string): FunnelDefinitionV2 {
  const node = screenAt(def, id);
  if (!isSingleChoice(node) || node.content.routeByAnswer) return def;
  const { options } = node.content;
  if (!Array.isArray(options)) return def;
  const next = def.edges.find((edge) => edge.from === id && edge.exit === NEXT_EXIT);
  const routed: FunnelDefinitionV2 = {
    ...setNode(def, id, { ...node, content: { ...node.content, routeByAnswer: true } }),
    edges: def.edges.filter((edge) => edge.from !== id || edge.exit !== NEXT_EXIT),
  };
  if (!next) return routed;
  return options.reduce((d, option) => connect(d, id, option.id, next.to, next.variant), routed);
}

/**
 * Whether option `optionId` of `from` may lead to `to` (its variation `variant`, if given): `from`
 * is a single choice with that option of its own, and the wire passes `canConnect` once each
 * option is an exit (`connectOption` switches routing by answer on).
 */
export function canConnectOption(
  def: FunnelDefinitionV2,
  from: string,
  optionId: string,
  to: string,
  variant?: string,
): boolean {
  const node = screenAt(def, from);
  if (!isSingleChoice(node)) return false;
  if (!optionsOf(node).some((option) => option.id === optionId)) return false;
  return canConnect(routedByAnswer(def, from), from, optionId, to, variant);
}

/**
 * Option `optionId` of single choice `from` now leads to `to` (to its variation `variant`, if
 * given). A choice that didn't route by answer starts to (`routedByAnswer`), so on the board any
 * answer can be wired anywhere.
 */
export function connectOption(
  def: FunnelDefinitionV2,
  from: string,
  optionId: string,
  to: string,
  variant?: string,
): FunnelDefinitionV2 {
  if (!canConnectOption(def, from, optionId, to, variant)) return def;
  return connect(routedByAnswer(def, from), from, optionId, to, variant);
}

/** Exit `exit` of `from` leads nowhere now: the funnel ends there until it's connected again. */
export function disconnect(
  def: FunnelDefinitionV2,
  from: string,
  exit: string,
): FunnelDefinitionV2 {
  return { ...def, edges: def.edges.filter((edge) => edge.from !== from || edge.exit !== exit) };
}

// ---------- Variations ----------

/** Most variations one screen has (the node schema's limit). */
export const VARIANTS_MAX = 10;

const VARIANT_HANDLE = "variant:";
const OPTION_HANDLE = "option:";
const INPUT_HANDLE = "input:";

/** The target handle a wire into one variation of a screen ends at. */
export const variantHandleId = (variantId: string) => `${VARIANT_HANDLE}${variantId}`;
/** The source handle on a choice screen that a condition wire from one option starts at. */
export const optionHandleId = (optionId: string) => `${OPTION_HANDLE}${optionId}`;
/** The target handle a condition wire into input `index` of a union ends at. */
export const unionInputHandleId = (index: number) => `${INPUT_HANDLE}${index}`;

/**
 * What a handle id names: a variation (`variant:<id>`), an option (`option:<id>`), a union's input
 * (`input:<index>`), or null for anything else (an exit, a screen's own target).
 */
export function parseHandle(
  handle: string | null | undefined,
):
  | { kind: "variant"; variantId: string }
  | { kind: "option"; optionId: string }
  | { kind: "input"; index: number }
  | null {
  if (!handle) return null;
  const rest = (prefix: string) => (handle.startsWith(prefix) ? handle.slice(prefix.length) : "");
  if (rest(VARIANT_HANDLE)) return { kind: "variant", variantId: rest(VARIANT_HANDLE) };
  if (rest(OPTION_HANDLE)) return { kind: "option", optionId: rest(OPTION_HANDLE) };
  const index = Number(rest(INPUT_HANDLE) || Number.NaN);
  return Number.isInteger(index) && index >= 0 ? { kind: "input", index } : null;
}

const screenAt = (def: FunnelDefinitionV2, id: string): FunnelScreenNodeDef | undefined => {
  const node = nodeAt(def, id);
  return node && isScreenNode(node) ? node : undefined;
};
const variantsOf = (node: FunnelNodeDef | undefined): readonly FunnelVariantDef[] =>
  node && isScreenNode(node) ? (node.variants ?? []) : [];

/** The screen with `variants` in place of its own (none: no `variants` at all). */
function withVariants(
  node: FunnelScreenNodeDef,
  variants: readonly FunnelVariantDef[],
): FunnelScreenNodeDef {
  const { variants: _old, ...rest } = node;
  void _old;
  // A variation holds slots of its own template (the schema checks); TypeScript can't pair them
  // through the template union.
  return (variants.length > 0 ? { ...rest, variants } : rest) as FunnelScreenNodeDef;
}

/** The slots a variation of this screen may change that its base content fills. */
function baseSlots(node: FunnelScreenNodeDef): Record<string, unknown> {
  // A block screen's variation changes blocks by id, not slots: it starts with no changes.
  if (isBlockScreen(node)) return {};
  const slots = Object.keys(FUNNEL_TEMPLATES[node.template].slotsSchema.shape);
  const content: Record<string, unknown> = node.content;
  return Object.fromEntries(
    slots.flatMap((slot) => (content[slot] === undefined ? [] : [[slot, content[slot]]])),
  );
}

const setNode = (def: FunnelDefinitionV2, id: string, node: FunnelNodeDef): FunnelDefinitionV2 => ({
  ...def,
  nodes: { ...def.nodes, [id]: node },
});

/**
 * Adds a variation to a screen, last in its stack, and returns its id. It starts as `content`, or
 * as a copy of the base content's copy and look slots; a block screen's starts with no changes
 * (`{}`), so it previews as the base. A screen without variations gets a default
 * first (`default`, changing nothing: the base content as it is), so it keeps showing what it did.
 * Null when the screen can't have one: unknown, a union, no slot its base content fills, or full.
 */
export function addVariant(
  def: FunnelDefinitionV2,
  nodeId: string,
  content?: Record<string, unknown>,
): { def: FunnelDefinitionV2; variantId: string } | null {
  const node = screenAt(def, nodeId);
  if (!node) return null;
  const start = content ?? baseSlots(node);
  // A block screen's variation starts changing nothing: it shows the base until it's edited.
  if (Object.keys(start).length === 0 && !isBlockScreen(node)) return null;
  const existing = node.variants ?? [];
  const stack: FunnelVariantDef[] =
    existing.length > 0 ? [...existing] : [{ id: "default", default: true, content: {} }];
  if (stack.length >= VARIANTS_MAX) return null;
  const variantId = uniqueId(new Set(stack.map((v) => v.id)), "variation");
  // Slots of this screen's template (baseSlots, or the caller's): see withVariants.
  stack.push({ id: variantId, content: start } as FunnelVariantDef);
  return { def: setNode(def, nodeId, withVariants(node, stack)), variantId };
}

/**
 * Removes a variation. Wires that showed it now lead to the screen itself (`pickVariant` decides
 * there). When it was the default, the first one left is promoted as `setDefaultVariant` does
 * it (its copy becomes the base content); when it was the last,
 * the screen has no variations again.
 */
export function removeVariant(
  def: FunnelDefinitionV2,
  nodeId: string,
  variantId: string,
): FunnelDefinitionV2 {
  const node = screenAt(def, nodeId);
  const gone = node?.variants?.find((v) => v.id === variantId);
  if (!node || !gone) return def;
  const left = withVariants(
    node,
    (node.variants ?? []).filter((v) => v.id !== variantId),
  );
  const first = left.variants?.[0];
  // The first one left is promoted the way setDefaultVariant does it.
  const next = gone.default && first ? promoted(left, first.id) : left;
  return tidy(setNode(def, nodeId, next));
}

/** The variation without its phase-3 rule: a default has none. */
function withoutRule(variant: FunnelVariantDef): FunnelVariantDef {
  const { when: _when, ...rest } = variant;
  void _when;
  return rest;
}

/**
 * Makes `variantId` the screen's default: what visitors see when no wire, union or rule picks
 * another. The base content is always the default's look, so the new default's copy moves into
 * the base content and its own becomes `{}` (editing the screen then edits what it shows); it
 * loses any phase-3 rule. The old default keeps its look: the old base content's slots, with its
 * own copy over them, become its content.
 */
export function setDefaultVariant(
  def: FunnelDefinitionV2,
  nodeId: string,
  variantId: string,
): FunnelDefinitionV2 {
  const node = screenAt(def, nodeId);
  if (!node?.variants?.some((v) => v.id === variantId)) return def;
  return setNode(def, nodeId, promoted(node, variantId));
}

/**
 * The screen with `variantId` as its default (see setDefaultVariant): its copy merged into the
 * base content and its own `{}`, without a rule; the old default, if any, keeps its look.
 */
function promoted(node: FunnelScreenNodeDef, variantId: string): FunnelScreenNodeDef {
  const chosen = node.variants?.find((v) => v.id === variantId);
  if (!chosen) return node;
  if (isBlockScreen(node)) return promotedBlockVariant(node, variantId);
  const oldBase = baseSlots(node);
  const stack = (node.variants ?? []).map((v): FunnelVariantDef => {
    if (v.id === variantId) return { ...withoutRule(v), default: true, content: {} };
    if (!v.default) return v;
    const { default: _default, ...rest } = v;
    void _default;
    // What it showed: the old base with its own copy over it (the base is about to change).
    return { ...rest, content: { ...oldBase, ...v.content } } as FunnelVariantDef;
  });
  // A variation holds slots of its own template (the schema checks): see withVariants.
  const content = { ...node.content, ...(chosen.content as Record<string, unknown>) };
  return withVariants({ ...node, content } as FunnelScreenNodeDef, stack);
}

type BlockNode = Extract<FunnelScreenNodeDef, { template: "blocks" }>;
type BlockVariant = NonNullable<BlockNode["variants"]>[number];
type BlockChanges = BlockVariant["content"];
type BlockOverrides = NonNullable<BlockChanges["blocks"]>;

/**
 * What undoes `changes` on `base`: for each block field (and option field, background) they
 * change, the base's own value. A field the base leaves unset can't be written back, so it's
 * left out (the block then keeps the new value there).
 */
function blockChangesUndone(base: BlockScreenContent, changes: BlockChanges): BlockChanges {
  const byId = new Map<string, Record<string, unknown>>();
  walkBlocks(base.blocks, (block) => byId.set(block.id, block as Record<string, unknown>));
  const blocks: Record<string, Record<string, unknown>> = {};
  for (const [blockId, override] of Object.entries(changes.blocks ?? {})) {
    const block = byId.get(blockId);
    if (!block) continue;
    const back: Record<string, unknown> = {};
    for (const field of Object.keys(override)) {
      if (field === "video") {
        const { src, asset, poster, alt } = block;
        back.video = Object.fromEntries(
          Object.entries({ src, asset, poster, alt }).filter(([, v]) => v !== undefined),
        );
      } else if (field === "options" && override.options && Array.isArray(block.options)) {
        const options = block.options as Record<string, unknown>[];
        const old: Record<string, Record<string, unknown>> = {};
        for (const [optionId, change] of Object.entries(override.options)) {
          const option = options.find((o) => o.id === optionId);
          const kept = Object.keys(change).flatMap((key) =>
            option?.[key] === undefined ? [] : [[key, option[key]] as const],
          );
          if (kept.length > 0) old[optionId] = Object.fromEntries(kept);
        }
        if (Object.keys(old).length > 0) back.options = old;
      } else if (block[field] !== undefined) {
        back[field] = block[field];
      }
    }
    if (Object.keys(back).length > 0) blocks[blockId] = back;
  }
  const background = changes.screen?.background !== undefined ? base.background : undefined;
  return {
    // Values read back from valid blocks, for the fields the variation could change.
    ...(Object.keys(blocks).length > 0 ? { blocks: blocks as BlockOverrides } : {}),
    ...(background === undefined ? {} : { screen: { background } }),
  };
}

/** `over` on top of `under`, per block id and per option id (as variations merge). */
function stackChanges(under: BlockChanges, over: BlockChanges): BlockChanges {
  const blocks: BlockOverrides = { ...under.blocks };
  for (const [blockId, change] of Object.entries(over.blocks ?? {})) {
    const below = blocks[blockId];
    const options =
      below?.options || change.options ? { ...below?.options, ...change.options } : undefined;
    blocks[blockId] = { ...below, ...change, ...(options ? { options } : {}) };
  }
  const screen = under.screen || over.screen ? { ...under.screen, ...over.screen } : undefined;
  return {
    ...(Object.keys(blocks).length > 0 ? { blocks } : {}),
    ...(screen ? { screen } : {}),
  };
}

/**
 * promoted() for a block screen: the chosen variation's changes are merged into the base blocks
 * and its own become `{}`, without a rule; the old default gets back what those changes replaced
 * (under its own changes), so it keeps its look. Other variations keep their changes, now over
 * the new base, as a template screen's do.
 */
function promotedBlockVariant(node: BlockNode, variantId: string): BlockNode {
  const undone = blockChangesUndone(
    node.content,
    node.variants?.find((v) => v.id === variantId)?.content ?? {},
  );
  const variants = (node.variants ?? []).map((v): BlockVariant => {
    if (v.id === variantId) {
      const { when: _when, ...rest } = v;
      void _when;
      return { ...rest, default: true, content: {} };
    }
    if (!v.default) return v;
    const { default: _default, ...rest } = v;
    void _default;
    return { ...rest, content: stackChanges(undone, v.content) };
  });
  return { ...node, content: blockVariantContent(node, variantId), variants };
}

// ---------- Unions ----------

/** May `input` be added to union `unionId`? See canAddUnionInput. */
function refusesInput(def: FunnelDefinitionV2, unionId: string, input: FunnelUnionInput): boolean {
  const union = nodeAt(def, unionId);
  if (!union || !isUnionNode(union)) return true;
  const { allOf } = union.content;
  if (allOf.length >= UNION_INPUTS_MAX) return true;
  if (allOf.some((i) => i.node === input.node && i.option === input.option)) return true;
  const source = nodeAt(def, input.node);
  if (!source || !optionIdsOf(source).includes(input.option)) return true;
  // Its answer must be known when the union's target shows: not the target, nor after it.
  const target = def.edges.find((e) => e.from === unionId && e.exit === UNION_EXIT)?.to;
  return target !== undefined && (target === input.node || reaches(def, target, input.node));
}

/** The option ids a union can name on a node: a single or multiple choice's own options. */
const optionIdsOf = (node: FunnelNodeDef) => optionsOf(node).map((o) => o.id);

/**
 * Whether option `input.option` of screen `input.node` may become an input of the union: both
 * exist, it's an option of a single or multiple choice, the union has room and doesn't have it
 * yet, and it isn't asked on or after the union's target (its answer couldn't be known there).
 */
export function canAddUnionInput(
  def: FunnelDefinitionV2,
  unionId: string,
  input: FunnelUnionInput,
): boolean {
  return !refusesInput(def, unionId, input);
}

/**
 * Adds a union of `allOf` (two to six options of earlier screens) and returns its id. With `to`,
 * its exit leads there (and to `to.variant` of it). It goes at `position`, or is left for
 * `withLayout`.
 */
export function addUnion(
  def: FunnelDefinitionV2,
  allOf: readonly FunnelUnionInput[],
  options: { to?: { node: string; variant?: string }; position?: XYPosition } = {},
): { def: FunnelDefinitionV2; id: string } {
  const id = uniqueId(new Set(Object.keys(def.nodes)), "union");
  const union: FunnelUnionNodeDef = {
    template: "union",
    content: { allOf: [...allOf] },
    ...(options.position ? { position: round(options.position) } : {}),
  };
  const added = setNode(def, id, union);
  const { to } = options;
  return { id, def: to ? connect(added, id, UNION_EXIT, to.node, to.variant) : added };
}

/** Adds an input to a union (if `canAddUnionInput`). */
export function addUnionInput(
  def: FunnelDefinitionV2,
  unionId: string,
  input: FunnelUnionInput,
): FunnelDefinitionV2 {
  const union = nodeAt(def, unionId);
  if (!union || !isUnionNode(union) || refusesInput(def, unionId, input)) return def;
  const allOf = [...union.content.allOf, { node: input.node, option: input.option }];
  return setNode(def, unionId, { ...union, content: { allOf } });
}

/**
 * Removes input `index` of a union. A union keeps two at least (remove the union instead), so
 * then nothing changes.
 */
export function removeUnionInput(
  def: FunnelDefinitionV2,
  unionId: string,
  index: number,
): FunnelDefinitionV2 {
  const union = nodeAt(def, unionId);
  if (!union || !isUnionNode(union)) return def;
  const { allOf } = union.content;
  if (index < 0 || index >= allOf.length || allOf.length <= UNION_INPUTS_MIN) return def;
  return setNode(def, unionId, {
    ...union,
    content: { allOf: allOf.filter((_, i) => i !== index) },
  });
}

/**
 * The definition with what an edit left pointing at nothing cleaned up: a wire's variation the
 * target no longer has (the wire leads to the screen itself), and union inputs on a screen or
 * option that's gone. A union left with fewer than two inputs is removed with its edges: the
 * schema refuses it, so the draft couldn't be saved.
 */
function tidy(def: FunnelDefinitionV2): FunnelDefinitionV2 {
  const nodes = { ...def.nodes };
  const removed = new Set<string>();
  for (const [id, node] of Object.entries(nodes)) {
    if (!isUnionNode(node)) continue;
    const allOf = node.content.allOf.filter((input) => {
      const source = nodeAt(def, input.node);
      return source !== undefined && optionIdsOf(source).includes(input.option);
    });
    if (allOf.length === node.content.allOf.length) continue;
    if (allOf.length < UNION_INPUTS_MIN) {
      delete nodes[id];
      removed.add(id);
    } else {
      nodes[id] = { ...node, content: { allOf } };
    }
  }
  const edges = def.edges.flatMap((edge): FunnelEdge[] => {
    if (removed.has(edge.from) || removed.has(edge.to)) return [];
    if (edge.variant === undefined) return [edge];
    if (variantsOf(nodes[edge.to]).some((v) => v.id === edge.variant)) return [edge];
    const { variant: _variant, ...wire } = edge;
    void _variant;
    return [wire];
  });
  return { ...def, nodes, edges };
}
