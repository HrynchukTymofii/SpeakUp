"use client";

import {
  Background,
  BackgroundVariant,
  Controls,
  Handle,
  MiniMap,
  Panel,
  Position,
  ReactFlow,
  applyNodeChanges,
  type Connection,
  type EdgeChange,
  type IsValidConnection,
  type NodeChange,
  type NodeProps,
  type OnDelete,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import "./funnel-canvas.css";
import type { KeyboardEvent } from "react";
import { useMemo, useState } from "react";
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
  type FunnelFlowEdge,
  type FunnelFlowNode,
  type ScreenFlowNode,
} from "./model";
import { FIELD_NAMES, TEMPLATE_INFO, nodeTitle, savedFields } from "./templates";

/**
 * The funnel as a graph (funnel builder phase 4, brief §3.6): a card per screen, a handle per
 * exit on its right, edges for where each exit leads. Controlled: the definition comes in, every
 * edit (connect, delete, move) goes out as a new definition through the graph model, and the
 * selection is the page's. React Flow only holds what's in flight: measured sizes and a drag.
 *
 * Keyboard: Tab reaches each card, handle and edge; Enter selects a card or edge, the arrow keys
 * move a selected card, Delete or Backspace removes it. To connect without a mouse, press Enter
 * on an exit's handle, then on the handle of the screen it should lead to.
 */
export function FunnelCanvas({ definition, onChange, selectedId, onSelect }: GraphEditorProps) {
  // Screens without positions (a converted v1 chain) are drawn where the layout puts them; the
  // first move saves the whole layout, so nothing jumps afterwards.
  const laidOut = useMemo(() => withLayout(definition), [definition]);
  const flow = useMemo(() => toFlow(laidOut), [laidOut]);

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
      flow.edges.map((edge) => ({
        ...edge,
        selected: edge.id === selectedEdge,
        ariaLabel: edgeLabel(laidOut, edge),
      })),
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
  const { node: screen, isStart } = node.data;
  const kind = TEMPLATE_INFO[screen.template].name;
  return `${nodeTitle(screen)}, ${kind}${isStart ? ", start" : ""}`;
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

/** One screen on the canvas: what it is, what it saves, and a handle per exit. */
function ScreenCard({ data, selected }: NodeProps<ScreenFlowNode>) {
  const { node, exits, isStart } = data;
  const info = TEMPLATE_INFO[node.template];
  const title = nodeTitle(node);
  const fields = savedFields(node);
  const variants = node.variants?.length ?? 0;
  return (
    <div
      className={`relative flex w-60 flex-col gap-2 rounded-2xl border bg-card p-3 text-ink shadow-soft-sm ${
        selected ? "border-ink ring-2 ring-ink" : "border-line"
      }`}
    >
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
