"use client";

import {
  ELSE_EXIT,
  NEXT_EXIT,
  isBlockScreen,
  isScreenNode,
  type FunnelDefinitionV2,
  type FunnelEdge,
  type FunnelNodeDef,
  type FunnelVariantDef,
  isMultiChoice,
} from "@speakup/shared";
import { useId, useRef, useState } from "react";
import { Dialog } from "@/components/dialog";
import { ScreenPreview } from "../screen-preview";
import { EditAsJson } from "./block-summary";
import type { GraphEditorProps } from "./editor-props";
import { addVariant, removeVariant, setDefaultVariant } from "./model";
import { OtherErrors, slotOf, useNodeDraft } from "./node-form";
import { QuestionSettings } from "./question-settings";
import { SLOTS, ScreenInspector, SlotField } from "./screen-inspector";
import { nodeTitle } from "./templates";

/**
 * Where each option of screen `nodeId` is wired, in the words the pop-up shows next to it:
 * "→ Recording", "→ Plan · Default variation", "→ Recording (Continue)" when every answer goes
 * on the same way, or "not connected".
 */
export function optionWiring(def: FunnelDefinitionV2, nodeId: string) {
  const at = (id: string) => (Object.hasOwn(def.nodes, id) ? def.nodes[id] : undefined);
  const node = at(nodeId);
  const describe = (edge: FunnelEdge) => {
    const to = at(edge.to);
    const title = to ? nodeTitle(to) : edge.to;
    if (edge.variant === undefined) return `→ ${title}`;
    const isDefault = to?.variants?.find((v) => v.id === edge.variant)?.default === true;
    return `→ ${title} · ${isDefault ? "Default variation" : `variation ${edge.variant}`}`;
  };
  const edgeOf = (exit: string) => def.edges.find((e) => e.from === nodeId && e.exit === exit);
  // A multiple choice that routes leaves by the first rule naming the option, else by Else.
  const rules = isMultiChoice(node) ? node.content.route?.rules : undefined;
  return (optionId: string): string => {
    const exit = rules
      ? (rules.find((rule) => rule.when.includes(optionId))?.exit ?? ELSE_EXIT)
      : optionId;
    const own = edgeOf(exit);
    if (own) return describe(own);
    const next = edgeOf(NEXT_EXIT);
    return next ? `${describe(next)} (Continue)` : "not connected";
  };
}

/**
 * A screen opened from the board, in a big pop-up: the existing forms (its slots, its question,
 * "Saves to" and routing), and the screen as visitors see it beside them. A screen with variations
 * has a tab per variation: the default edits the screen itself; any other edits only the copy and
 * look that variation changes. **Add variation**, **Make default** and **Remove variation** edit
 * the stack. Which variation a visitor sees is decided by wires and unions on the board, so there
 * is no rule to set here. Every valid edit reaches the page at once, as before; **Done** closes.
 */
export function ScreenDialog({
  slug,
  definition,
  onChange,
  nodeId,
  onClose,
}: Pick<GraphEditorProps, "definition" | "onChange"> & {
  slug: string;
  nodeId: string;
  onClose: () => void;
}) {
  const ids = useId();
  const [tab, setTab] = useState<string | null>(null);
  // The dialog focuses the first field when it opens.
  const form = useRef<HTMLDivElement>(null);
  const [firstField] = useState(() => ({
    get current() {
      return form.current?.querySelector<HTMLElement>("input, textarea, select") ?? null;
    },
  }));
  const node: FunnelNodeDef | undefined = Object.hasOwn(definition.nodes, nodeId)
    ? definition.nodes[nodeId]
    : undefined;
  if (!node || !isScreenNode(node)) return null;

  const variants = node.variants ?? [];
  const defaultId = variants.find((v) => v.default)?.id;
  // The tab shown: the one picked, while the screen still has it, else the default.
  const current = variants.find((v) => v.id === tab) ?? variants.find((v) => v.default);
  const editing = current && !current.default ? current : undefined;
  // A block screen's variations change its blocks' copy and looks (edited as JSON for now).
  const canVary = isBlockScreen(node) || SLOTS[node.template].some((slot) => slot.variant);
  const graph: GraphEditorProps = {
    definition,
    onChange,
    selectedId: nodeId,
    onSelect: () => {},
  };

  const add = () => {
    const added = addVariant(definition, nodeId);
    if (!added) return;
    onChange(added.def);
    setTab(added.variantId);
  };

  return (
    <Dialog open onClose={onClose} title="Edit screen" wide initialFocusRef={firstField}>
      <div className="grid grid-cols-[minmax(0,1fr)_15rem] items-start gap-6">
        <div ref={form} className="flex min-w-0 flex-col gap-6">
          {(variants.length > 0 || canVary) && (
            <div className="flex flex-col gap-3">
              {variants.length > 0 && (
                <div
                  role="group"
                  aria-label="Variations"
                  aria-describedby={`${ids}-hint`}
                  className="flex flex-wrap gap-2"
                >
                  {variants.map((v) => (
                    <button
                      key={v.id}
                      type="button"
                      aria-pressed={v.id === current?.id}
                      onClick={() => setTab(v.id)}
                      className={`btn btn-sm min-h-11 ${v.id === current?.id ? "btn-primary" : "btn-secondary"}`}
                    >
                      {v.id}
                      {v.default ? " · Default" : ""}
                    </button>
                  ))}
                </div>
              )}
              <p id={`${ids}-hint`} className="text-xs text-muted">
                {variants.length > 0
                  ? "Wires on the board decide which variation a visitor sees; the default shows when none does."
                  : "A variation is other copy for this screen, shown to visitors whose wires lead to it."}
              </p>
              <div className="flex flex-wrap gap-2">
                {canVary && (
                  <button
                    type="button"
                    className="btn btn-sm min-h-11 btn-secondary"
                    disabled={variants.length >= 10}
                    onClick={add}
                  >
                    Add variation
                  </button>
                )}
                {editing && (
                  <button
                    type="button"
                    className="btn btn-sm min-h-11 btn-secondary"
                    onClick={() => onChange(setDefaultVariant(definition, nodeId, editing.id))}
                  >
                    Make default
                  </button>
                )}
                {current && (
                  <button
                    type="button"
                    className="btn btn-sm min-h-11 btn-secondary"
                    onClick={() => {
                      onChange(removeVariant(definition, nodeId, current.id));
                      setTab(null);
                    }}
                  >
                    Remove variation
                  </button>
                )}
              </div>
            </div>
          )}
          {editing && isBlockScreen(node) ? (
            <BlockVariation
              definition={definition}
              onChange={onChange}
              nodeId={nodeId}
              variant={editing}
            />
          ) : editing ? (
            <VariationFields
              key={editing.id}
              definition={definition}
              onChange={onChange}
              nodeId={nodeId}
              variant={editing}
            />
          ) : (
            <>
              <ScreenInspector {...graph} wiring={optionWiring(definition, nodeId)} />
              {/* A block screen's questions and routing are in its blocks, listed above. */}
              {!isBlockScreen(node) && (
                <section aria-labelledby={`${ids}-question`} className="flex flex-col gap-4">
                  <h3 id={`${ids}-question`} className="text-base font-bold">
                    Question and routing
                  </h3>
                  <QuestionSettings {...graph} />
                </section>
              )}
            </>
          )}
        </div>
        <div className="sticky top-0">
          <ScreenPreview
            slug={slug}
            definition={definition}
            nodeId={nodeId}
            variant={current?.id ?? defaultId ?? null}
          />
        </div>
      </div>
      <button type="button" className="btn btn-primary" onClick={onClose}>
        Done
      </button>
    </Dialog>
  );
}

/**
 * What one variation of a block screen changes, read only until the block inspector (phase 3c):
 * how many blocks it changes (none yet: it shows the screen as it is), its problems, and the
 * funnel's JSON to edit it in.
 */
function BlockVariation({
  definition,
  onChange,
  nodeId,
  variant,
}: Pick<GraphEditorProps, "definition" | "onChange"> & {
  nodeId: string;
  variant: FunnelVariantDef;
}) {
  const draft = useNodeDraft({ definition, selectedId: nodeId, onChange });
  if (!draft) return null;
  const index = (draft.node.variants ?? []).findIndex((v) => v.id === variant.id);
  const content = variant.content as { blocks?: object; screen?: object };
  const changed = Object.keys(content.blocks ?? {}).length;
  const background = Object.keys(content.screen ?? {}).length > 0;
  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm text-muted">
        {changed === 0 && !background
          ? "This variation changes nothing yet: it shows the screen as it is. Change its blocks’ copy and looks in the JSON, under this screen’s variants."
          : `This variation changes ${changed} ${changed === 1 ? "block" : "blocks"}${background ? " and the background" : ""}. Edit it in the JSON, under this screen’s variants.`}
      </p>
      <OtherErrors errors={draft.errorsIn(`variants.${index}`)} />
      <EditAsJson definition={definition} onChange={onChange} />
    </div>
  );
}

/**
 * The copy and look one variation changes: each slot a variation may change, showing the
 * variation's own value, else the default's. Editing a field makes it this variation's own;
 * emptying an optional one goes back to the default's.
 */
function VariationFields({
  definition,
  onChange,
  nodeId,
  variant,
}: Pick<GraphEditorProps, "definition" | "onChange"> & {
  nodeId: string;
  variant: FunnelVariantDef;
}) {
  const draft = useNodeDraft({ definition, selectedId: nodeId, onChange });
  if (!draft) return null;
  const { node } = draft;
  const stack = node.variants ?? [];
  const index = stack.findIndex((v) => v.id === variant.id);
  const own = (stack[index]?.content ?? {}) as Record<string, unknown>;
  const path = `variants.${index}`;
  const setSlot = (key: string, value: unknown) => {
    const content: Record<string, unknown> = { ...own, [key]: value };
    if (value === undefined) delete content[key];
    const next = stack.map((v, i) => (i === index ? { ...v, content } : v));
    // Slots of this screen's own template; the schema checks the result before it's used.
    draft.update({ ...node, variants: next } as FunnelNodeDef);
  };
  return (
    <div className="flex flex-col gap-5">
      <p className="text-sm text-muted">
        Fields show the default&apos;s copy until this variation changes them.
      </p>
      {SLOTS[node.template]
        .filter((slot) => slot.variant)
        .map((slot) => (
          <SlotField
            key={slot.key}
            slot={slot}
            draft={draft}
            value={own[slot.key] ?? slotOf(node, slot.key)}
            set={(value) => setSlot(slot.key, value)}
            path={`${path}.content.${slot.key}`}
          />
        ))}
      <OtherErrors errors={draft.errorsIn(path)} />
    </div>
  );
}
