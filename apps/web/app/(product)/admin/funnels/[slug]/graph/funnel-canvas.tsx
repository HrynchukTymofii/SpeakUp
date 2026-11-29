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
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import "./funnel-canvas.css";
import type { KeyboardEvent } from "react";
import { useId, useMemo, useState } from "react";
import { Icon } from "@/components/icons";
import type { GraphEditorProps } from "./editor-props";
import {
  applyPositions,
  canConnect,
  connect,
  disconnect,
  exitsOf,
  removeNode,
  toFlow,
  withLayout,
  type FlowProblem,
  type FunnelFlowEdge,
  type FunnelFlowNode,
  type ScreenFlowNode,
} from "./model";
import { FIELD_NAMES, TEMPLATE_INFO, nodeTitle, savedFields } from "./templates";
import {
  blocksWord,
  canvasProblems,
  marksText,
  type CanvasProblem,
  type CanvasProblems,
} from "./validation";

/**
 * The funnel as a graph (funnel builder phase 4, brief §3.6): a card per screen, a handle per
 * exit on its right, edges for where each exit leads. Controlled: the definition comes in, every
 * edit (connect, delete, move) goes out as a new definition through the graph model, and the
 * selection is the page's. React Flow only holds what's in flight: measured sizes and a drag.
 *
 * Keyboard: Tab reaches each card, handle and edge; Enter selects a card or edge, the arrow keys
 * move a selected card, Delete or Backspace removes it. To connect without a mouse, press Enter
 * on an exit's handle, then on the handle of the screen it should lead to.
 *
 * Validation (brief §3.4): screens and edges that break a rule are drawn red (a missing paywall,
 * only a suggestion, is dashed), with the reason in their accessible name and in a tip on hover,
 * focus or selection. The problems panel lists them all; picking one selects its screen and
 * centres the canvas on it.
 */
export function FunnelCanvas({ definition, onChange, selectedId, onSelect }: GraphEditorProps) {
  // Screens without positions (a converted v1 chain) are drawn where the layout puts them; the
  // first move saves the whole layout, so nothing jumps afterwards.
  const laidOut = useMemo(() => withLayout(definition), [definition]);
  const problems = useMemo(() => canvasProblems(definition), [definition]);
  const flow = useMemo(() => withProblems(toFlow(laidOut), problems), [laidOut, problems]);

  const [nodes, setNodes] = useState(() => withSelection(flow.nodes, selectedId, []));
  const [shown, setShown] = useState({ flow, selectedId });
  if (shown.flow !== flow || shown.selectedId !== selectedId) {
    // A new definition or selection from the page: redraw, keeping what React Flow measured.
    setShown({ flow, selectedId });
    setNodes(withSelection(flow.nodes, selectedId, nodes));
  }

  const [selectedEdge, setSelectedEdge] = useState<string | null>(null);
  const edges = useMemo(
    () =>
      flow.edges.map((edge) => {
        const marks = edge.data?.problems ?? [];
        const label = edgeLabel(laidOut, edge);
        return {
          ...edge,
          type: "funnel",
          selected: edge.id === selectedEdge,
          className: problemClass(marks),
          ariaLabel: marks.length > 0 ? `${label}. ${marksText(marks)}` : label,
        };
      }),
    [flow, laidOut, selectedEdge],
  );

  function onNodesChange(changes: NodeChange<FunnelFlowNode>[]) {
    // Removing goes through onDelete, which edits the definition.
    setNodes((current) =>
      applyNodeChanges(
        changes.filter((change) => change.type !== "remove"),
        current,
      ),
    );
    const picked = changes.find((change) => change.type === "select" && change.selected);
    if (picked && "id" in picked) onSelect(picked.id);
    else if (changes.some((c) => c.type === "select" && !c.selected && c.id === selectedId)) {
      onSelect(null);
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
    if (gone.some((node) => node.id === selectedId)) onSelect(null);
  };

  const exitOf = (c: Connection | FunnelFlowEdge) => c.sourceHandle ?? "";
  const isValidConnection: IsValidConnection<FunnelFlowEdge> = (c) =>
    canConnect(definition, c.source, exitOf(c), c.target);
  const onConnect = (c: Connection) => {
    if (isValidConnection(c)) onChange(connect(definition, c.source, exitOf(c), c.target));
  };

  return (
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
      // One screen at a time is edited; selecting several comes with groups.
      selectionKeyCode={null}
      multiSelectionKeyCode={null}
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
          <ProblemPanel problems={problems.list} onPick={onSelect} />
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
  );
}

const DELETE_KEYS = ["Delete", "Backspace"];

/** The nodes and edges with the problems on them. */
function withProblems(
  flow: { nodes: FunnelFlowNode[]; edges: FunnelFlowEdge[] },
  problems: CanvasProblems,
): { nodes: FunnelFlowNode[]; edges: FunnelFlowEdge[] } {
  return {
    nodes: flow.nodes.map((node) =>
      node.type === "screen"
        ? { ...node, data: { ...node.data, problems: problems.byNode.get(node.id) ?? [] } }
        : node,
    ),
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

/** The card's width (`w-60`) and a typical height, for centring a card not measured yet. */
const CARD_SIZE = { width: 240, height: 160 };

/**
 * "N problems": a button that opens the list of everything to fix. Picking a problem about a
 * screen selects that screen and centres the canvas on it; focus stays in the list.
 */
function ProblemPanel({
  problems,
  onPick,
}: {
  problems: readonly CanvasProblem[];
  onPick: (id: string) => void;
}) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const { getNode, setCenter, getZoom } = useReactFlow<FunnelFlowNode, FunnelFlowEdge>();
  if (problems.length === 0) {
    return <p className="pill bg-sage text-on-pastel shadow-soft-sm">No problems</p>;
  }
  const blocking = problems.some((p) => p.blocks !== null);
  const centre = (nodeId: string) => {
    const node = getNode(nodeId);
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
          x={labelX - CARD_SIZE.width / 2}
          y={labelY + 8}
          width={CARD_SIZE.width}
          height={CARD_SIZE.height}
          className="funnel-edge-tip"
        >
          <ProblemTip marks={marks} />
        </foreignObject>
      )}
    </>
  );
}

/** The page's selection on the canvas's nodes, with the sizes React Flow measured last time. */
function withSelection(
  next: FunnelFlowNode[],
  selectedId: string | null,
  previous: FunnelFlowNode[],
): FunnelFlowNode[] {
  const measured = new Map(previous.map((node) => [node.id, node.measured]));
  return next.map((node) => ({
    ...node,
    selected: node.id === selectedId,
    measured: measured.get(node.id),
    ariaLabel: node.type === "screen" ? cardLabel(node) : undefined,
  }));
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
  const to = Object.hasOwn(def.nodes, edge.target) ? def.nodes[edge.target] : undefined;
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

/** "2 problems" on a card; the reasons are in its name and its tip. */
function ProblemBadge({ problems }: { problems: readonly FlowProblem[] }) {
  if (problems.length === 0) return null;
  const blocking = problems.some((p) => p.blocks !== null);
  return (
    <span className={`pill w-fit text-on-pastel ${blocking ? "bg-rose" : "bg-butter"}`}>
      {problems.length} {problems.length === 1 ? "problem" : "problems"}
    </span>
  );
}

/** One screen on the canvas: what it is, what it saves, and a handle per exit. */
function ScreenCard({ data, selected }: NodeProps<ScreenFlowNode>) {
  const { node, exits, isStart, problems = [] } = data;
  const info = TEMPLATE_INFO[node.template];
  const title = nodeTitle(node);
  const fields = savedFields(node);
  const variants = node.variants?.length ?? 0;
  return (
    <div
      className={`relative flex w-60 flex-col gap-2 rounded-2xl border-2 bg-card p-3 text-ink shadow-soft-sm ${cardBorder(
        problems,
        selected,
      )}`}
    >
      {problems.length > 0 && <ProblemTip marks={problems} />}
      <Handle
        type="target"
        position={Position.Left}
        role="button"
        tabIndex={0}
        aria-label={`Connect to “${title}”`}
        onKeyDown={clickOnKey}
      />
      <div className="flex items-center gap-2">
        <span className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-lav text-on-pastel">
          <Icon name={info.icon} className="size-4" />
        </span>
        <span className="min-w-0 flex-1 truncate text-xs font-medium text-muted">{info.name}</span>
        {isStart && <span className="pill bg-ink text-card">Start</span>}
      </div>
      <ProblemBadge problems={problems} />
      <p className="line-clamp-2 text-sm leading-snug font-bold break-words">{title}</p>
      {(fields.length > 0 || variants > 0) && (
        <div className="flex flex-wrap gap-1.5">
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
      )}
      {exits.length === 0 ? (
        <p className="text-xs text-muted">Ends the funnel</p>
      ) : (
        <ul className="-mr-3 flex flex-col gap-1 border-t border-line pt-2">
          {exits.map((exit) => (
            <li key={exit.id} className="relative flex min-h-6 items-center justify-end pr-5">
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
      )}
    </div>
  );
}

/** Module-level so React Flow sees the same object every render. */
const NODE_TYPES = { screen: ScreenCard };
const EDGE_TYPES = { funnel: FunnelEdge };
