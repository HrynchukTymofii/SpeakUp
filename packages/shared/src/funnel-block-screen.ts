import { z } from "zod";
import {
  BlockIdSchema,
  BlockScreenContentSchema,
  BlockVideoSourceSchema,
  CUSTOM_BLOCKS,
  isContainerBlock,
  isRoutingOptions,
  walkBlocks,
  type BlockScreenContent,
  type FunnelBlock,
  type FunnelBlockType,
  type OptionsBlock,
} from "./funnel-blocks.js";
import { FunnelRuleSchema, TemplateTextSchema } from "./funnel-definition.js";
import type { FunnelQuestionInfo } from "./funnel-graph.js";
import type { FunnelSessionAnswers } from "./funnel.js";
import {
  ELSE_EXIT,
  FunnelImageSchema,
  FunnelSectionSchema,
  FunnelTemplateOptionSchema,
  layout,
  NEXT_EXIT,
  ScreenNameSchema,
  VariantIdSchema,
} from "./funnel-node-parts.js";
import { ThemeColorTokenSchema } from "./funnel-theme.js";

/**
 * A block screen as a funnel node (issue #137): `{ template: "blocks", content, variants? }` with
 * the same screen fields as a template node (funnel-templates.ts), which registers it in
 * FunnelNodeSchema and dispatches exits and variations to the helpers here.
 */
export const BLOCKS_TEMPLATE = "blocks";

// ---------- Variants ----------

/** What a variant may change on one option: its copy and picture, never its id or value. */
const OptionOverrideSchema = z.strictObject({
  label: FunnelTemplateOptionSchema.shape.label.optional(),
  image: FunnelImageSchema.optional(),
  hint: FunnelTemplateOptionSchema.shape.hint,
  reaction: FunnelTemplateOptionSchema.shape.reaction,
});

/**
 * One block's changes. Which fields a block type takes is OVERRIDABLE; the node checks it, since
 * only the node knows each id's block.
 */
const BlockOverrideSchema = z.strictObject({
  text: TemplateTextSchema.optional(),
  color: ThemeColorTokenSchema.optional(),
  image: FunnelImageSchema.optional(),
  /** A whole new video source (replaces src/asset, poster and alt). */
  video: BlockVideoSourceSchema.optional(),
  label: FunnelTemplateOptionSchema.shape.label.max(40).optional(),
  options: z.record(z.string().min(1).max(64), OptionOverrideSchema).optional(),
});
type BlockOverride = z.infer<typeof BlockOverrideSchema>;

/** Copy and looks only: never options, questions, actions or layout, so exits can't change. */
const OVERRIDABLE: Record<FunnelBlockType, readonly (keyof BlockOverride)[]> = {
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

/** A variant: changes per block id (and per option id inside), and the screen's background. */
export const BlockVariantContentSchema = z.strictObject({
  blocks: z.record(BlockIdSchema, BlockOverrideSchema).optional(),
  screen: z.strictObject({ background: ThemeColorTokenSchema.optional() }).optional(),
});
export type BlockVariantContent = z.infer<typeof BlockVariantContentSchema>;

/**
 * How many things a block variation changes. A new one changes nothing yet: a draft may hold it
 * (the editor adds it, then the admin edits it), but publishing refuses it (checkGraphRules).
 */
export const blockVariantChanges = (content: BlockVariantContent) =>
  Object.keys(content.blocks ?? {}).length + Object.keys(content.screen ?? {}).length;

/** As funnel-templates.ts variantEntry: the default has no rule. */
const BlockVariantEntrySchema = z
  .strictObject({
    id: VariantIdSchema,
    when: FunnelRuleSchema.optional(),
    default: z.literal(true).optional(),
    content: BlockVariantContentSchema,
  })
  .superRefine((variant, ctx) => {
    if (variant.default && variant.when) {
      ctx.addIssue({
        code: "custom",
        path: ["when"],
        message: "The default variation has no rule: it shows when nothing else is picked",
      });
    }
  });

function mergeBlock(block: FunnelBlock, override: BlockOverride | undefined): FunnelBlock {
  if (!override) return block;
  const { options, video, ...copy } = override;
  let merged = { ...block, ...copy } as FunnelBlock;
  if (video && merged.type === "video") {
    const { src: _src, asset: _asset, poster: _poster, ...rest } = merged;
    merged = { ...rest, ...video };
  }
  if (options && merged.type === "options") {
    merged = {
      ...merged,
      options: merged.options.map((option) => ({ ...option, ...options[option.id] })),
    };
  }
  return merged;
}

function mergeBlocks(
  blocks: readonly FunnelBlock[],
  overrides: Record<string, BlockOverride>,
): FunnelBlock[] {
  return blocks.map((block) => {
    const merged = mergeBlock(block, overrides[block.id]);
    return isContainerBlock(merged)
      ? { ...merged, blocks: mergeBlocks(merged.blocks, overrides) }
      : merged;
  });
}

function mergeVariant(base: BlockScreenContent, variant: BlockVariantContent): BlockScreenContent {
  return {
    ...base,
    ...variant.screen,
    blocks: mergeBlocks(base.blocks, variant.blocks ?? {}),
  };
}

const blocksById = (content: BlockScreenContent) => {
  const byId = new Map<string, { block: FunnelBlock; path: (string | number)[] }>();
  walkBlocks(content.blocks, (block, path) => byId.set(block.id, { block, path }));
  return byId;
};

/** A content path ("blocks", 2, "blocks", 0, "text") as the variant's ("title", "text"). */
function variantPath(content: BlockScreenContent, path: readonly PropertyKey[]) {
  let blocks: readonly FunnelBlock[] | undefined = content.blocks;
  let found: { block: FunnelBlock; rest: PropertyKey[] } | undefined;
  for (let i = 0; i + 1 < path.length && blocks; i += 2) {
    if (path[i] !== "blocks" || typeof path[i + 1] !== "number") break;
    const block: FunnelBlock | undefined = blocks[path[i + 1] as number];
    if (!block) break;
    found = { block, rest: path.slice(i + 2) };
    blocks = isContainerBlock(block) ? block.blocks : undefined;
  }
  if (!found) return [...path];
  const { block, rest } = found;
  if (block.type === "options" && rest[0] === "options" && typeof rest[1] === "number") {
    const option = block.options[rest[1]];
    if (option) return ["blocks", block.id, "options", option.id, ...rest.slice(2)];
  }
  return ["blocks", block.id, ...rest];
}

// ---------- Node ----------

export const BlockScreenNodeSchema = z
  .strictObject({
    template: z.literal(BLOCKS_TEMPLATE),
    name: ScreenNameSchema.optional(),
    content: BlockScreenContentSchema,
    variants: z.array(BlockVariantEntrySchema).min(1).max(10).optional(),
    showIf: FunnelRuleSchema.optional(),
    section: FunnelSectionSchema.optional(),
    ...layout,
  })
  .superRefine((node, ctx) => {
    if (!node.variants) return;
    // A broken base already has its issues: re-checking each merged variant would only repeat
    // them once per variant, so only the variant's own references are checked then.
    const baseValid = BlockScreenContentSchema.safeParse(node.content).success;
    const byId = blocksById(node.content);
    node.variants.forEach((variant, i) => {
      const at = ["variants", i, "content"];
      let wrong = false;
      const issue = (path: PropertyKey[], message: string) => {
        wrong = true;
        ctx.addIssue({ code: "custom", path: [...at, ...path], message });
      };
      for (const [blockId, override] of Object.entries(variant.content.blocks ?? {})) {
        const found = byId.get(blockId);
        if (!found) {
          issue(["blocks", blockId], `No block "${blockId}" on this screen`);
          continue;
        }
        const { block } = found;
        const allowed = OVERRIDABLE[block.type];
        for (const field of Object.keys(override) as (keyof BlockOverride)[]) {
          if (!allowed.includes(field)) {
            issue(["blocks", blockId, field], `A ${block.type} block can't change "${field}"`);
          }
        }
        if (override.options && block.type === "options") {
          const ids = new Set(block.options.map((option) => option.id));
          for (const optionId of Object.keys(override.options)) {
            if (!ids.has(optionId)) {
              issue(["blocks", blockId, "options", optionId], `No option "${optionId}" here`);
            }
          }
        }
      }
      if (wrong || !baseValid) return;
      // The merged screen must still be a valid screen (a heading's length, a link's target...).
      const merged = BlockScreenContentSchema.safeParse(
        mergeVariant(node.content, variant.content),
      );
      if (merged.success) return;
      for (const problem of merged.error.issues) {
        issue(variantPath(node.content, problem.path), problem.message);
      }
    });
  });
export type BlockScreenNode = z.infer<typeof BlockScreenNodeSchema>;

export const isBlockScreen = <N extends { template: string }>(
  node: N | undefined,
): node is Extract<N, { template: typeof BLOCKS_TEMPLATE }> =>
  node !== undefined && node.template === BLOCKS_TEMPLATE;

/**
 * The content a block screen shows with variation `variantId`: that variation's changes merged
 * by block id and option id over the base (the base for none or an unknown id).
 */
export function blockVariantContent(
  node: Pick<BlockScreenNode, "content" | "variants">,
  variantId: string | undefined,
): BlockScreenContent {
  const variant = node.variants?.find((v) => v.id === variantId);
  return variant ? mergeVariant(node.content, variant.content) : node.content;
}

/**
 * What a block screen is called when it has no name of its own (the editor's board, the screen
 * library): its first heading's text, without the `**bold**` and `*accent*` marks. None when it
 * has no heading.
 */
export function blockScreenTitle(content: BlockScreenContent): string | undefined {
  let title: string | undefined;
  walkBlocks(content.blocks, (block) => {
    if (title === undefined && block.type === "heading") {
      title = block.text
        .replace(/\*\*(.+?)\*\*/g, "$1")
        .replace(/\*([^*]+?)\*/g, "$1")
        .trim();
    }
  });
  return title || undefined;
}

// ---------- Questions and exits ----------

/** A question a block screen asks (FunnelQuestionInfo; `text` for a typed answer). */
export type BlockScreenQuestionInfo = FunnelQuestionInfo;

/** Every question a block screen asks, in screen order. */
export function blockScreenQuestions(
  nodeId: string,
  node: Pick<BlockScreenNode, "content">,
): BlockScreenQuestionInfo[] {
  const questions: BlockScreenQuestionInfo[] = [];
  walkBlocks(node.content.blocks, (block, path) => {
    const at = (...rest: (string | number)[]) => ["nodes", nodeId, "content", ...path, ...rest];
    if (block.type === "options") {
      questions.push({
        nodeId,
        question: block.question,
        kind: block.mode,
        values: block.options.map((option) => option.value),
        path: at("question"),
      });
    } else if (block.type === "input" && block.question) {
      questions.push({
        nodeId,
        question: block.question,
        kind: "text",
        values: null,
        path: at("question"),
      });
    } else if (block.type === "custom" && block.component === "minutes_dials") {
      const parsed = CUSTOM_BLOCKS.minutes_dials.safeParse(block.props);
      if (!parsed.success) return;
      const props = parsed.data;
      questions.push({
        nodeId,
        question: props.question,
        kind: "single",
        values: props.minutes.map(String),
        path: at("props", "question"),
      });
    }
  });
  return questions;
}

function routingBlock(content: BlockScreenContent): OptionsBlock | undefined {
  let found: OptionsBlock | undefined;
  walkBlocks(content.blocks, (block) => {
    if (!found && isRoutingOptions(block)) found = block;
  });
  return found;
}

function exitButtonExits(content: BlockScreenContent): string[] {
  const exits: string[] = [];
  walkBlocks(content.blocks, (block) => {
    if (block.type === "button" && block.action.type === "exit") exits.push(block.action.exit);
  });
  return exits;
}

/**
 * A block screen's exits: one per option of a single choice that routes, or the rules' exits and
 * "else" of a multiple choice that routes, else "next"; then each exit button's exit.
 */
export function blockScreenExits(content: BlockScreenContent): string[] {
  const routing = routingBlock(content);
  const exits = !routing
    ? [NEXT_EXIT]
    : routing.mode === "single"
      ? routing.options.map((option) => option.id)
      : [...(routing.route?.rules.map((rule) => rule.exit) ?? []), ELSE_EXIT];
  for (const exit of exitButtonExits(content)) if (!exits.includes(exit)) exits.push(exit);
  return exits;
}

/**
 * The exit a skipped block screen (its `showIf` is false) is passed through, as `skippedExit`
 * (funnel-templates.ts): "else" for a multiple choice that routes (nothing was picked, so no rule
 * matches), else its first exit.
 */
export function blockScreenSkippedExit(content: BlockScreenContent): string | undefined {
  const routing = routingBlock(content);
  return routing?.mode === "multi" ? ELSE_EXIT : blockScreenExits(content)[0];
}

/**
 * Does the screen ask for the email (a required email input)? Then it is the funnel's email gate.
 * Only a required one counts: the renderer lets a visitor pass an optional input empty, and the
 * gate stands in for sign-up, so a path through it must always leave an email behind. That holds
 * because nothing else on such a screen may leave it (BlockScreenContentSchema refuses exit
 * buttons, self-advancing progress and custom blocks that move on there) and the renderer ignores
 * a submit while the email isn't valid.
 */
export function blockScreenAsksEmail(content: BlockScreenContent): boolean {
  let asks = false;
  walkBlocks(content.blocks, (block) => {
    if (block.type === "input" && block.kind === "email" && block.required === true) asks = true;
  });
  return asks;
}

/**
 * The exit the visitor takes: the exit button they pressed, else the routing answer's exit (as
 * exitTaken in funnel-templates.ts), else "next". Undefined when the answer it needs is missing
 * or the pressed exit isn't one of this screen's buttons.
 */
export function blockScreenExitTaken(
  content: BlockScreenContent,
  answers: FunnelSessionAnswers,
  pressedExit?: string,
): string | undefined {
  if (pressedExit !== undefined) {
    return exitButtonExits(content).includes(pressedExit) ? pressedExit : undefined;
  }
  const routing = routingBlock(content);
  if (!routing) return NEXT_EXIT;
  const answer = answers[routing.question.key];
  if (routing.mode === "single") {
    return routing.options.find((option) => option.value === answer)?.id;
  }
  if (!Array.isArray(answer) || answer.length === 0) return undefined;
  const picked = new Set(
    routing.options.filter((option) => answer.includes(option.value)).map((option) => option.id),
  );
  return (
    routing.route?.rules.find((rule) => rule.when.some((id) => picked.has(id)))?.exit ?? ELSE_EXIT
  );
}
