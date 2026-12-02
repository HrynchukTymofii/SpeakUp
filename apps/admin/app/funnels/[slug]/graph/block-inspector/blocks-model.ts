import {
  BLOCKS_MAX,
  ELSE_EXIT,
  NEXT_EXIT,
  ROW_MAX_DEPTH,
  ROW_MAX_ITEMS,
  SCREEN_QUESTIONS_MAX,
  STACK_MAX_ITEMS,
  TEXT_INPUT_MAX_LENGTH,
  blockQuestion,
  funnelQuestions,
  isContainerBlock,
  nodeExits,
  walkBlocks,
  type BlockScreenContent,
  type BlockScreenNode,
  type BlockVariantContent,
  type FunnelBlock,
  type FunnelBlockType,
  type FunnelDefinitionV2,
  type OptionsBlock,
  type ThemeColorToken,
} from "@speakup/shared";
import { connect, uniqueId } from "../model";

/**
 * The block inspector's edits, as pure functions: each takes a block screen's content (or node)
 * and returns a new one. A block is found by its path: its index on the screen, then its index
 * inside each row or stack it sits in ([2, 0] is the first block of the third block). The limits
 * are the shared schema's (funnel-blocks.ts), checked here first so the inspector can say why an
 * action is off instead of producing a screen the schema refuses.
 */

export type BlockPath = readonly number[];

/** Every block type, in the order the "Add block" list offers them. */
export const ADDABLE_TYPES: readonly FunnelBlockType[] = [
  "heading",
  "text",
  "image",
  "video",
  "button",
  "options",
  "input",
  "chart",
  "progress",
  "spacer",
  "custom",
  "row",
  "stack",
];

/** Where a block's errors are in the node: `content.blocks.2.blocks.0`. */
export const blockErrorPath = (path: BlockPath) =>
  ["content", ...path.flatMap((i) => ["blocks", String(i)])].join(".");

export function blockAt(blocks: readonly FunnelBlock[], path: BlockPath): FunnelBlock | undefined {
  const [first, ...rest] = path;
  if (first === undefined) return undefined;
  const block = blocks[first];
  if (!block || rest.length === 0) return block;
  return isContainerBlock(block) ? blockAt(block.blocks, rest) : undefined;
}

/** The path of the block with this id, if the screen has it. */
export function pathOfId(blocks: readonly FunnelBlock[], id: string): number[] | undefined {
  let found: number[] | undefined;
  walkBlocks(blocks, (block, at) => {
    if (found === undefined && block.id === id) {
      found = at.filter((step): step is number => typeof step === "number");
    }
  });
  return found;
}

export function countBlocks(blocks: readonly FunnelBlock[]): number {
  let count = 0;
  walkBlocks(blocks, () => (count += 1));
  return count;
}

/** The ids of every block in `blocks`, those inside rows and stacks too. */
function idsIn(blocks: readonly FunnelBlock[]): Set<string> {
  const ids = new Set<string>();
  walkBlocks(blocks, (block) => ids.add(block.id));
  return ids;
}

function optionIdsIn(blocks: readonly FunnelBlock[]): Set<string> {
  const ids = new Set<string>();
  walkBlocks(blocks, (block) => {
    if (block.type === "options") for (const option of block.options) ids.add(option.id);
  });
  return ids;
}

const asksQuestion = (block: FunnelBlock) => blockQuestion(block) !== undefined;

function questionCount(blocks: readonly FunnelBlock[]): number {
  let count = 0;
  walkBlocks(blocks, (block) => (count += asksQuestion(block) ? 1 : 0));
  return count;
}

/**
 * Question keys a new question must not take: those asked anywhere in the funnel, and those on
 * this screen's draft (which may not have reached the funnel yet).
 */
export function takenQuestionKeys(
  def: FunnelDefinitionV2,
  content: BlockScreenContent,
): Set<string> {
  const keys = new Set(funnelQuestions(def).map((info) => info.question.key));
  walkBlocks(content.blocks, (block) => {
    const asked = blockQuestion(block);
    if (asked) keys.add(asked.question.key);
  });
  return keys;
}

/** Blocks the inside of `parent` (the screen for []) holds, or undefined if it holds none. */
function childrenOf(content: BlockScreenContent, parent: BlockPath) {
  if (parent.length === 0) return content.blocks;
  const block = blockAt(content.blocks, parent);
  return block && isContainerBlock(block) ? block.blocks : undefined;
}

// ---------- New blocks ----------

export type NewBlockContext = {
  blockIds: ReadonlySet<string>;
  optionIds: ReadonlySet<string>;
  keys: ReadonlySet<string>;
};

/**
 * A new block of `type`, with an id, option ids and question key none of `taken` has. Each is valid
 * as it comes (a row holds a text block), except an image or a video, which waits for its file.
 */
export function newBlock(type: FunnelBlockType, taken: NewBlockContext): FunnelBlock {
  const id = uniqueId(new Set(taken.blockIds), type);
  const key = () => uniqueId(new Set(taken.keys), "question");
  switch (type) {
    case "heading":
      return { type, id, text: "New heading" };
    case "text":
      return { type, id, text: "New text" };
    case "image":
      return { type, id, image: { alt: "" } } as FunnelBlock;
    case "video":
      return { type, id, alt: "" } as FunnelBlock;
    case "button":
      return { type, id, label: "Continue", action: { type: "next" } };
    case "options": {
      const optionIds = new Set(taken.optionIds);
      const options = [1, 2].map((n) => {
        const optionId = uniqueId(optionIds, "option");
        optionIds.add(optionId);
        return { id: optionId, value: optionId, label: `Option ${n}` };
      });
      return { type, id, mode: "single", autoAdvance: true, question: { key: key() }, options };
    }
    case "input":
      return {
        type,
        id,
        kind: "text",
        label: "Your answer",
        question: { key: key() },
        maxLength: TEXT_INPUT_MAX_LENGTH,
      };
    case "chart":
      return {
        type,
        id,
        kind: "growth",
        startLabel: "Today",
        endLabel: "In 4 weeks",
        axisLabels: ["Week 1", "Week 4"],
      };
    case "progress":
      return { type, id, style: "bar", items: ["Reading your answers"], durationMs: 3000 };
    case "spacer":
      return { type, id, height: 24 };
    case "custom":
      return { type, id, component: "own_voice_figure", props: {} };
    case "row":
    case "stack": {
      const inner = uniqueId(new Set([...taken.blockIds, id]), "text");
      return { type, id, blocks: [{ type: "text", id: inner, text: "New text" }] };
    }
  }
}

const CONTAINER_MAX = { row: ROW_MAX_ITEMS, stack: STACK_MAX_ITEMS } as const;

/** Why a block of `type` can't be added inside `parent` ([] for the screen), or null if it can. */
export function addRefusal(
  content: BlockScreenContent,
  parent: BlockPath,
  type: FunnelBlockType,
): string | null {
  const siblings = childrenOf(content, parent);
  if (!siblings) return "Only rows and stacks hold blocks";
  const container = parent.length > 0 ? blockAt(content.blocks, parent) : undefined;
  // A new row or stack comes with a block inside.
  const adds = type === "row" || type === "stack" ? 2 : 1;
  if (countBlocks(content.blocks) + adds > BLOCKS_MAX) {
    return `A screen has at most ${BLOCKS_MAX} blocks`;
  }
  if (container && isContainerBlock(container)) {
    const max = CONTAINER_MAX[container.type];
    if (siblings.length >= max) return `A ${container.type} holds at most ${max} blocks`;
  }
  if ((type === "row" || type === "stack") && parent.length >= ROW_MAX_DEPTH) {
    return `Rows and stacks nest at most ${ROW_MAX_DEPTH} deep`;
  }
  if (
    (type === "options" || type === "input") &&
    questionCount(content.blocks) >= SCREEN_QUESTIONS_MAX
  ) {
    return `A screen asks at most ${SCREEN_QUESTIONS_MAX} questions`;
  }
  return null;
}

/** Changes the blocks inside `parent` ([] for the screen's own). */
function withChildren(
  content: BlockScreenContent,
  parent: BlockPath,
  change: (blocks: FunnelBlock[]) => FunnelBlock[],
): BlockScreenContent {
  const go = (blocks: readonly FunnelBlock[], rest: BlockPath): FunnelBlock[] => {
    const [first, ...deeper] = rest;
    if (first === undefined) return change([...blocks]);
    return blocks.map((block, i) =>
      i === first && isContainerBlock(block)
        ? ({ ...block, blocks: go(block.blocks, deeper) } as FunnelBlock)
        : block,
    );
  };
  return { ...content, blocks: go(content.blocks, parent) };
}

/** Adds a new `type` block at the end of `parent`; its path, or why it can't. */
export function addBlock(
  content: BlockScreenContent,
  parent: BlockPath,
  type: FunnelBlockType,
  keys: ReadonlySet<string>,
): { content: BlockScreenContent; path: number[] } | { refused: string } {
  const refused = addRefusal(content, parent, type);
  if (refused) return { refused };
  const block = newBlock(type, {
    blockIds: idsIn(content.blocks),
    optionIds: optionIdsIn(content.blocks),
    keys,
  });
  const index = childrenOf(content, parent)?.length ?? 0;
  return {
    content: withChildren(content, parent, (blocks) => [...blocks, block]),
    path: [...parent, index],
  };
}

/** Replaces the block at `path` with `change(block)`. */
export function updateBlock(
  content: BlockScreenContent,
  path: BlockPath,
  change: (block: FunnelBlock) => FunnelBlock,
): BlockScreenContent {
  const parent = path.slice(0, -1);
  const index = path.at(-1);
  return withChildren(content, parent, (blocks) =>
    blocks.map((block, i) => (i === index ? change(block) : block)),
  );
}

/** Why the block at `path` can't be removed, or null if it can. */
export function removeRefusal(content: BlockScreenContent, path: BlockPath): string | null {
  const parent = path.slice(0, -1);
  const siblings = childrenOf(content, parent);
  if (!siblings || siblings.length > 1) return null;
  if (parent.length === 0) return "A screen needs at least one block";
  const container = blockAt(content.blocks, parent);
  return `A ${container?.type ?? "row"} needs at least one block: remove the ${container?.type ?? "row"} instead`;
}

/**
 * The screen without the block at `path` (and the blocks inside it), and without the changes its
 * variations made to them; unchanged if it's the last block of the screen or of its row.
 */
export function removeBlock(node: BlockScreenNode, path: BlockPath): BlockScreenNode {
  if (removeRefusal(node.content, path)) return node;
  const block = blockAt(node.content.blocks, path);
  if (!block) return node;
  const gone = idsIn([block]);
  const index = path.at(-1);
  const content = withChildren(node.content, path.slice(0, -1), (blocks) =>
    blocks.filter((_, i) => i !== index),
  );
  return withVariantContents({ ...node, content }, (variant) => {
    if (!variant.blocks) return variant;
    const blocks = Object.fromEntries(
      Object.entries(variant.blocks).filter(([id]) => !gone.has(id)),
    );
    return tidyVariant({ ...variant, blocks });
  });
}

/** Moves the block at `path` one place up (−1) or down (+1) among its siblings. */
export function moveBlock(
  content: BlockScreenContent,
  path: BlockPath,
  by: -1 | 1,
): BlockScreenContent {
  const from = path.at(-1);
  if (from === undefined) return content;
  return withChildren(content, path.slice(0, -1), (blocks) => {
    const to = from + by;
    if (to < 0 || to >= blocks.length) return blocks;
    const [block] = blocks.splice(from, 1);
    if (block) blocks.splice(to, 0, block);
    return blocks;
  });
}

// ---------- Options ----------

/** Adds an option to the options block at `path`: an id no option on the screen has. */
export function addOption(content: BlockScreenContent, path: BlockPath): BlockScreenContent {
  const optionIds = optionIdsIn(content.blocks);
  return updateBlock(content, path, (block) => {
    if (block.type !== "options") return block;
    const id = uniqueId(optionIds, "option");
    const value = uniqueId(new Set(block.options.map((option) => option.value)), id);
    return {
      ...block,
      options: [...block.options, { id, value, label: `Option ${block.options.length + 1}` }],
    };
  });
}

/**
 * The screen without an option of the options block at `path`, and without every mention of it:
 * its route rules (a rule left naming nothing goes, and routing with the last) and the
 * variations' changes to it.
 */
export function removeOption(
  node: BlockScreenNode,
  path: BlockPath,
  optionId: string,
): BlockScreenNode {
  const block = blockAt(node.content.blocks, path);
  if (block?.type !== "options") return node;
  const content = updateBlock(node.content, path, () => {
    const next: OptionsBlock = {
      ...block,
      options: block.options.filter((option) => option.id !== optionId),
    };
    if (block.route) {
      const rules = block.route.rules
        .map((rule) => ({ ...rule, when: rule.when.filter((id) => id !== optionId) }))
        .filter((rule) => rule.when.length > 0);
      if (rules.length > 0) next.route = { rules };
      else delete next.route;
    }
    return next;
  });
  return withVariantContents({ ...node, content }, (variant) => {
    const override = variant.blocks?.[block.id];
    if (!override?.options || !Object.hasOwn(override.options, optionId)) return variant;
    const options = Object.fromEntries(
      Object.entries(override.options).filter(([id]) => id !== optionId),
    );
    return tidyVariant({
      ...variant,
      blocks: { ...variant.blocks, [block.id]: tidyOverride({ ...override, options }) },
    });
  });
}

/**
 * Routing on or off. A single choice routes by its answer (an exit per option); a multiple choice
 * starts with one rule per option, each its own exit (more rules are set in the JSON).
 */
export function setRouting(block: OptionsBlock, on: boolean): OptionsBlock {
  const next: OptionsBlock = { ...block };
  if (block.mode === "single") {
    if (on) next.routeByAnswer = true;
    else delete next.routeByAnswer;
    return next;
  }
  if (!on) {
    delete next.route;
    return next;
  }
  const exits = new Set([NEXT_EXIT, ELSE_EXIT]);
  const rules = block.options.map((option) => {
    const exit = uniqueId(exits, option.id);
    exits.add(exit);
    return { exit, when: [option.id] };
  });
  return { ...next, route: { rules } };
}

/**
 * After the screen `nodeId` changed its exits (routing on or off), each exit that leads nowhere
 * leads where it led in `before`, else where the screen's Continue led, else where its first exit
 * did: nobody's path is cut by switching routing.
 */
export function followExits(
  before: FunnelDefinitionV2,
  nodeId: string,
): (after: FunnelDefinitionV2) => FunnelDefinitionV2 {
  const old = before.edges.filter((edge) => edge.from === nodeId);
  const fallback = old.find((edge) => edge.exit === NEXT_EXIT) ?? old[0];
  return (after) => {
    const node = Object.hasOwn(after.nodes, nodeId) ? after.nodes[nodeId] : undefined;
    if (!node) return after;
    return nodeExits(node).reduce((def, exit) => {
      if (def.edges.some((edge) => edge.from === nodeId && edge.exit === exit)) return def;
      const target = old.find((edge) => edge.exit === exit) ?? fallback;
      return target ? connect(def, nodeId, exit, target.to, target.variant) : def;
    }, after);
  };
}

// ---------- Variations ----------

type BlockOverride = NonNullable<BlockVariantContent["blocks"]>[string];
export type OverrideField = keyof BlockOverride;
type OptionOverride = NonNullable<BlockOverride["options"]>[string];
export type OptionOverrideField = keyof OptionOverride;

/**
 * What a variation may change on each block type: copy and looks only. The shared schema's own
 * list (funnel-block-screen.ts) isn't exported; blocks-model.test.ts checks this one against it.
 */
export const OVERRIDABLE: Record<FunnelBlockType, readonly OverrideField[]> = {
  heading: ["text", "color"],
  text: ["text", "color"],
  image: ["image"],
  video: ["video"],
  button: ["label"],
  options: ["options"],
  input: [],
  chart: [],
  progress: [],
  spacer: [],
  custom: [],
  row: [],
  stack: [],
};

const isEmpty = (record: object | undefined) =>
  record === undefined || Object.keys(record).length === 0;

function tidyOverride(override: BlockOverride): BlockOverride {
  const next = { ...override };
  if (next.options && isEmpty(next.options)) delete next.options;
  return next;
}

/** A variation's content without empty records: a change cleared leaves nothing behind. */
function tidyVariant(content: BlockVariantContent): BlockVariantContent {
  const next: BlockVariantContent = { ...content };
  if (next.blocks) {
    const blocks = Object.fromEntries(
      Object.entries(next.blocks).filter(([, override]) => !isEmpty(override)),
    );
    if (isEmpty(blocks)) delete next.blocks;
    else next.blocks = blocks;
  }
  if (isEmpty(next.screen)) delete next.screen;
  return next;
}

function withVariantContents(
  node: BlockScreenNode,
  change: (content: BlockVariantContent, id: string) => BlockVariantContent,
): BlockScreenNode {
  if (!node.variants) return node;
  return {
    ...node,
    variants: node.variants.map((variant) => ({
      ...variant,
      content: change(variant.content, variant.id),
    })),
  } as BlockScreenNode;
}

const inVariant = (
  node: BlockScreenNode,
  variantId: string,
  change: (content: BlockVariantContent) => BlockVariantContent,
) =>
  withVariantContents(node, (content, id) =>
    id === variantId ? tidyVariant(change(content)) : content,
  );

/** Variation `variantId` changes `field` of block `blockId` to `value` (undefined: no longer). */
export function setBlockOverride<F extends OverrideField>(
  node: BlockScreenNode,
  variantId: string,
  blockId: string,
  field: F,
  value: BlockOverride[F] | undefined,
): BlockScreenNode {
  return inVariant(node, variantId, (content) => {
    const override: BlockOverride = { ...content.blocks?.[blockId] };
    if (value === undefined) delete override[field];
    else override[field] = value;
    return { ...content, blocks: { ...content.blocks, [blockId]: tidyOverride(override) } };
  });
}

/** Variation `variantId` changes `field` of option `optionId` of block `blockId`. */
export function setOptionOverride<F extends OptionOverrideField>(
  node: BlockScreenNode,
  variantId: string,
  blockId: string,
  optionId: string,
  field: F,
  value: OptionOverride[F] | undefined,
): BlockScreenNode {
  return inVariant(node, variantId, (content) => {
    const override: BlockOverride = { ...content.blocks?.[blockId] };
    const option: OptionOverride = { ...override.options?.[optionId] };
    if (value === undefined) delete option[field];
    else option[field] = value;
    const options = { ...override.options, [optionId]: option };
    if (isEmpty(option)) delete options[optionId];
    return {
      ...content,
      blocks: { ...content.blocks, [blockId]: tidyOverride({ ...override, options }) },
    };
  });
}

/** Variation `variantId` shows the screen on `background` (undefined: the screen's own). */
export function setScreenBackgroundOverride(
  node: BlockScreenNode,
  variantId: string,
  background: ThemeColorToken | undefined,
): BlockScreenNode {
  return inVariant(node, variantId, (content) => {
    const screen = { ...content.screen };
    if (background === undefined) delete screen.background;
    else screen.background = background;
    return { ...content, screen };
  });
}
