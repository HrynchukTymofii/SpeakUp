"use client";

import {
  isRoutingOptions,
  type FunnelBlock,
  type FunnelBlockType,
  type FunnelDefinitionV2,
} from "@speakup/shared";
import { useState } from "react";
import { createPortal } from "react-dom";
import { JsonDialog } from "./json-dialog";

/** Each block type in the editor's words. A Record, so a new block type can't be left out. */
export const BLOCK_NAMES: Record<FunnelBlockType, string> = {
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
export function blockDetail(block: FunnelBlock): string {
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
