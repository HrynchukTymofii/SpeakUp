"use client";

import {
  isContainerBlock,
  type BlockScreenContent,
  type FunnelBlock,
  type FunnelBlockType,
} from "@speakup/shared";
import { useId, useState } from "react";
import { Icon } from "@/components/icons";
import { BLOCK_NAMES, blockDetail } from "../block-summary";
import { INPUT } from "../node-form";
import { ADDABLE_TYPES, addRefusal, removeRefusal, type BlockPath } from "./blocks-model";

/**
 * A block screen's blocks top to bottom, those inside a row or stack nested under it. Each is a
 * button that opens its fields; on the screen itself (not a variation) each can also move among
 * its siblings or go. An action that can't be done is off, and says why (its title and its
 * description for screen readers).
 */
export function BlockTree({
  content,
  selected,
  onSelect,
  hasErrors,
  onMove,
  onRemove,
}: {
  content: BlockScreenContent;
  selected: string | null;
  onSelect: (id: string) => void;
  /** Whether the block at this path (or one inside it) has a problem. */
  hasErrors: (path: BlockPath) => boolean;
  /** Absent in a variation: its blocks are the screen's. */
  onMove?: ((path: BlockPath, by: -1 | 1) => void) | undefined;
  onRemove?: ((path: BlockPath) => void) | undefined;
}) {
  const render = (blocks: readonly FunnelBlock[], parent: BlockPath, label?: string) => (
    <ul aria-label={label} className="flex flex-col gap-1.5">
      {blocks.map((block, i) => {
        const path = [...parent, i];
        return (
          <li key={block.id} className="flex flex-col gap-1.5">
            <TreeItem
              block={block}
              path={path}
              siblings={blocks.length}
              content={content}
              selected={selected === block.id}
              onSelect={() => onSelect(block.id)}
              hasErrors={hasErrors(path)}
              onMove={onMove}
              onRemove={onRemove}
            />
            {isContainerBlock(block) && (
              <div className="ml-4 border-l-2 border-line pl-2">
                {render(block.blocks, path, `Inside ${BLOCK_NAMES[block.type].toLowerCase()}`)}
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
  return render(content.blocks, [], "Blocks");
}

function TreeItem({
  block,
  path,
  siblings,
  content,
  selected,
  onSelect,
  hasErrors,
  onMove,
  onRemove,
}: {
  block: FunnelBlock;
  path: BlockPath;
  siblings: number;
  content: BlockScreenContent;
  selected: boolean;
  onSelect: () => void;
  hasErrors: boolean;
  onMove?: ((path: BlockPath, by: -1 | 1) => void) | undefined;
  onRemove?: ((path: BlockPath) => void) | undefined;
}) {
  const index = path.at(-1) ?? 0;
  const name = BLOCK_NAMES[block.type];
  const detail = blockDetail(block);
  const where = siblings > 1 ? `${name} ${index + 1}` : name;
  return (
    <div
      className={`flex min-w-0 items-center gap-1 rounded-xl border bg-card pr-1 ${selected ? "border-ink" : "border-line"}`}
    >
      <button
        type="button"
        aria-pressed={selected}
        onClick={onSelect}
        className="flex min-h-11 min-w-0 flex-1 flex-col items-start rounded-xl px-3 py-2 text-left text-sm"
      >
        <span className="font-bold">
          {name}
          {hasErrors && (
            <span className="ml-2 text-xs font-semibold text-danger">Has a problem</span>
          )}
        </span>
        {detail && <span className="w-full truncate text-muted">{detail}</span>}
      </button>
      {onMove && (
        <>
          <ActionButton
            icon="arrowUp"
            label={`Move ${where} up`}
            refusal={index === 0 ? "Already first" : null}
            onClick={() => onMove(path, -1)}
          />
          <ActionButton
            icon="arrowDown"
            label={`Move ${where} down`}
            refusal={index === siblings - 1 ? "Already last" : null}
            onClick={() => onMove(path, 1)}
          />
        </>
      )}
      {onRemove && (
        <ActionButton
          icon="close"
          label={`Remove ${where}`}
          refusal={removeRefusal(content, path)}
          onClick={() => onRemove(path)}
        />
      )}
    </div>
  );
}

/** A small icon button that, when off, says why (on hover, and to screen readers). */
function ActionButton({
  icon,
  label,
  refusal,
  onClick,
}: {
  icon: "arrowUp" | "arrowDown" | "close";
  label: string;
  refusal: string | null;
  onClick: () => void;
}) {
  const id = useId();
  return (
    <>
      <button
        type="button"
        aria-label={label}
        title={refusal ?? label}
        aria-describedby={refusal ? id : undefined}
        disabled={refusal !== null}
        onClick={onClick}
        className="flex size-11 shrink-0 items-center justify-center rounded-full text-ink hover:bg-card-2 disabled:opacity-35"
      >
        <Icon name={icon} className="size-4" />
      </button>
      {refusal && (
        <span id={id} className="sr-only">
          {refusal}
        </span>
      )}
    </>
  );
}

/**
 * Adds a block at the end of `parent` (the screen for []): a type, then **Add**. When the type
 * can't go there (a limit is reached), the button is off and the reason shows under it.
 */
export function AddBlock({
  content,
  parent,
  label = "New block",
  buttonLabel,
  onAdd,
}: {
  content: BlockScreenContent;
  parent: BlockPath;
  /** The type picker's label; inside a row or stack it says so, apart from the screen's. */
  label?: string;
  buttonLabel: string;
  onAdd: (type: FunnelBlockType) => void;
}) {
  const id = useId();
  const [type, setType] = useState<FunnelBlockType>("heading");
  const refusal = addRefusal(content, parent, type);
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-sm font-bold">
        {label}
      </label>
      <div className="flex flex-wrap items-center gap-2">
        <select
          id={id}
          value={type}
          onChange={(e) => {
            const picked = ADDABLE_TYPES.find((t) => t === e.target.value);
            if (picked) setType(picked);
          }}
          className={`${INPUT} w-40`}
        >
          {ADDABLE_TYPES.map((t) => (
            <option key={t} value={t}>
              {BLOCK_NAMES[t]}
            </option>
          ))}
        </select>
        <button
          type="button"
          className="btn btn-sm min-h-11 btn-secondary"
          disabled={refusal !== null}
          aria-describedby={refusal ? `${id}-why` : undefined}
          onClick={() => onAdd(type)}
        >
          {buttonLabel}
        </button>
      </div>
      {refusal && (
        <p id={`${id}-why`} className="text-xs text-muted">
          {refusal}
        </p>
      )}
    </div>
  );
}
