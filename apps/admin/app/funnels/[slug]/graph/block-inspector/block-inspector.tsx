"use client";

import {
  isBlockScreen,
  isContainerBlock,
  type BlockScreenNode,
  type FunnelDefinitionV2,
} from "@speakup/shared";
import { useState } from "react";
import { BLOCK_NAMES, EditAsJson } from "../block-summary";
import { ImageField } from "../media";
import { FormSection, OtherErrors, type NodeDraft } from "../node-form";
import { BlockFields, COLORS, CheckInput, SelectInput } from "./block-fields";
import { AddBlock, BlockTree } from "./block-tree";
import {
  addBlock,
  blockAt,
  blockErrorPath,
  followExits,
  moveBlock,
  pathOfId,
  removeBlock,
  setScreenBackgroundOverride,
  takenQuestionKeys,
  type BlockPath,
} from "./blocks-model";

/**
 * A block screen in forms (issue #145, 3c): the screen's own settings, its blocks as a tree (add,
 * move, remove, nest inside rows and stacks, within the schema's limits), and the selected
 * block's fields. Every edit goes through `draft` (useNodeDraft): checked with the shared schema,
 * kept as a draft while invalid, and on the page at once when valid. **Edit as JSON** stays for
 * what the forms don't reach (route rules naming several options, reactions, custom props).
 *
 * With `variantId` (a variation other than the default) it edits that variation: the tree is
 * fixed, and only the copy and looks a variation may change are editable.
 */
export function BlockInspector({
  draft,
  definition,
  onChange,
  variantId,
}: {
  draft: NodeDraft;
  definition: FunnelDefinitionV2;
  onChange: (definition: FunnelDefinitionV2) => void;
  variantId?: string | undefined;
}) {
  const node = isBlockScreen(draft.node) ? draft.node : undefined;
  const [selected, setSelected] = useState<string | null>(node?.content.blocks[0]?.id ?? null);
  if (!node) return null;
  const { content } = node;
  const index = variantId ? (node.variants ?? []).findIndex((v) => v.id === variantId) : -1;
  const variant = index >= 0 && variantId ? { id: variantId, index } : undefined;
  const variantAt = variant ? `variants.${variant.index}.content` : undefined;

  const path = selected === null ? undefined : pathOfId(content.blocks, selected);
  const block = path ? blockAt(content.blocks, path) : undefined;

  const add = (parent: BlockPath, type: Parameters<typeof addBlock>[2]) => {
    const added = addBlock(content, parent, type, takenQuestionKeys(definition, content));
    if ("refused" in added) return;
    draft.update({ ...node, content: added.content });
    setSelected(blockAt(added.content.blocks, added.path)?.id ?? null);
  };
  const hasErrors = (at: BlockPath) => {
    if (!variantAt) return draft.errorsIn(blockErrorPath(at)).length > 0;
    // A variation's changes are keyed by block id, so a row or stack is marked for its blocks' too.
    const block = blockAt(content.blocks, at);
    return (
      block !== undefined &&
      [...idsOf([block])].some((id) => draft.errorsIn(`${variantAt}.blocks.${id}`).length > 0)
    );
  };
  // Errors no block or screen field shows: too many blocks or questions, and the like.
  const screenErrors = variantAt
    ? draft.errorsIn(variantAt, [
        ...[...idsOf(node.content.blocks)].map((id) => `${variantAt}.blocks.${id}`),
        `${variantAt}.screen.background`,
      ])
    : draft.errorsIn("content", [
        ...content.blocks.map((_, i) => `content.blocks.${i}`),
        ...["background", "backgroundImage", "width", "chrome"].map((key) => `content.${key}`),
      ]);

  return (
    <div className="flex flex-col gap-6">
      <ScreenFields node={node} draft={draft} variant={variant} />
      <FormSection title="Blocks">
        <BlockTree
          content={content}
          selected={block ? block.id : null}
          onSelect={setSelected}
          hasErrors={hasErrors}
          onMove={
            variant
              ? undefined
              : (at, by) => draft.update({ ...node, content: moveBlock(content, at, by) })
          }
          onRemove={
            variant
              ? undefined
              : // A routing choice's exits go with it: Continue leads where its first answer did.
                (at) => draft.update(removeBlock(node, at), followExits(definition, draft.id))
          }
        />
        {!variant && (
          <AddBlock
            content={content}
            parent={[]}
            buttonLabel="Add block"
            onAdd={(type) => add([], type)}
          />
        )}
        <OtherErrors errors={screenErrors} />
      </FormSection>
      {block && path && (
        // Keyed by block, so fields holding half-typed values start fresh on another block.
        <section
          key={`${block.id}:${variant?.id ?? ""}`}
          aria-label={`${BLOCK_NAMES[block.type]} block`}
          className="flex flex-col gap-4 rounded-2xl border border-line bg-card-2 p-4"
        >
          <h3 className="text-base font-bold">
            {BLOCK_NAMES[block.type]} block{" "}
            <span className="text-sm font-semibold text-muted">“{block.id}”</span>
          </h3>
          <BlockFields
            block={block}
            path={path}
            draft={draft}
            node={node}
            definition={definition}
            variant={variant}
          />
          {!variant && isContainerBlock(block) && (
            <AddBlock
              content={content}
              parent={path}
              label={`New block in this ${block.type}`}
              buttonLabel={`Add to this ${block.type}`}
              onAdd={(type) => add(path, type)}
            />
          )}
        </section>
      )}
      <div className="flex flex-col gap-2">
        <p className="text-xs text-muted">
          Route rules naming several options, reactions and the rest are in the funnel&apos;s JSON.
        </p>
        <EditAsJson definition={definition} onChange={onChange} />
      </div>
    </div>
  );
}

/** The ids of these blocks and of every block inside them. */
function idsOf(blocks: BlockScreenNode["content"]["blocks"]): Set<string> {
  const ids = new Set<string>();
  const visit = (inner: BlockScreenNode["content"]["blocks"]) => {
    for (const block of inner) {
      ids.add(block.id);
      if (isContainerBlock(block)) visit(block.blocks);
    }
  };
  visit(blocks);
  return ids;
}

/**
 * The screen's own settings: background colour and image, width, header and back button. A
 * variation may change the background colour only.
 */
function ScreenFields({
  node,
  draft,
  variant,
}: {
  node: BlockScreenNode;
  draft: NodeDraft;
  variant: { id: string; index: number } | undefined;
}) {
  const { content } = node;
  const set = (key: string, value: unknown) => {
    const next: Record<string, unknown> = { ...content, [key]: value };
    if (value === undefined) delete next[key];
    // The schema checks the result before it reaches the funnel.
    draft.update({ ...node, content: next as BlockScreenNode["content"] });
  };
  const own = variant ? node.variants?.[variant.index]?.content.screen?.background : undefined;
  const background = own ?? content.background;
  const backgroundPath = variant
    ? `variants.${variant.index}.content.screen.background`
    : "content.background";
  const setChrome = (key: "header" | "back", on: boolean) => {
    const chrome = { ...content.chrome };
    // Shown unless false: on is left out.
    if (on) delete chrome[key];
    else chrome[key] = false;
    set("chrome", Object.keys(chrome).length > 0 ? chrome : undefined);
  };
  return (
    <FormSection title="Screen">
      <SelectInput
        label="Background"
        value={background ?? ""}
        options={[
          // A variation without its own background shows the screen's.
          { value: "", label: variant ? "Same as the screen" : "Theme background" },
          ...COLORS,
        ]}
        onChange={(next) => {
          const token = COLORS.find((c) => c.value === next)?.value as
            BlockScreenNode["content"]["background"] | undefined;
          if (variant) draft.update(setScreenBackgroundOverride(node, variant.id, token));
          else set("background", token);
        }}
        error={draft.errorAt(backgroundPath)}
      />
      {!variant && (
        <>
          <SelectInput
            label="Width"
            value={content.width ?? "column"}
            options={[
              { value: "column", label: "Phone-width column" },
              { value: "full", label: "Full width" },
            ]}
            onChange={(next) => set("width", next === "full" ? "full" : undefined)}
            error={draft.errorAt("content.width")}
          />
          <CheckInput
            label="Show the header"
            checked={content.chrome?.header !== false}
            onChange={(on) => setChrome("header", on)}
          />
          <CheckInput
            label="Show the back button"
            checked={content.chrome?.back !== false}
            onChange={(on) => setChrome("back", on)}
          />
          <p className="text-xs text-muted">The image below is the screen&apos;s background.</p>
          <ImageField
            value={content.backgroundImage}
            set={(image) => set("backgroundImage", image)}
            draft={draft}
            path="content.backgroundImage"
          />
        </>
      )}
    </FormSection>
  );
}
