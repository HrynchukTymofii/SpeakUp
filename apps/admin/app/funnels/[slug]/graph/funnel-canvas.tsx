"use client";

import {
  Background,
  BackgroundVariant,
  BaseEdge,
  Controls,
  EdgeLabelRenderer,
  getBezierPath,
  Handle,
  MiniMap,
  Panel,
  Position,
  ReactFlow,
  applyNodeChanges,
  useReactFlow,
  type Connection,
  type EdgeChange,
  type EdgeProps,
  type IsValidConnection,
  type NodeChange,
  type NodeProps,
  type OnDelete,
  type ReactFlowInstance,
  type XYPosition,
  useUpdateNodeInternals,
} from "@xyflow/react";
import {
  NEXT_EXIT,
  UNION_EXIT,
  UNION_INPUTS_MAX,
  UNION_INPUTS_MIN,
  isRoutingNode,
  isScreenNode,
  isSplitNode,
  isUnionNode,
  type FunnelNodeDef,
  type FunnelDefinitionV2,
  type FunnelInsightsResponse,
  type FunnelScreenNodeDef,
  type FunnelTheme,
  isMultiChoice,
  isSingleChoice,
} from "@speakup/shared";
import "@xyflow/react/dist/style.css";
import "./funnel-canvas.css";
import type { DragEvent, KeyboardEvent, ReactNode, RefObject } from "react";
import {
  createContext,
  memo,
  use,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { Icon } from "@/components/icons";
import { AddUnionDialog } from "./add-union";
import { LIBRARY_DRAG_TYPE } from "./library";
import type { GraphEditorProps } from "./editor-props";
import {
  addNode,
  addUnionInput,
  applyPositions,
  canAddUnionInput,
  canConnect,
  canConnectOption,
  connect,
  connectOption,
  disconnect,
  exitsOf,
  groupIds,
  groupNodeId,
  groupNodes,
  optionHandleId,
  parseHandle,
  removeNode,
  removeUnionInput,
  splitGroupHandle,
  toFlow,
  ungroup,
  unionInputHandleId,
  withLayout,
  type FlowProblem,
  type FunnelFlowEdge,
  type FunnelFlowNode,
  type GroupFlowNode,
  type RouterFlowNode,
  type ScreenFlowNode,
  type SplitFlowNode,
  type UnionFlowNode,
} from "./model";
import { branchResult, edgeStats, nodeStats, percent } from "./insights";
import { blankRouter, blankSplit } from "./routing";
import { ScreenThumb, THUMB_HEIGHT, THUMB_WIDTH } from "./screen-thumb";
import { FIELD_NAMES, TEMPLATE_INFO, nodeTitle, savedFields } from "./templates";
import {
  blocksWord,
  canvasProblems,
  marksText,
  type CanvasProblem,
  type CanvasProblems,
} from "./validation";

/**
 * The funnel as a graph (funnel builder phase 4, brief §3.6): each screen drawn as a small phone
 * showing its real template, a wire handle on the right of each option and of Continue, edges for
 * where each one leads. Controlled: the definition comes in, every
 * edit (connect, delete, move, group) goes out as a new definition through the graph model, and
 * the selection is the page's. React Flow only holds what's in flight: measured sizes, a drag,
 * and several screens picked at once.
 *
 * Keyboard: Tab reaches each card, handle and edge; Enter selects a card or edge (Control or
 * Command + Enter adds a card to the selection), the arrow keys move a selected card, Delete or
 * Backspace removes it. To connect without a mouse, press Enter on an exit's handle, then on the
 * handle of the screen it should lead to.
 *
 * Validation (brief §3.4): screens and edges that break a rule are drawn red (a missing paywall,
 * only a suggestion, is dashed), with the reason in their accessible name and in a tip on hover,
 * focus or selection. The problems panel lists them all; picking one selects its screen and
 * centres the canvas on it.
 *
 * Groups: pick a choice and its branch screens, then Group. A group is drawn collapsed, as one
 * "Conditional: N paths" node whose exits are the ways out of the group; Expand draws its screens
 * in place again (Collapse on any of them folds it back). Which group is in which screen is in the
 * definition; whether it's collapsed is only this view's, and every group starts collapsed. A
 * screen selected from elsewhere (the problems list, the page) opens its group.
 */
export function FunnelCanvas({
  definition,
  onChange,
  selectedId,
  onSelect,
  slug = "preview",
  onOpen,
  onDropScreen,
  insights = null,
}: GraphEditorProps & {
  /** The funnel's slug, for the screens drawn on the board (their links and sample session). */
  slug?: string;
  /**
   * Open a screen to edit it: a click or Enter on the screen that's already selected, or a
   * double-click. Selecting only previews it.
   */
  onOpen?: (id: string) => void;
  /**
   * A screen library entry dropped on the board (library-panel.tsx): what was dragged, and where
   * on the board (in its coordinates) it was let go.
   */
  onDropScreen?: (data: string, at: XYPosition) => void;
  /** The Insights overlay's numbers, drawn on every node and wire; null: no overlay. */
  insights?: FunnelInsightsResponse | null;
}) {
  // Screens without positions (a converted v1 chain) are drawn where the layout puts them; the
  // first move saves the whole layout, so nothing jumps afterwards.
  const laidOut = useMemo(() => withLayout(definition), [definition]);
  const problems = useMemo(() => canvasProblems(definition), [definition]);

  const [expanded, setExpanded] = useState<ReadonlySet<string>>(() => new Set());
  const groupOf = (id: string | null) =>
    id !== null && Object.hasOwn(definition.nodes, id) ? definition.nodes[id]?.group : undefined;
  const openGroup = groupOf(selectedId);
  const collapsedKey = groupIds(definition)
    .filter((group) => !expanded.has(group) && group !== openGroup)
    .join(" ");
  const flow = useMemo(() => {
    const collapsed = new Set(collapsedKey.split(" ").filter(Boolean));
    return withProblems(laidOut, toFlow(laidOut, { collapsed }), problems);
  }, [laidOut, collapsedKey, problems]);

  // What's picked on the canvas: the page's selection, or several nodes (to group them). `page` is
  // the selection this was made for; a new one from the page replaces what's picked.
  const [picked, setPicked] = useState(() => ({
    ids: selectedId === null ? [] : [selectedId],
    page: selectedId,
  }));
  let pickedIds = picked.ids;
  if (picked.page !== selectedId) {
    pickedIds = selectedId === null ? [] : [selectedId];
    setPicked({ ids: pickedIds, page: selectedId });
  }

  const [nodes, setNodes] = useState(() => withSelection(flow.nodes, pickedIds, []));
  const [shown, setShown] = useState({ flow, pickedIds });
  if (shown.flow !== flow || shown.pickedIds !== pickedIds) {
    // A new definition, view or selection: redraw, keeping what React Flow measured.
    setShown({ flow, pickedIds });
    setNodes(withSelection(flow.nodes, pickedIds, nodes));
  }

  // Expanding or collapsing replaces a node with others: focus goes to the one that took its
  // place, once React Flow has drawn it (it measures new nodes, which re-renders this).
  const focusTarget = useRef<string | null>(null);
  useEffect(() => {
    const id = focusTarget.current;
    if (id === null) return;
    const el = document.querySelector<HTMLElement>(`.react-flow__node[data-id="${id}"]`);
    if (!el) return;
    focusTarget.current = null;
    el.focus();
  });
  const setFocusNode = (id: string) => {
    focusTarget.current = id;
  };

  /** Picks exactly these nodes; the page edits a screen only when it's the one picked. */
  const pick = (ids: string[]) => {
    const only = ids.length === 1 ? ids[0] : undefined;
    const page = only !== undefined && Object.hasOwn(definition.nodes, only) ? only : null;
    setPicked({ ids, page });
    if (page !== selectedId) onSelect(page);
  };

  // Which variation stacks are drawn open, one phone per variation (only this view's; every
  // stack starts collapsed).
  const [openStacks, setOpenStacks] = useState<ReadonlySet<string>>(() => new Set());

  const [selectedEdge, setSelectedEdge] = useState<string | null>(null);
  const edges = useMemo(() => {
    // A choice's option is drawn with one handle, whether it's an exit (routing by answer) or not.
    const optionsOn = new Map(
      flow.nodes.flatMap((node) =>
        node.type === "screen" ? [[node.id, new Set(node.data.options.map((o) => o.id))]] : [],
      ),
    );
    return flow.edges.map((edge) => {
      const marks = edge.data?.problems ?? [];
      const condition = edge.data?.condition;
      const inputs = condition ? unionInputs(laidOut, condition.union) : [];
      // A union keeps two inputs: its last two wires can't be deleted (delete the union instead).
      const keeps = condition !== undefined && inputs.length <= UNION_INPUTS_MIN;
      const label = condition
        ? `${conditionLabel(laidOut, condition)}${keeps ? ". A union needs two inputs: delete the union instead" : ""}`
        : edgeLabel(laidOut, edge);
      const exit = condition ? undefined : edge.data?.exit;
      const fromOption = exit !== undefined && optionsOn.get(edge.source)?.has(exit) === true;
      // Into a collapsed stack, a wire ends at the stack, whatever variation it shows.
      const intoClosedStack =
        parseHandle(edge.targetHandle)?.kind === "variant" && !openStacks.has(edge.target);
      const className = [condition ? "is-condition" : "", problemClass(marks) ?? ""]
        .join(" ")
        .trim();
      return {
        ...edge,
        ...(fromOption ? { sourceHandle: optionHandleId(exit) } : {}),
        ...(intoClosedStack ? { targetHandle: null } : {}),
        type: "funnel",
        selected: edge.id === selectedEdge,
        deletable: !keeps,
        className: className || undefined,
        ariaLabel: marks.length > 0 ? `${label}. ${marksText(marks)}` : label,
      };
    });
  }, [flow, laidOut, selectedEdge, openStacks]);

  function onNodesChange(changes: NodeChange<FunnelFlowNode>[]) {
    // Removing goes through onDelete, which edits the definition.
    setNodes((current) =>
      applyNodeChanges(
        changes.filter((change) => change.type !== "remove"),
        current,
      ),
    );
    const selects = changes.flatMap((change) => (change.type === "select" ? [change] : []));
    if (selects.length > 0) {
      const next = new Set(pickedIds);
      for (const change of selects) {
        if (change.selected) next.add(change.id);
        else next.delete(change.id);
      }
      pick([...next]);
    }
    // A finished drag or a keyboard move: positions go into the definition.
    const moves = changes.flatMap((change) =>
      change.type === "position" && change.position && !change.dragging
        ? [{ id: change.id, position: change.position }]
        : [],
    );
    if (moves.length > 0) onChange(applyPositions(laidOut, moves));
  }

  function onEdgesChange(changes: EdgeChange<FunnelFlowEdge>[]) {
    for (const change of changes) {
      if (change.type !== "select") continue;
      if (change.selected) setSelectedEdge(change.id);
      else setSelectedEdge((current) => (current === change.id ? null : current));
    }
  }

  const onDelete: OnDelete<FunnelFlowNode, FunnelFlowEdge> = ({ nodes: gone, edges: cut }) => {
    let next = definition;
    // A condition wire is a union's input: removed last first, so the indexes stay right.
    const inputs = cut
      .flatMap((edge) => (edge.data?.condition ? [edge.data.condition] : []))
      .sort((a, b) => b.input - a.input);
    for (const { union, input } of inputs) next = removeUnionInput(next, union, input);
    for (const edge of cut) {
      if (edge.data && !edge.data.condition)
        next = disconnect(next, edge.data.from, edge.data.exit);
    }
    for (const node of gone) next = removeNode(next, node.id);
    onChange(next);
    if (gone.length > 0) pick(pickedIds.filter((id) => !gone.some((node) => node.id === id)));
  };

  // A collapsed group's handle names the member exit it stands for; nothing connects into a group
  // node (which of its screens would it be?).
  const exitOf = (c: Connection | FunnelFlowEdge) => {
    const handle = c.sourceHandle ?? "";
    if (!c.source.startsWith("group:")) return { from: c.source, exit: handle };
    return splitGroupHandle(handle) ?? { from: c.source, exit: handle };
  };
  /**
   * What a wire would do, or null when it can't be made. Into a union's input: that option
   * becomes another input. Into a variation's handle: the wire shows that variation. From an
   * option: that answer leads there (connectOption turns routing by answer on if needed).
   */
  const wire = (c: Connection | FunnelFlowEdge): FunnelDefinitionV2 | null => {
    const from = parseHandle(c.sourceHandle);
    const to = parseHandle(c.targetHandle);
    if (to?.kind === "input") {
      if (from?.kind !== "option") return null;
      const input = { node: c.source, option: from.optionId };
      return canAddUnionInput(definition, c.target, input)
        ? addUnionInput(definition, c.target, input)
        : null;
    }
    const variant = to?.kind === "variant" ? to.variantId : undefined;
    if (from?.kind === "option") {
      return canConnectOption(definition, c.source, from.optionId, c.target, variant)
        ? connectOption(definition, c.source, from.optionId, c.target, variant)
        : null;
    }
    const { from: node, exit } = exitOf(c);
    return canConnect(definition, node, exit, c.target, variant)
      ? connect(definition, node, exit, c.target, variant)
      : null;
  };
  const isValidConnection: IsValidConnection<FunnelFlowEdge> = (c) => wire(c) !== null;
  const onConnect = (c: Connection) => {
    const next = wire(c);
    if (next) onChange(next);
  };

  const [addingUnion, setAddingUnion] = useState(false);

  /** Screens, routers and splits open; a union or a group has nothing to edit. */
  const openScreen = (id: string | null | undefined) => {
    if (!onOpen || !id || !Object.hasOwn(definition.nodes, id)) return;
    const node = definition.nodes[id];
    if (!node || !(isScreenNode(node) || isRoutingNode(node))) return;
    onOpen(id);
  };

  /**
   * Adds a router or a split after the selected node (wired from its first open exit, as Add
   * screen does), selects it and opens it to set its rules or branches.
   */
  const addLogicNode = (node: FunnelNodeDef) => {
    const added = addNode(laidOut, node, selectedId === null ? {} : { after: selectedId });
    onChange(added.def);
    setPicked({ ids: [added.id], page: added.id });
    onSelect(added.id);
    setFocusNode(added.id);
    onOpen?.(added.id);
  };
  // React Flow's own Enter (on the node) selects; this runs after it, still seeing the selection
  // from before the key, so only a screen that was already selected opens.
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key !== "Enter" || !(event.target instanceof Element)) return;
    const node = event.target.closest(".react-flow__node");
    const id = node === event.target ? node.getAttribute("data-id") : null;
    if (id !== null && id === selectedId) openScreen(id);
  };

  const screensPicked = pickedIds.filter((id) => Object.hasOwn(definition.nodes, id));
  const groupPicked = () => {
    const grouped = groupNodes(laidOut, screensPicked);
    if (!grouped) return;
    onChange(grouped.def);
    // New groups start collapsed: the screens it holds give way to its node.
    setExpanded((was) => without(was, grouped.groupId));
    const node = groupNodeId(grouped.groupId);
    pick([node]);
    setFocusNode(node);
  };
  const actions: GroupActions = {
    expand(groupId) {
      setExpanded((was) => new Set([...was, groupId]));
      const first = Object.keys(definition.nodes).find((id) => groupOf(id) === groupId);
      if (first !== undefined) setFocusNode(first);
    },
    collapse(groupId) {
      setExpanded((was) => without(was, groupId));
      if (pickedIds.some((id) => groupOf(id) === groupId)) pick([]);
      setFocusNode(groupNodeId(groupId));
    },
    ungroup(groupId) {
      setExpanded((was) => without(was, groupId));
      onChange(ungroup(definition, groupId));
      const first = Object.keys(definition.nodes).find((id) => groupOf(id) === groupId);
      if (first !== undefined) setFocusNode(first);
    },
  };

  const board = useMemo(
    () => ({
      slug,
      // Block screens are drawn in the funnel's colours.
      theme: definition.theme,
      openStacks,
      toggleStack: (id: string) =>
        setOpenStacks((was) => (was.has(id) ? without(was, id) : new Set([...was, id]))),
    }),
    [slug, definition.theme, openStacks],
  );

  // Where a screen is drawn: its own card, else the node of the group it's collapsed in. Picking
  // a problem opens that group (the screen is selected), and the card is then drawn at the same
  // place the definition says.
  const positionOf = (id: string) => {
    const own = nodes.find((n) => n.id === id);
    if (own) return own;
    const at = laidOut.nodes[id]?.position;
    return at === undefined ? undefined : { position: at, measured: undefined };
  };

  // Library entries dragged in from the panel; anything else dragged over the board is refused.
  const [flowApi, setFlowApi] = useState<ReactFlowInstance<FunnelFlowNode, FunnelFlowEdge>>();
  const fromLibrary = (event: DragEvent) =>
    onDropScreen !== undefined && event.dataTransfer.types.includes(LIBRARY_DRAG_TYPE);
  const onDragOver = (event: DragEvent) => {
    if (!fromLibrary(event)) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = "copy";
  };
  const onDrop = (event: DragEvent) => {
    if (!fromLibrary(event) || !flowApi) return;
    event.preventDefault();
    const at = flowApi.screenToFlowPosition({ x: event.clientX, y: event.clientY });
    // The phone's top-left corner a little up and left of the pointer, as if held by its top.
    const position = { x: Math.round(at.x - THUMB_WIDTH / 2), y: Math.round(at.y - 24) };
    onDropScreen?.(event.dataTransfer.getData(LIBRARY_DRAG_TYPE), position);
  };

  return (
    <BoardContext value={board}>
      <InsightsContext value={insights}>
        <GroupActionsContext value={actions}>
          <ReactFlow<FunnelFlowNode, FunnelFlowEdge>
            aria-label="Funnel canvas"
            className="funnel-canvas"
            nodes={nodes}
            edges={edges}
            nodeTypes={NODE_TYPES}
            edgeTypes={EDGE_TYPES}
            onNodesChange={onNodesChange}
            onEdgesChange={onEdgesChange}
            onDelete={onDelete}
            onConnect={onConnect}
            isValidConnection={isValidConnection}
            onKeyDown={onKeyDown}
            onInit={setFlowApi}
            onDragOver={onDragOver}
            onDrop={onDrop}
            onNodeClick={(_, node) => {
              if (node.id === selectedId) openScreen(node.id);
            }}
            onNodeDoubleClick={(_, node) => openScreen(node.id)}
            // Shift + drag draws a selection box; Control or Command adds to the selection.
            selectionKeyCode="Shift"
            multiSelectionKeyCode={MULTI_SELECT_KEYS}
            deleteKeyCode={DELETE_KEYS}
            nodesFocusable
            edgesFocusable
            connectOnClick
            autoPanOnNodeFocus
            disableKeyboardA11y={false}
            fitView
            fitViewOptions={{ maxZoom: 1 }}
            minZoom={0.2}
            colorMode="light"
          >
            <Background variant={BackgroundVariant.Dots} gap={24} size={1.5} />
            <Controls showInteractive={false} />
            <MiniMap pannable zoomable ariaLabel="Funnel overview" />
            {/* Top right: the page floats the funnel's name and actions over the top left. */}
            <Panel position="top-right" className="flex flex-wrap items-start justify-end gap-2">
              {nodes.length > 0 && (
                <ProblemPanel problems={problems.list} onPick={onSelect} positionOf={positionOf} />
              )}
              {screensPicked.length > 1 && (
                <button
                  type="button"
                  className="btn btn-sm min-h-11 btn-primary shadow-soft-sm"
                  onClick={groupPicked}
                >
                  Group {screensPicked.length} screens
                </button>
              )}
              {nodes.length > 0 && (
                <button
                  type="button"
                  className="btn btn-sm min-h-11 btn-secondary shadow-soft-sm"
                  onClick={() => setAddingUnion(true)}
                >
                  Add union
                </button>
              )}
              {nodes.length > 0 && (
                <button
                  type="button"
                  className="btn btn-sm min-h-11 btn-secondary shadow-soft-sm"
                  onClick={() => addLogicNode(blankRouter())}
                >
                  <Icon name="route" className="size-4" />
                  Add router
                </button>
              )}
              {nodes.length > 0 && (
                <button
                  type="button"
                  className="btn btn-sm min-h-11 btn-secondary shadow-soft-sm"
                  onClick={() => addLogicNode(blankSplit())}
                >
                  <Icon name="percent" className="size-4" />
                  Add A/B split
                </button>
              )}
            </Panel>
            {nodes.length > 0 && (
              <Panel position="bottom-center">
                <WireLegend />
              </Panel>
            )}
            {nodes.length === 0 && (
              <Panel position="top-center">
                <p className="rounded-full bg-card px-4 py-2 text-sm text-muted shadow-soft-sm">
                  No screens yet.
                </p>
              </Panel>
            )}
          </ReactFlow>
          {/* Mounted only while open, so it starts from the funnel as it is then. */}
          {addingUnion && (
            <AddUnionDialog
              open
              onClose={() => setAddingUnion(false)}
              definition={laidOut}
              onAdd={({ def, id }) => {
                setAddingUnion(false);
                onChange(def);
                setPicked({ ids: [id], page: id });
                onSelect(id);
                setFocusNode(id);
              }}
            />
          )}
        </GroupActionsContext>
      </InsightsContext>
    </BoardContext>
  );
}

/** The Insights overlay's numbers (null while it's off). */
const InsightsContext = createContext<FunnelInsightsResponse | null>(null);

/** "120 visitors · 35% drop off" over a node, while Insights is on. */
function NodeInsights({ id }: { id: string }) {
  const insights = use(InsightsContext);
  if (!insights) return null;
  const { sessions, dropOff } = nodeStats(insights, id);
  return (
    <p className="pill w-fit bg-sky text-on-pastel">
      {sessions} {sessions === 1 ? "visitor" : "visitors"}
      {dropOff !== null && ` · ${dropOff} drop off`}
    </p>
  );
}

/**
 * Under a split while Insights is on: each branch's visitors, sign-ups and purchases, and the
 * share of its visitors who signed up and who bought.
 */
function SplitResults({
  id,
  branches,
}: {
  id: string;
  branches: readonly { id: string; label: string }[];
}) {
  const insights = use(InsightsContext);
  if (!insights) return null;
  return (
    <table className="w-full text-left text-xs">
      <caption className="sr-only">Results per branch</caption>
      <thead className="text-muted">
        <tr>
          <th scope="col" className="py-1 font-medium">
            Branch
          </th>
          <th scope="col" className="py-1 text-right font-medium">
            Visitors
          </th>
          <th scope="col" className="py-1 text-right font-medium">
            Sign-ups
          </th>
          <th scope="col" className="py-1 text-right font-medium">
            Bought
          </th>
        </tr>
      </thead>
      <tbody>
        {branches.map((branch) => {
          const { visitors, signups, purchases } = branchResult(insights, id, branch.id);
          return (
            <tr key={branch.id} className="border-t border-line">
              <th scope="row" className="max-w-20 truncate py-1 font-bold">
                {branch.label}
              </th>
              <td className="py-1 text-right">{visitors}</td>
              <td className="py-1 text-right">
                {signups} <span className="text-muted">({percent(signups, visitors)})</span>
              </td>
              <td className="py-1 text-right">
                {purchases} <span className="text-muted">({percent(purchases, visitors)})</span>
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

const MULTI_SELECT_KEYS = ["Meta", "Control"];

const without = (set: ReadonlySet<string>, item: string) =>
  new Set([...set].filter((x) => x !== item));

/** What a group's node and its expanded screens can do to it. */
type GroupActions = {
  expand: (groupId: string) => void;
  collapse: (groupId: string) => void;
  ungroup: (groupId: string) => void;
};
const GroupActionsContext = createContext<GroupActions | null>(null);

function useGroupActions(): GroupActions {
  const actions = use(GroupActionsContext);
  if (!actions) throw new Error("A group node must be drawn by FunnelCanvas");
  return actions;
}

const DELETE_KEYS = ["Delete", "Backspace"];

/** What every screen on the board needs from the canvas: the slug, and which stacks are open. */
const BoardContext = createContext<{
  slug: string;
  theme: FunnelTheme | undefined;
  openStacks: ReadonlySet<string>;
  toggleStack: (id: string) => void;
}>({ slug: "preview", theme: undefined, openStacks: new Set(), toggleStack: () => {} });

/** A union's inputs, as the definition holds them (none for anything else). */
function unionInputs(def: FunnelDefinitionV2, id: string) {
  const node = Object.hasOwn(def.nodes, id) ? def.nodes[id] : undefined;
  return node && isUnionNode(node) ? node.content.allOf : [];
}

/** "“Investors” on What's hard? is input 1 of a union": what a screen reader says for one. */
function conditionLabel(
  def: FunnelDefinitionV2,
  { union, input }: { union: string; input: number },
): string {
  const at = unionInputs(def, union)[input];
  const source = at && Object.hasOwn(def.nodes, at.node) ? def.nodes[at.node] : undefined;
  const option = source && exitsOptionLabel(source, at?.option ?? "");
  return `“${option ?? at?.option}” on ${source ? nodeTitle(source) : at?.node} is input ${input + 1} of a union`;
}

/** An option's text on a single or multiple choice. */
function exitsOptionLabel(node: FunnelDefinitionV2["nodes"][string], option: string) {
  if (!isSingleChoice(node) && !isMultiChoice(node)) return undefined;
  if (!Array.isArray(node.content.options)) return undefined;
  return node.content.options.find((o) => o.id === option)?.label;
}

/** Tells the two kinds of wire apart. */
function WireLegend() {
  return (
    <p className="flex gap-4 rounded-xl border border-line bg-card px-3 py-1.5 text-xs text-muted shadow-soft-sm">
      <span className="flex items-center gap-1.5">
        <span aria-hidden className="w-5 border-t-2 border-muted" />
        goes to
      </span>
      <span className="flex items-center gap-1.5">
        <span aria-hidden className="w-5 border-t-2 border-dashed border-chart-warn" />
        union input (all must be picked)
      </span>
    </p>
  );
}

/**
 * The nodes and edges with the problems on them. A collapsed group shows its screens' problems,
 * each naming its screen, and names the screen each of its exits leaves from.
 */
function withProblems(
  def: GraphEditorProps["definition"],
  flow: { nodes: FunnelFlowNode[]; edges: FunnelFlowEdge[] },
  problems: CanvasProblems,
): { nodes: FunnelFlowNode[]; edges: FunnelFlowEdge[] } {
  const title = (id: string) => {
    const node = Object.hasOwn(def.nodes, id) ? def.nodes[id] : undefined;
    return node ? nodeTitle(node) : id;
  };
  return {
    nodes: flow.nodes.map((node): FunnelFlowNode => {
      if (node.type === "screen") {
        return { ...node, data: { ...node.data, problems: problems.byNode.get(node.id) ?? [] } };
      }
      if (node.type === "router" || node.type === "split") {
        return { ...node, data: { ...node.data, problems: problems.byNode.get(node.id) ?? [] } };
      }
      if (node.type === "union") {
        const inputs = node.data.inputs.map((input) => ({ ...input, screen: title(input.node) }));
        return {
          ...node,
          data: { ...node.data, inputs, problems: problems.byNode.get(node.id) ?? [] },
        };
      }
      const marks = node.data.members.flatMap((id) =>
        (problems.byNode.get(id) ?? []).map((m) => ({
          ...m,
          message: `${title(id)}: ${m.message}`,
        })),
      );
      const exits = node.data.exits.map((exit) => {
        const from = splitGroupHandle(exit.id)?.from;
        return from === undefined ? exit : { ...exit, label: `${title(from)}: ${exit.label}` };
      });
      const titles = node.data.members.map(title);
      return { ...node, data: { ...node.data, exits, titles, problems: marks } };
    }),
    edges: flow.edges.map((edge) => {
      const marks = problems.byEdge.get(edge.id);
      return marks && edge.data ? { ...edge, data: { ...edge.data, problems: marks } } : edge;
    }),
  };
}

/** `has-problem`, plus `is-blocking` when it stops a save or a publish (red, not dashed). */
function problemClass(marks: readonly FlowProblem[]): string | undefined {
  if (marks.length === 0) return undefined;
  return marks.some((m) => m.blocks !== null) ? "has-problem is-blocking" : "has-problem";
}

/** Whether to skip animation: asked for by the system, or nothing to ask (tests). */
function prefersReducedMotion(): boolean {
  return typeof window.matchMedia !== "function"
    ? true
    : window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/** A typical node's size (caption and phone), for centring one not measured yet. */
const CARD_SIZE = { width: THUMB_WIDTH, height: THUMB_HEIGHT + 32 };
/** A problem tip's size, on an edge. */
const TIP_SIZE = { width: 240, height: 160 };

/**
 * "N problems": a button that opens the list of everything to fix. Picking a problem about a
 * screen selects that screen and centres the canvas on it; focus stays in the list.
 */
function ProblemPanel({
  problems,
  onPick,
  positionOf,
}: {
  problems: readonly CanvasProblem[];
  onPick: (id: string) => void;
  /** Where a screen is drawn: its card, or its collapsed group's node (which picking opens). */
  positionOf: (id: string) => Pick<FunnelFlowNode, "position" | "measured"> | undefined;
}) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const { setCenter, getZoom } = useReactFlow<FunnelFlowNode, FunnelFlowEdge>();
  if (problems.length === 0) {
    return <p className="pill bg-sage text-on-pastel shadow-soft-sm">No problems</p>;
  }
  const blocking = problems.some((p) => p.blocks !== null);
  const centre = (nodeId: string) => {
    const node = positionOf(nodeId);
    if (!node) return;
    const width = node.measured?.width ?? CARD_SIZE.width;
    const height = node.measured?.height ?? CARD_SIZE.height;
    void setCenter(node.position.x + width / 2, node.position.y + height / 2, {
      zoom: Math.max(getZoom(), 0.8),
      duration: prefersReducedMotion() ? 0 : 300,
    });
  };
  return (
    <div className="flex w-80 flex-col items-end gap-2">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen((was) => !was)}
        className={`btn btn-sm min-h-11 w-fit shadow-soft-sm ${blocking ? "btn-primary" : "btn-secondary"}`}
      >
        {problems.length} {problems.length === 1 ? "problem" : "problems"}
      </button>
      {open && (
        <ul
          id={id}
          aria-label="Problems"
          className="flex max-h-[50vh] flex-col gap-1 overflow-y-auto rounded-2xl border border-line bg-card p-2 shadow-soft-sm"
        >
          {problems.map((problem) => (
            <li key={problem.key}>
              <button
                type="button"
                disabled={problem.nodeId === undefined}
                onClick={() => {
                  if (problem.nodeId === undefined) return;
                  onPick(problem.nodeId);
                  centre(problem.nodeId);
                }}
                className="flex min-h-11 w-full flex-col items-start gap-0.5 rounded-xl px-3 py-2 text-left text-sm hover:bg-card-2 disabled:cursor-default disabled:hover:bg-transparent"
              >
                <span
                  className={`text-xs font-bold ${problem.blocks === null ? "text-muted" : "text-danger"}`}
                >
                  {blocksWord(problem.blocks)}
                </span>
                <span className="break-words text-ink">{problem.message}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** The reasons a node or edge is marked, shown on hover, focus or selection (funnel-canvas.css). */
function ProblemTip({ marks }: { marks: readonly FlowProblem[] }) {
  return (
    <div
      role="tooltip"
      className="funnel-problem-tip flex w-60 flex-col gap-1 rounded-xl border border-line bg-card p-2 text-xs text-ink shadow-soft-sm"
    >
      {marks.map((mark) => (
        <p key={mark.message}>
          <span className={`font-bold ${mark.blocks === null ? "text-muted" : "text-danger"}`}>
            {blocksWord(mark.blocks)}:
          </span>{" "}
          {mark.message}
        </p>
      ))}
    </div>
  );
}

/**
 * An edge as React Flow draws it by default, plus the tip for its problems and, while Insights is
 * on, how many visitors took it and their share of those who reached the node it leaves.
 */
function FunnelEdge(props: EdgeProps<FunnelFlowEdge>) {
  const [path, labelX, labelY] = getBezierPath(props);
  const marks = props.data?.problems ?? [];
  const insights = use(InsightsContext);
  const wire = props.data && !props.data.condition ? props.data : undefined;
  const taken = insights && wire ? edgeStats(insights, wire.from, wire.exit) : undefined;
  return (
    <>
      {taken && (
        <EdgeLabelRenderer>
          <span
            className="pill nodrag nopan absolute bg-card text-ink shadow-soft-sm"
            style={{ transform: `translate(-50%, -50%) translate(${labelX}px, ${labelY}px)` }}
          >
            {taken.sessions} · {taken.share}
          </span>
        </EdgeLabelRenderer>
      )}
      <BaseEdge
        id={props.id}
        path={path}
        markerEnd={props.markerEnd}
        interactionWidth={props.interactionWidth}
      />
      {marks.length > 0 && (
        // Tips are HTML (wrapping text on a card), so they sit in a foreignObject on the edge.
        <foreignObject
          x={labelX - TIP_SIZE.width / 2}
          y={labelY + 8}
          width={TIP_SIZE.width}
          height={TIP_SIZE.height}
          className="funnel-edge-tip"
        >
          <ProblemTip marks={marks} />
        </foreignObject>
      )}
    </>
  );
}

/** What's picked on the canvas's nodes, with the sizes React Flow measured last time. */
function withSelection(
  next: FunnelFlowNode[],
  picked: readonly string[],
  previous: FunnelFlowNode[],
): FunnelFlowNode[] {
  const measured = new Map(previous.map((node) => [node.id, node.measured]));
  return next.map((node) => ({
    ...node,
    selected: picked.includes(node.id),
    measured: measured.get(node.id),
    // A group is ungrouped with its button: Delete would remove every screen in it.
    deletable: node.type !== "branchGroup",
    ariaLabel:
      node.type === "screen"
        ? cardLabel(node)
        : node.type === "union"
          ? unionLabel(node)
          : node.type === "router" || node.type === "split"
            ? routerLabel(node)
            : groupLabel(node),
  }));
}

/** "Conditional: 2 paths, 3 screens: What's hard?, Pitches, Interviews, start". */
function groupLabel(node: GroupFlowNode): string {
  const { paths, isStart, problems = [] } = node.data;
  const name = `${pathsText(paths)}, ${membersText(node)}${isStart ? ", start" : ""}`;
  return problems.length > 0 ? `${name}. ${marksText(problems)}` : name;
}

const pathsText = (paths: number) => `Conditional: ${paths} ${paths === 1 ? "path" : "paths"}`;

/** "3 screens: What's hard?, Pitches, Interviews", from the titles the exits don't carry. */
function membersText(node: GroupFlowNode): string {
  const titles = node.data.titles ?? node.data.members;
  return `${titles.length} ${titles.length === 1 ? "screen" : "screens"}: ${titles.join(", ")}`;
}

/** "Union: all of Investors (What's hard?), Calls (Where?)". */
function unionLabel(node: UnionFlowNode): string {
  const { inputs, problems = [] } = node.data;
  const all = inputs.map((i) => `${i.label} (${i.screen ?? i.node})`).join(", ");
  const name = `Union: all of ${all}`;
  return problems.length > 0 ? `${name}. ${marksText(problems)}` : name;
}

/** "Router: Pitching, Else, start" or "A/B split: Weekly · 50%, Monthly · 50%". */
function routerLabel(node: RouterFlowNode | SplitFlowNode): string {
  const { exits, isStart, problems = [] } = node.data;
  const kind = node.type === "split" ? "A/B split" : "Router";
  const name = `${kind}: ${exits.map((e) => e.label).join(", ")}${isStart ? ", start" : ""}`;
  return problems.length > 0 ? `${name}. ${marksText(problems)}` : name;
}

function cardLabel(node: ScreenFlowNode): string {
  const { node: screen, isStart, problems = [] } = node.data;
  const kind = TEMPLATE_INFO[screen.template].name;
  const name = `${nodeTitle(screen)}, ${kind}${isStart ? ", start" : ""}`;
  return problems.length > 0 ? `${name}. ${marksText(problems)}` : name;
}

/** "“Investors” on What's hard? leads to Pitches": what a screen reader says for an edge. */
function edgeLabel(def: GraphEditorProps["definition"], edge: FunnelFlowEdge): string {
  const from =
    edge.data && Object.hasOwn(def.nodes, edge.data.from) ? def.nodes[edge.data.from] : undefined;
  // Named for the screen it really leads to, also when that's inside a collapsed group.
  const toId =
    def.edges.find((e) => e.from === edge.data?.from && e.exit === edge.data.exit)?.to ??
    edge.target;
  const to = Object.hasOwn(def.nodes, toId) ? def.nodes[toId] : undefined;
  const exit = from && exitsOf(from).find((e) => e.id === edge.data?.exit);
  return `“${exit?.label ?? edge.data?.exit}” on ${from ? nodeTitle(from) : edge.source} leads to ${to ? nodeTitle(to) : edge.target}`;
}

/**
 * Enter or Space on a handle clicks it: React Flow connects on two clicks (an exit, then a
 * screen), so the keyboard gets the same way to connect as the mouse. The node underneath
 * would select itself on Enter too, so the key stops here.
 */
function clickOnKey(event: KeyboardEvent<HTMLDivElement>) {
  if (event.key !== "Enter" && event.key !== " ") return;
  event.preventDefault();
  event.stopPropagation();
  event.currentTarget.click();
}

/** Red for a problem that blocks, dashed for a suggestion; a ring when selected. */
function cardBorder(problems: readonly FlowProblem[], selected: boolean): string {
  const ring = selected ? "ring-2 ring-ink" : "";
  if (problems.some((p) => p.blocks !== null)) return `border-danger ${ring}`;
  if (problems.length > 0) return `border-dashed border-ink ${ring}`;
  return selected ? `border-ink ${ring}` : "border-line";
}

/** Around a phone: red for a problem that blocks, dashed for a suggestion; a ring when selected. */
function phoneMarks(problems: readonly FlowProblem[], selected: boolean): string {
  const ring = selected ? "ring-[3px] ring-brand ring-offset-4 ring-offset-page" : "";
  if (problems.some((p) => p.blocks !== null)) {
    return `outline-2 outline-offset-2 outline-danger ${ring}`;
  }
  if (problems.length > 0) return `outline-2 outline-offset-2 outline-dashed outline-ink ${ring}`;
  return ring;
}

/** "2 problems" on a card; the reasons are in its name and its tip. */
function ProblemBadge({
  problems,
  className = "",
}: {
  problems: readonly FlowProblem[];
  className?: string;
}) {
  if (problems.length === 0) return null;
  const blocking = problems.some((p) => p.blocks !== null);
  return (
    <span
      className={`pill w-fit text-on-pastel ${blocking ? "bg-rose" : "bg-butter"} ${className}`}
    >
      {problems.length} {problems.length === 1 ? "problem" : "problems"}
    </span>
  );
}

/** Where a node's own handles sit, down from its top, in px: one per option, and Continue. */
type HandleSpots = { options: number[]; next: number };

/** The caption's height above the phone (`min-h-6` and the gap), before anything is measured. */
const CAPTION_HEIGHT = 30;
/** Handles stay this far inside the phone's top and bottom. */
const SPOT_INSET = 12;
/** The target handle's place: by the top of the phone, where the screen's heading is. */
const TARGET_TOP = CAPTION_HEIGHT + 40;

/** Spots before the phone is measured (and in tests, which have no layout). */
function guessedSpots(options: number): HandleSpots {
  const bottom = CAPTION_HEIGHT + THUMB_HEIGHT - SPOT_INSET;
  return {
    options: Array.from({ length: options }, (_, i) =>
      Math.min(bottom, CAPTION_HEIGHT + THUMB_HEIGHT * 0.5 + i * 26),
    ),
    next: bottom - 8,
  };
}

/**
 * Where each option and Continue sits in the drawn screen, so their wire handles line up with
 * them: the template's own option buttons (`.funnel-option`, in order) and its last primary
 * button, measured once per version of the screen. Zoom doesn't matter: a length on screen is
 * divided by the zoom (the node's drawn height over its layout height). What's scrolled out of
 * the phone is pinned to its bottom.
 */
function useHandleSpots(
  id: string,
  root: RefObject<HTMLDivElement | null>,
  node: FunnelScreenNodeDef,
  variantId: string | undefined,
  options: number,
  /** Anything else that moves the phone (a stack opening). */
  layout: unknown,
): HandleSpots {
  const [measured, setMeasured] = useState<HandleSpots>();
  const updateNodeInternals = useUpdateNodeInternals();
  useLayoutEffect(() => {
    const el = root.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const measure = () => {
      // The phone the screen's own handles belong to (a stack's default).
      const phone = el.querySelector<HTMLElement>("[data-source-phone] [data-thumb]");
      const box = el.getBoundingClientRect();
      if (!phone || box.height <= 0 || el.offsetHeight <= 0) return;
      const scale = el.offsetHeight / box.height;
      const middle = (r: DOMRect) => (r.top + r.height / 2 - box.top) * scale;
      const frame = phone.getBoundingClientRect();
      const top = (frame.top - box.top) * scale + SPOT_INSET;
      const bottom = (frame.bottom - box.top) * scale - SPOT_INSET;
      const inPhone = (y: number) => Math.round(Math.min(bottom, Math.max(top, y)));
      const buttons = phone.querySelectorAll("button.btn-primary");
      const last = buttons[buttons.length - 1];
      setMeasured({
        options: [...phone.querySelectorAll(".funnel-option")].map((option) =>
          inPhone(middle(option.getBoundingClientRect())),
        ),
        next: last ? inPhone(middle(last.getBoundingClientRect())) : Math.round(bottom),
      });
    };
    // Called once when observing starts, and again if the node's layout changes (fonts load).
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
    // The screen as drawn: measured again when it (or the variation shown) changes.
  }, [root, node, variantId, layout]);
  // React Flow caches where handles are: tell it they moved.
  useEffect(() => {
    if (measured) updateNodeInternals(id);
  }, [id, measured, updateNodeInternals]);
  const guessed = guessedSpots(options);
  if (!measured) return guessed;
  return {
    options: guessed.options.map((y, i) => measured.options[i] ?? y),
    next: measured.next,
  };
}

/** An open stack's own target handle: beside its "N variations" row. */
const STACK_TARGET_TOP = 44;

/** How far each phone behind a collapsed stack's top one is offset, down and right. */
const STACK_OFFSET = 8;

/**
 * One screen on the board: a caption (what kind of screen, the start, the app fields it fills),
 * then the screen itself as a small phone (ScreenThumb). A handle on the left takes wires in; on
 * the right, each option and Continue has its own handle, beside where it's drawn. Exits that
 * aren't on the screen (a multiple choice's routing rules, Else) are listed under it.
 *
 * A screen with variations is a stack. Collapsed: its default on top of the others, a count and
 * **Expand**; wires into any variation end at the stack. Expanded: the variations in a column,
 * each labelled (the default tagged) with its own target handle. Either way the screen's own
 * handles (options, Continue) are on its default, and its left handle takes wires that let
 * `pickVariant` choose.
 */
const ScreenCard = memo(function ScreenCard({ id, data, selected }: NodeProps<ScreenFlowNode>) {
  const { node, exits, options, variants, isStart, problems = [] } = data;
  const { slug, theme, openStacks, toggleStack } = use(BoardContext);
  const root = useRef<HTMLDivElement>(null);
  const stacked = variants.length > 0;
  const open = stacked && openStacks.has(id);
  const shownVariant = variants.find((v) => v.isDefault)?.id;
  const spots = useHandleSpots(id, root, node, shownVariant, options.length, open);
  const info = TEMPLATE_INFO[node.template];
  const title = nodeTitle(node);
  const fields = savedFields(node);
  const optionIds = new Set(options.map((o) => o.id));
  const next = exits.find((exit) => exit.id === NEXT_EXIT);
  const listed = exits.filter((exit) => exit.id !== NEXT_EXIT && !optionIds.has(exit.id));
  const behind = stacked && !open ? Math.min(variants.length - 1, 2) : 0;
  const marks = `relative rounded-[22px] ${phoneMarks(problems, selected)}`;
  return (
    <div
      ref={root}
      className="relative flex flex-col gap-1.5 text-ink"
      style={{ width: THUMB_WIDTH + behind * STACK_OFFSET }}
    >
      {problems.length > 0 && <ProblemTip marks={problems} />}
      <div className="flex min-h-6 flex-wrap items-center gap-1 text-xs">
        <span className="min-w-0 truncate font-bold text-muted">{info.name}</span>
        {isStart && <span className="pill bg-ink text-card">Start</span>}
        <NodeInsights id={id} />
        {fields.map((field) => (
          <span key={field} className="pill bg-sage text-on-pastel">
            → {FIELD_NAMES[field]}
          </span>
        ))}
      </div>
      {/* The left handle comes first: a wire with no handle of its own ends at the first one. */}
      <Handle
        type="target"
        position={Position.Left}
        // An open stack's variations have their own: this one sits by its header.
        style={{ top: open ? STACK_TARGET_TOP : TARGET_TOP }}
        role="button"
        tabIndex={0}
        aria-label={`Connect to “${title}”`}
        onKeyDown={clickOnKey}
      />
      {stacked && (
        <div className="flex items-center justify-between gap-2 text-xs">
          <span className="font-bold text-muted">
            {variants.length} {variants.length === 1 ? "variation" : "variations"}
          </span>
          <button
            type="button"
            aria-expanded={open}
            onClick={() => toggleStack(id)}
            onKeyDown={(event) => event.stopPropagation()}
            className="nodrag btn btn-sm min-h-8 btn-secondary px-3 text-xs"
          >
            {open ? "Collapse" : "Expand"}
          </button>
        </div>
      )}
      {open ? (
        <ol className="flex flex-col gap-4">
          {variants.map((variant) => (
            <li key={variant.id} className="flex flex-col gap-1">
              <p className="flex items-center gap-1.5 text-xs">
                <span className="font-bold break-all">{variant.id}</span>
                {variant.isDefault && <span className="pill bg-lav text-on-pastel">Default</span>}
              </p>
              <div className={marks} {...(variant.isDefault ? { "data-source-phone": "" } : {})}>
                <Handle
                  type="target"
                  id={variant.handle}
                  position={Position.Left}
                  style={{ top: 40 }}
                  role="button"
                  tabIndex={0}
                  aria-label={`Connect to variation “${variant.id}”`}
                  onKeyDown={clickOnKey}
                />
                <ScreenThumb slug={slug} id={id} node={node} variantId={variant.id} theme={theme} />
              </div>
            </li>
          ))}
        </ol>
      ) : (
        <div className="relative">
          {/* The variations behind the default: plain phone shapes, not drawn screens. */}
          {Array.from({ length: behind }, (_, i) => (
            <div
              key={i}
              aria-hidden
              className="absolute rounded-[22px] border border-line-2 bg-ink/80 shadow-soft-sm"
              style={{
                top: (behind - i) * STACK_OFFSET,
                left: (behind - i) * STACK_OFFSET,
                width: THUMB_WIDTH,
                height: THUMB_HEIGHT,
              }}
            />
          ))}
          <div data-source-phone className={marks}>
            <ScreenThumb slug={slug} id={id} node={node} variantId={shownVariant} theme={theme} />
            <ProblemBadge problems={problems} className="absolute -top-2 -right-2 shadow-soft-sm" />
            {stacked && (
              <span
                aria-hidden
                className="pill absolute -bottom-2 -left-2 bg-brand text-card shadow-soft-sm"
              >
                {variants.length}
              </span>
            )}
          </div>
        </div>
      )}
      {open && <ProblemBadge problems={problems} />}
      {data.groupId !== undefined && <InGroup groupId={data.groupId} />}
      {listed.length > 0 && <Exits exits={listed} />}
      {options.map((option, i) => (
        <Handle
          key={option.id}
          type="source"
          id={option.handle}
          position={Position.Right}
          style={{ top: spots.options[i] }}
          role="button"
          tabIndex={0}
          aria-label={`Connect option “${option.label}”`}
          onKeyDown={clickOnKey}
        />
      ))}
      {next && (
        <Handle
          type="source"
          id={NEXT_EXIT}
          position={Position.Right}
          style={{ top: spots.next }}
          role="button"
          tabIndex={0}
          aria-label={`Connect exit “${next.label}”`}
          onKeyDown={clickOnKey}
        />
      )}
    </div>
  );
});

/**
 * A union: "Union · all of" and the options it combines, each with the handle its condition wire
 * ends at, a spare handle to wire one more option in, and "Then show", its exit, wired to the
 * screen or variation it picks.
 */
const UnionCard = memo(function UnionCard({ data, selected }: NodeProps<UnionFlowNode>) {
  const { inputs, problems = [] } = data;
  const blocking = problems.some((p) => p.blocks !== null);
  const border = blocking
    ? "border-danger"
    : problems.length > 0
      ? "border-dashed border-ink"
      : "border-chart-warn";
  return (
    <div
      className={`relative flex w-48 flex-col gap-2 rounded-2xl border-2 bg-card p-3 text-ink shadow-soft-sm ${border} ${selected ? "ring-[3px] ring-brand ring-offset-2 ring-offset-page" : ""}`}
    >
      {problems.length > 0 && <ProblemTip marks={problems} />}
      <p className="text-xs font-extrabold tracking-wide uppercase">Union · all of</p>
      <ProblemBadge problems={problems} />
      <ul className="flex flex-col gap-1.5">
        {inputs.map((input, i) => (
          <li
            key={input.handle}
            className="relative flex flex-col rounded-lg bg-card-2 px-2 py-1.5"
          >
            <Handle
              type="target"
              id={input.handle}
              position={Position.Left}
              className="funnel-condition-handle"
              role="button"
              tabIndex={0}
              aria-label={`Input ${i + 1} of the union: “${input.label}”`}
              onKeyDown={clickOnKey}
            />
            <span className="text-xs font-bold break-words">{input.label}</span>
            <span className="text-xs break-words text-muted">{input.screen ?? input.node}</span>
          </li>
        ))}
        {inputs.length < UNION_INPUTS_MAX && (
          <li className="relative rounded-lg border border-dashed border-line-2 px-2 py-1.5 text-xs text-muted">
            <Handle
              type="target"
              id={unionInputHandleId(inputs.length)}
              position={Position.Left}
              className="funnel-condition-handle"
              role="button"
              tabIndex={0}
              aria-label="Add an input to the union"
              onKeyDown={clickOnKey}
            />
            Wire another option here
          </li>
        )}
      </ul>
      <div className="relative -mr-3 flex min-h-6 items-center justify-end pr-5 text-xs font-medium text-muted">
        Then show
        <Handle
          type="source"
          id={UNION_EXIT}
          position={Position.Right}
          role="button"
          tabIndex={0}
          aria-label="Connect exit “Then show”"
          onKeyDown={clickOnKey}
        />
      </div>
    </div>
  );
});

/**
 * A router or a split: no screen, so a card listing its exits, each with its own handle. A
 * router's are its rules in order, then Else (visitors leave through the first rule that holds);
 * a split's are its branches with their share of visitors.
 */
function LogicCard({
  id,
  data,
  selected,
  icon,
  title,
  connectLabel,
}: {
  id: string;
  data: RouterFlowNode["data"];
  selected: boolean;
  icon: "route" | "percent";
  title: string;
  connectLabel: string;
}) {
  const { exits, isStart, problems = [] } = data;
  return (
    <div
      className={`relative flex w-56 flex-col gap-2 rounded-2xl border-2 bg-card p-3 text-ink shadow-soft-sm ${cardBorder(problems, selected)}`}
    >
      {problems.length > 0 && <ProblemTip marks={problems} />}
      <Handle
        type="target"
        position={Position.Left}
        role="button"
        tabIndex={0}
        aria-label={connectLabel}
        onKeyDown={clickOnKey}
      />
      <div className="flex items-center gap-2">
        <span className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-lav text-on-pastel">
          <Icon name={icon} className="size-4" />
        </span>
        <span className="min-w-0 flex-1 text-xs font-extrabold tracking-wide uppercase">
          {title}
        </span>
        {isStart && <span className="pill bg-ink text-card">Start</span>}
      </div>
      <ProblemBadge problems={problems} />
      <NodeInsights id={id} />
      {isSplitNode(data.node) && (
        <SplitResults
          id={id}
          branches={data.node.content.branches.map((b) => ({ id: b.id, label: b.label }))}
        />
      )}
      <Exits exits={exits} className="-mr-3" />
    </div>
  );
}

const RouterCard = memo(function RouterCard({ id, data, selected }: NodeProps<RouterFlowNode>) {
  return (
    <LogicCard
      id={id}
      data={data}
      selected={selected}
      icon="route"
      title="Router · first match"
      connectLabel="Connect to the router"
    />
  );
});

const SplitCard = memo(function SplitCard({ id, data, selected }: NodeProps<SplitFlowNode>) {
  return (
    <LogicCard
      id={id}
      data={data}
      selected={selected}
      icon="percent"
      title="A/B split"
      connectLabel="Connect to the A/B split"
    />
  );
});

/** A handle per exit, labelled; "Ends the funnel" when there are none. */
function Exits({
  exits,
  className = "",
}: {
  exits: readonly { id: string; label: string }[];
  className?: string;
}) {
  if (exits.length === 0) return <p className="text-xs text-muted">Ends the funnel</p>;
  return (
    <ul className={`flex flex-col gap-1 border-t border-line pt-2 ${className}`}>
      {exits.map((exit) => (
        <li key={exit.id} className="relative flex min-h-6 items-center justify-end pr-3">
          <span className="truncate text-xs font-medium text-muted">{exit.label}</span>
          <Handle
            type="source"
            id={exit.id}
            position={Position.Right}
            role="button"
            tabIndex={0}
            aria-label={`Connect exit “${exit.label}”`}
            onKeyDown={clickOnKey}
          />
        </li>
      ))}
    </ul>
  );
}

/**
 * Buttons on a card. They're the card's own controls, so a press neither drags the card (`nodrag`)
 * nor reaches the card's Enter, which would select it.
 */
function CardButton({ onClick, children }: { onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      onKeyDown={(event) => event.stopPropagation()}
      className="nodrag btn btn-sm min-h-11 flex-1 btn-secondary"
    >
      {children}
    </button>
  );
}

/** On a screen of an expanded group: which group, and Collapse. */
function InGroup({ groupId }: { groupId: string }) {
  const { collapse } = useGroupActions();
  return (
    <div className="flex items-center gap-2 rounded-xl bg-card-2 p-1 pl-2">
      <span className="min-w-0 flex-1 truncate text-xs font-medium text-muted">In a group</span>
      <CardButton onClick={() => collapse(groupId)}>Collapse</CardButton>
    </div>
  );
}

/** A collapsed group: how many paths run through it, its screens, and its ways out. */
function GroupCard({ data, selected }: NodeProps<GroupFlowNode>) {
  const { groupId, paths, isStart, exits, problems = [] } = data;
  const { expand, ungroup: ungroupIt } = useGroupActions();
  const node = { data } as GroupFlowNode;
  return (
    <div
      className={`relative flex w-60 flex-col gap-2 rounded-2xl border-2 bg-card-2 p-3 text-ink shadow-soft-sm ${cardBorder(
        problems,
        selected,
      )}`}
    >
      {problems.length > 0 && <ProblemTip marks={problems} />}
      {/* Edges into the group end here; nothing new can connect to it. */}
      <Handle type="target" position={Position.Left} isConnectable={false} />
      <div className="flex items-center gap-2">
        <span className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-sky text-on-pastel">
          <Icon name="listCheck" className="size-4" />
        </span>
        <span className="min-w-0 flex-1 truncate text-xs font-medium text-muted">Group</span>
        {isStart && <span className="pill bg-ink text-card">Start</span>}
      </div>
      <ProblemBadge problems={problems} />
      <p className="text-sm leading-snug font-bold">{pathsText(paths)}</p>
      <p className="line-clamp-2 text-xs break-words text-muted">{membersText(node)}</p>
      <div className="flex gap-2">
        <CardButton onClick={() => expand(groupId)}>Expand</CardButton>
        <CardButton onClick={() => ungroupIt(groupId)}>Ungroup</CardButton>
      </div>
      <Exits exits={exits} className="-mr-3" />
    </div>
  );
}

/** Module-level so React Flow sees the same object every render. */
const NODE_TYPES = {
  screen: ScreenCard,
  branchGroup: GroupCard,
  union: UnionCard,
  router: RouterCard,
  split: SplitCard,
};
const EDGE_TYPES = { funnel: FunnelEdge };
