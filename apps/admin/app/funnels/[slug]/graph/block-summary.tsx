"use client";

import {
  isRoutingOptions,
  walkBlocks,
  type BlockScreenContent,
  type FunnelBlock,
  type FunnelBlockType,
  type FunnelDefinitionV2,
} from "@speakup/shared";
import { useState } from "react";
import { createPortal } from "react-dom";
import { JsonDialog } from "./json-dialog";

/** Each block type in the editor's words. A Record, so a new block type can't be left out. */
const BLOCK_NAMES: Record<FunnelBlockType, string> = {
  heading: "Heading",
  text: "Text",
  image: "Image",
  video: "Video",
  button: "Button",
  options: "Options",
  input: "Input",
  chart: "Chart",
  progress: "Progress",
  spacer: "Spacer",
  custom: "Custom",
  row: "Row",
  stack: "Stack",
};

/** One line about a block: its copy, or what it does. */
function blockDetail(block: FunnelBlock): string {
  switch (block.type) {
    case "heading":
    case "text":
      return block.text;
    case "image":
      return block.image.alt;
    case "video":
      return block.alt;
    case "button": {
      const { action } = block;
      const to =
        action.type === "next"
          ? "Continue"
          : action.type === "exit"
            ? `exit “${action.exit}”`
            : `link ${action.href}`;
      return `${block.label} → ${to}`;
    }
    case "options": {
      const kind = block.mode === "single" ? "One answer" : "Several answers";
      const routes = !isRoutingOptions(block)
        ? ""
        : block.mode === "single"
          ? ", routes by answer"
          : ", routes by rules";
      const labels = block.options.map((option) => option.label).join(", ");
      return `${kind}, “${block.question.key}”${routes}: ${labels}`;
    }
    case "input":
      return block.kind === "email"
        ? "Email"
        : `Typed answer${block.question ? `, “${block.question.key}”` : ""}`;
    case "chart":
      return block.kind === "growth" ? "Growth curve" : "With practice and without";
    case "custom":
      return block.component;
    case "row":
    case "stack":
      return `${block.blocks.length} ${block.blocks.length === 1 ? "block" : "blocks"}`;
    case "progress":
    case "spacer":
      return "";
  }
}

/**
 * A block screen in the inspector, read only until the block inspector (phase 3c): its blocks top
 * to bottom (those inside a row or stack indented), and **Edit as JSON**, the funnel's JSON
 * dialog: edits there are checked with the shared schema, each error named by its path.
 */
export function BlockSummary({
  content,
  definition,
  onChange,
}: {
  content: BlockScreenContent;
  definition: FunnelDefinitionV2;
  onChange: (definition: FunnelDefinitionV2) => void;
}) {
  const rows: { block: FunnelBlock; depth: number }[] = [];
  // A path is ["blocks", i] at the top, two more steps per row or stack it's inside.
  walkBlocks(content.blocks, (block, path) => rows.push({ block, depth: path.length / 2 - 1 }));
  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm text-muted">
        Its blocks are edited as JSON for now: the funnel&apos;s JSON opens, checked like Save
        checks it.
      </p>
      <ul aria-label="Blocks" className="flex flex-col gap-1.5">
        {rows.map(({ block, depth }) => (
          <li
            key={block.id}
            className="flex min-w-0 flex-col rounded-xl border border-line bg-card px-3 py-2 text-sm"
            style={{ marginLeft: depth * 16 }}
          >
            <span className="font-bold">{BLOCK_NAMES[block.type]}</span>
            <span className="break-words text-muted">{blockDetail(block)}</span>
          </li>
        ))}
      </ul>
      <EditAsJson definition={definition} onChange={onChange} />
    </div>
  );
}

/** **Edit as JSON**: opens the funnel's JSON dialog over everything else; Apply edits the funnel. */
export function EditAsJson({
  definition,
  onChange,
}: {
  definition: FunnelDefinitionV2;
  onChange: (definition: FunnelDefinitionV2) => void;
}) {
  const [editing, setEditing] = useState(false);
  return (
    <>
      <button
        type="button"
        className="btn btn-sm min-h-11 w-fit btn-secondary"
        onClick={() => setEditing(true)}
      >
        Edit as JSON
      </button>
      {editing &&
        createPortal(
          <JsonDialog
            definition={definition}
            onApply={(next) => {
              onChange(next);
              setEditing(false);
            }}
            onClose={() => setEditing(false)}
          />,
          document.body,
        )}
    </>
  );
}
