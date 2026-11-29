"use client";

import {
  Background,
  BackgroundVariant,
  BaseEdge,
  Controls,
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
  useUpdateNodeInternals,
} from "@xyflow/react";
import { NEXT_EXIT, type FunnelScreenNodeDef } from "@speakup/shared";
import "@xyflow/react/dist/style.css";
import "./funnel-canvas.css";
import type { KeyboardEvent, ReactNode, RefObject } from "react";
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
import type { GraphEditorProps } from "./editor-props";
import {
  applyPositions,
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
  splitGroupHandle,
  toFlow,
  ungroup,
  withLayout,
  type FlowProblem,
  type FunnelFlowEdge,
  type FunnelFlowNode,
  type GroupFlowNode,
  type ScreenFlowNode,
} from "./model";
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
}: GraphEditorProps & {
  /** The funnel's slug, for the screens drawn on the board (their links and sample session). */
  slug?: string;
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
      const label = edgeLabel(laidOut, edge);
      const exit = edge.data?.condition ? undefined : edge.data?.exit;
      const fromOption = exit !== undefined && optionsOn.get(edge.source)?.has(exit) === true;
      return {
        ...edge,
        ...(fromOption ? { sourceHandle: optionHandleId(exit) } : {}),
        type: "funnel",
        selected: edge.id === selectedEdge,
        className: problemClass(marks),
        ariaLabel: marks.length > 0 ? `${label}. ${marksText(marks)}` : label,
      };
    });
  }, [flow, laidOut, selectedEdge]);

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
    for (const node of gone) next = removeNode(next, node.id);
    for (const edge of cut) if (edge.data) next = disconnect(next, edge.data.from, edge.data.exit);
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
  // An option's handle wires that answer (connectOption turns routing by answer on if needed).
  const isValidConnection: IsValidConnection<FunnelFlowEdge> = (c) => {
    const handle = parseHandle(c.sourceHandle);
    if (handle?.kind === "option") {
      return canConnectOption(definition, c.source, handle.optionId, c.target);
    }
    const { from, exit } = exitOf(c);
    return canConnect(definition, from, exit, c.target);
  };
  const onConnect = (c: Connection) => {
    if (!isValidConnection(c)) return;
    const handle = parseHandle(c.sourceHandle);
    if (handle?.kind === "option") {
      onChange(connectOption(definition, c.source, handle.optionId, c.target));
      return;
    }
    const { from, exit } = exitOf(c);
    onChange(connect(definition, from, exit, c.target));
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

  const board = useMemo(() => ({ slug }), [slug]);

  // Where a screen is drawn: its own card, else the node of the group it's collapsed in. Picking
  // a problem opens that group (the screen is selected), and the card is then drawn at the same
  // place the definition says.
  const positionOf = (id: string) => {
    const own = nodes.find((n) => n.id === id);
    if (own) return own;
    const at = laidOut.nodes[id]?.position;
    return at === undefined ? undefined : { position: at, measured: undefined };
  };

  return (
    <BoardContext value={board}>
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
          {nodes.length > 0 && (
            <Panel position="top-left">
              <ProblemPanel problems={problems.list} onPick={onSelect} positionOf={positionOf} />
            </Panel>
          )}
          {screensPicked.length > 1 && (
            <Panel position="top-right">
              <button
                type="button"
                className="btn btn-sm min-h-11 btn-primary shadow-soft-sm"
                onClick={groupPicked}
              >
                Group {screensPicked.length} screens
              </button>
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
      </GroupActionsContext>
    </BoardContext>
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

/** What every screen on the board needs from the page. */
const BoardContext = createContext({ slug: "preview" });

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
      if (node.type === "union") {
        return { ...node, data: { ...node.data, problems: problems.byNode.get(node.id) ?? [] } };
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
    <div className="flex w-80 flex-col gap-2">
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

/** An edge as React Flow draws it by default, plus the tip for its problems. */
function FunnelEdge(props: EdgeProps<FunnelFlowEdge>) {
  const [path, labelX, labelY] = getBezierPath(props);
  const marks = props.data?.problems ?? [];
  return (
    <>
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
          ? TEMPLATE_INFO.union.name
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
): HandleSpots {
  const [measured, setMeasured] = useState<HandleSpots>();
  const updateNodeInternals = useUpdateNodeInternals();
  useLayoutEffect(() => {
    const el = root.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const measure = () => {
      const phone = el.querySelector<HTMLElement>("[data-thumb]");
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
  }, [root, node, variantId]);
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

/**
 * One screen on the board: a caption (what kind of screen, the start, the app fields it fills),
 * then the screen itself as a small phone (ScreenThumb). A handle on the left takes wires in; on
 * the right, each option and Continue has its own handle, beside where it's drawn. Exits that
 * aren't on the screen (a multiple choice's routing rules, Else) are listed under it.
 */
const ScreenCard = memo(function ScreenCard({ id, data, selected }: NodeProps<ScreenFlowNode>) {
  const { node, exits, options, isStart, problems = [] } = data;
  const { slug } = use(BoardContext);
  const root = useRef<HTMLDivElement>(null);
  const shownVariant = node.variants?.find((v) => v.default)?.id;
  const spots = useHandleSpots(id, root, node, shownVariant, options.length);
  const info = TEMPLATE_INFO[node.template];
  const title = nodeTitle(node);
  const fields = savedFields(node);
  const variants = node.variants?.length ?? 0;
  const optionIds = new Set(options.map((o) => o.id));
  const next = exits.find((exit) => exit.id === NEXT_EXIT);
  const listed = exits.filter((exit) => exit.id !== NEXT_EXIT && !optionIds.has(exit.id));
  return (
    <div
      ref={root}
      className="relative flex flex-col gap-1.5 text-ink"
      style={{ width: THUMB_WIDTH }}
    >
      {problems.length > 0 && <ProblemTip marks={problems} />}
      <div className="flex min-h-6 flex-wrap items-center gap-1 text-xs">
        <span className="min-w-0 truncate font-bold text-muted">{info.name}</span>
        {isStart && <span className="pill bg-ink text-card">Start</span>}
        {fields.map((field) => (
          <span key={field} className="pill bg-sage text-on-pastel">
            → {FIELD_NAMES[field]}
          </span>
        ))}
        {variants > 0 && (
          <span className="pill bg-butter text-on-pastel">
            {variants} {variants === 1 ? "variant" : "variants"}
          </span>
        )}
      </div>
      <div className={`relative rounded-[22px] ${phoneMarks(problems, selected)}`}>
        <ScreenThumb slug={slug} id={id} node={node} variantId={shownVariant} />
        <ProblemBadge problems={problems} className="absolute -top-2 -right-2 shadow-soft-sm" />
      </div>
      {data.groupId !== undefined && <InGroup groupId={data.groupId} />}
      {listed.length > 0 && <Exits exits={listed} />}
      <Handle
        type="target"
        position={Position.Left}
        style={{ top: TARGET_TOP }}
        role="button"
        tabIndex={0}
        aria-label={`Connect to “${title}”`}
        onKeyDown={clickOnKey}
      />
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
const NODE_TYPES = { screen: ScreenCard, branchGroup: GroupCard };
const EDGE_TYPES = { funnel: FunnelEdge };
