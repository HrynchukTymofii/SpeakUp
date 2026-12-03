import { z } from "zod";
import { FunnelAssetIdSchema } from "./funnel-assets.js";
import { TemplateTextSchema } from "./funnel-definition.js";
import { FunnelQuestionKeySchema } from "./funnel.js";
import {
  ELSE_EXIT,
  FunnelImageSchema,
  FunnelQuestionSchema,
  FunnelTemplateOptionSchema,
  NEXT_EXIT,
  type FunnelTemplateOption,
} from "./funnel-node-parts.js";
import { ThemeColorTokenSchema, ThemeRadiusSchema, ThemeSizeSchema } from "./funnel-theme.js";

/**
 * Block screens (issue #137): a screen built from a short list of blocks (heading, text, image,
 * options, button…) instead of a fixed template. Every look is a theme token (funnel-theme.ts) and
 * every length is a whole number of px in a fixed range, so a stored screen can never carry CSS,
 * class names, markup or raw colours. Anything the blocks can't express is a `custom` block: a
 * named component from a closed registry, written in code, whose props are checked here.
 *
 * funnel-block-screen.ts wraps this in a node (`template: "blocks"`), one of FunnelNodeSchema's.
 */

// ---------- Limits ----------

/** Most blocks on one screen, counting those inside rows and stacks. */
export const BLOCKS_MAX = 40;
/** How deep rows and stacks may nest: a stack inside a row is 2. */
export const ROW_MAX_DEPTH = 2;
export const ROW_MAX_ITEMS = 6;
export const STACK_MAX_ITEMS = 12;
export const MARGIN_PX_MAX = 240;
export const PADDING_PX_MAX = 120;
export const GAP_PX_MAX = 120;
/** Most questions (options blocks, text inputs, question-asking custom blocks) on one screen. */
export const SCREEN_QUESTIONS_MAX = 5;
/** Longest typed answer: answers are short labels, never free-form essays or personal data. */
export const TEXT_INPUT_MAX_LENGTH = 64;
export const HEADING_MAX_LENGTH = 300;

// ---------- Pieces ----------

const px = (max: number) => z.number().int().min(0).max(max);

/** Outer space per side: px, or "auto" to push the block away (a button pinned to the bottom). */
const MarginValueSchema = z.union([px(MARGIN_PX_MAX), z.literal("auto")]);
export const BlockMarginSchema = z.strictObject({
  top: MarginValueSchema.optional(),
  right: MarginValueSchema.optional(),
  bottom: MarginValueSchema.optional(),
  left: MarginValueSchema.optional(),
});
export const BlockPaddingSchema = z.strictObject({
  top: px(PADDING_PX_MAX).optional(),
  right: px(PADDING_PX_MAX).optional(),
  bottom: px(PADDING_PX_MAX).optional(),
  left: px(PADDING_PX_MAX).optional(),
});
const GapSchema = px(GAP_PX_MAX);

export const BlockIdSchema = z.string().regex(/^[a-z0-9-]{1,64}$/);

/** The line icons a block may show (drawn by the displayer); a short list on purpose. */
export const BLOCK_ICONS = [
  "lock",
  "gift",
  "clock",
  "check",
  "close",
  "minus",
  "arrow-right",
  "star",
  "mic",
  "sparkle",
] as const;
export const BlockIconSchema = z.enum(BLOCK_ICONS);

const WeightSchema = z.enum(["regular", "medium", "bold"]);
const AlignSchema = z.enum(["start", "center", "end"]);

/**
 * A path on this site ("/legal/terms#refunds"). Never a full URL, `//host`, or a scheme such as
 * `javascript:`, so a funnel can't send visitors elsewhere or run script through a link.
 */
const RELATIVE_HREF = /^\/(?![/\\])[A-Za-z0-9\-._~%!$&'*+,;=:@/?#]*$/;
export const RelativeHrefSchema = z
  .string()
  .max(300)
  .regex(RELATIVE_HREF, "Use a path on this site, like /legal/terms");

/** `[label](href)` in text. */
const LINK = /\[[^\]]*\]\(([^)]*)\)/g;

/** Text with `*accent*` and `**bold**`; links only where `links` is true, and then only paths. */
const inlineText = (max: number, links: boolean) =>
  TemplateTextSchema.max(max).superRefine((text, ctx) => {
    for (const [, href = ""] of text.matchAll(LINK)) {
      if (!links) {
        ctx.addIssue({ code: "custom", message: "Links aren't allowed here" });
      } else if (!RELATIVE_HREF.test(href)) {
        ctx.addIssue({ code: "custom", message: `Link "${href}" isn't a path on this site` });
      }
    }
  });

const PlainLabelSchema = FunnelTemplateOptionSchema.shape.label;
const AltTextSchema = FunnelImageSchema.shape.alt;
/** A video the site ships: a path under its public folder, .mp4 or .webm, no "..". */
export const VIDEO_PATH = /^\/[a-z0-9_-]+(?:\/[a-z0-9_-]+)*\.(?:mp4|webm)$/i;
/** An image the site ships (as funnel-templates.ts, whose pattern isn't exported). */
export const IMAGE_PATH = /^\/[a-z0-9_-]+(?:\/[a-z0-9_-]+)*\.(?:png|jpe?g|webp|avif|svg)$/i;

/** Exit names an exit button may use: like option ids, but never the reserved ones. */
const ExitNameSchema = z
  .string()
  .regex(/^[a-z0-9-]{1,64}$/)
  .refine((exit) => exit !== NEXT_EXIT && exit !== ELSE_EXIT, {
    message: `"${NEXT_EXIT}" and "${ELSE_EXIT}" are reserved exits`,
  });

const base = {
  id: BlockIdSchema,
  margin: BlockMarginSchema.optional(),
  padding: BlockPaddingSchema.optional(),
};

type Issue = (path: (string | number)[], message: string) => void;
const issuesOf =
  (ctx: z.RefinementCtx): Issue =>
  (path, message) =>
    ctx.addIssue({ code: "custom", path, message });

// ---------- Content blocks ----------

const HeadingBlockSchema = z.strictObject({
  type: z.literal("heading"),
  ...base,
  text: inlineText(HEADING_MAX_LENGTH, false),
  level: z.union([z.literal(1), z.literal(2), z.literal(3)]).optional(),
  size: ThemeSizeSchema.optional(),
  weight: WeightSchema.optional(),
  color: ThemeColorTokenSchema.optional(),
  align: AlignSchema.optional(),
});

const TextBlockSchema = z.strictObject({
  type: z.literal("text"),
  ...base,
  text: inlineText(1000, true),
  style: z.enum(["body", "small", "quote", "label"]).optional(),
  color: ThemeColorTokenSchema.optional(),
  align: AlignSchema.optional(),
  icon: BlockIconSchema.optional(),
});

const ImageBlockSchema = z.strictObject({
  type: z.literal("image"),
  ...base,
  image: FunnelImageSchema,
  shape: z.enum(["rect", "round"]).optional(),
  radius: ThemeRadiusSchema.optional(),
  fit: z.enum(["contain", "cover"]).optional(),
  maxWidth: ThemeSizeSchema.optional(),
});

/**
 * A muted looping video: a file the site ships (`src`) or an uploaded one (`asset`), exactly one.
 * The poster is shown before it plays and instead of it when motion is reduced.
 */
const videoSource = {
  src: z.string().max(300).regex(VIDEO_PATH, "Use a video path on this site").optional(),
  asset: FunnelAssetIdSchema.optional(),
  poster: z
    .union([FunnelAssetIdSchema, z.string().max(300).regex(IMAGE_PATH, "Use an image path")])
    .optional(),
  alt: AltTextSchema,
};
function checkVideoSource(video: { src?: string; asset?: string }, ctx: z.RefinementCtx): void {
  if ((video.src === undefined) === (video.asset === undefined)) {
    ctx.addIssue({
      code: "custom",
      path: video.src === undefined ? ["asset"] : ["src"],
      message: "Use a path on this site or an uploaded video: exactly one",
    });
  }
}
/** A video's source on its own (what a variant may swap in). */
export const BlockVideoSourceSchema = z.strictObject(videoSource).superRefine(checkVideoSource);
export type BlockVideoSource = z.infer<typeof BlockVideoSourceSchema>;

const VideoBlockSchema = z
  .strictObject({ type: z.literal("video"), ...base, ...videoSource })
  .superRefine(checkVideoSource);

const ButtonActionSchema = z.discriminatedUnion("type", [
  z.strictObject({ type: z.literal("next") }),
  /** Leaves the screen by its own exit (a "Skip" next to the questions). */
  z.strictObject({ type: z.literal("exit"), exit: ExitNameSchema }),
  z.strictObject({ type: z.literal("link"), href: RelativeHrefSchema }),
]);

const ButtonBlockSchema = z.strictObject({
  type: z.literal("button"),
  ...base,
  label: PlainLabelSchema.max(40),
  variant: z.enum(["primary", "secondary", "ghost"]).optional(),
  icon: BlockIconSchema.optional(),
  action: ButtonActionSchema,
});

// ---------- Questions ----------

const BlockOptionSchema = FunnelTemplateOptionSchema.extend({ icon: BlockIconSchema.optional() });
export type BlockOption = z.infer<typeof BlockOptionSchema>;

const MultiRouteRuleSchema = z.strictObject({
  exit: ExitNameSchema,
  when: z.array(z.string().min(1).max(64)).min(1).max(20),
});

/** Ids and values unique, at most one date picker (as funnel-templates.ts checkOptions). */
function checkOptions(options: readonly FunnelTemplateOption[], issue: Issue): void {
  const ids = new Set<string>();
  const values = new Set<string>();
  let datePicker = false;
  options.forEach((option, i) => {
    if (ids.has(option.id)) issue(["options", i, "id"], "Duplicate option id");
    if (values.has(option.value)) issue(["options", i, "value"], "Duplicate option value");
    if (option.pickDate && datePicker) {
      issue(["options", i, "pickDate"], "Only one option opens the date picker");
    }
    ids.add(option.id);
    values.add(option.value);
    datePicker ||= option.pickDate === true;
  });
}

/**
 * A question with options. Single: one pick, optionally `autoAdvance` (leaves on the tap) and
 * `routeByAnswer` (one exit per option id). Multi: several picks, optionally `max` and `route`
 * (the first rule naming a picked option decides the exit, else "else").
 */
const OptionsBlockSchema = z
  .strictObject({
    type: z.literal("options"),
    ...base,
    mode: z.enum(["single", "multi"]),
    question: FunnelQuestionSchema,
    options: z.array(BlockOptionSchema).min(1).max(20),
    layout: z.enum(["list", "grid", "chips", "yesno"]).optional(),
    columns: z.number().int().min(1).max(3).optional(),
    imageStyle: z.enum(["tile", "art", "card", "round"]).optional(),
    autoAdvance: z.boolean().optional(),
    routeByAnswer: z.boolean().optional(),
    max: z.number().int().min(1).max(20).optional(),
    route: z.strictObject({ rules: z.array(MultiRouteRuleSchema).min(1).max(20) }).optional(),
  })
  .superRefine((block, ctx) => {
    const issue = issuesOf(ctx);
    checkOptions(block.options, issue);
    if (block.columns !== undefined && block.layout !== "grid") {
      issue(["columns"], "Columns only apply to a grid");
    }
    if (block.mode === "single") {
      if (block.max !== undefined) issue(["max"], "Only a multiple choice has a maximum");
      if (block.route) issue(["route"], "A single choice routes with routeByAnswer");
      return;
    }
    if (block.autoAdvance !== undefined) issue(["autoAdvance"], "Only a single choice advances");
    if (block.routeByAnswer !== undefined) {
      issue(["routeByAnswer"], "A multiple choice routes with route rules");
    }
    if (block.layout === "yesno") issue(["layout"], "Yes/no is a single choice");
    block.options.forEach((option, i) => {
      if (option.reaction) issue(["options", i, "reaction"], "Reactions are for single choice");
      if (option.pickDate) issue(["options", i, "pickDate"], "Date picks are for single choice");
    });
    if (block.max !== undefined && block.max > block.options.length) {
      issue(["max"], `Can't be more than the ${block.options.length} options`);
    }
    const ids = new Set(block.options.map((option) => option.id));
    const exits = new Set<string>();
    block.route?.rules.forEach((rule, i) => {
      const at = ["route", "rules", i];
      if (exits.has(rule.exit))
        issue([...at, "exit"], `Exit "${rule.exit}" is used by another rule`);
      exits.add(rule.exit);
      rule.when.forEach((id, j) => {
        if (!ids.has(id)) issue([...at, "when", j], `"${id}" is not an option of this block`);
      });
    });
  });

/**
 * A typed answer. `text` saves a short answer under its question; `email` is the lead email
 * (saved with the lead, never as an answer), so it has no question.
 */
const InputBlockSchema = z
  .strictObject({
    type: z.literal("input"),
    ...base,
    kind: z.enum(["text", "email"]),
    label: PlainLabelSchema.max(80).optional(),
    placeholder: PlainLabelSchema.max(80).optional(),
    required: z.boolean().optional(),
    question: FunnelQuestionSchema.optional(),
    maxLength: z.number().int().min(1).max(TEXT_INPUT_MAX_LENGTH).optional(),
  })
  .superRefine((block, ctx) => {
    const issue = issuesOf(ctx);
    if (block.kind === "text") {
      if (!block.question) issue(["question"], "A text input saves under a question");
      if (block.maxLength === undefined) issue(["maxLength"], "Set the longest answer");
    } else {
      if (block.question) issue(["question"], "The email is the lead's, not an answer");
      if (block.maxLength !== undefined) issue(["maxLength"], "An email's length is fixed");
    }
  });

// ---------- Display ----------

const ChartLabelSchema = TemplateTextSchema.max(60);
const ChartBlockSchema = z.strictObject({
  type: z.literal("chart"),
  ...base,
  /** growth: one rising curve; compare: with practice vs without. */
  kind: z.enum(["growth", "compare"]),
  startLabel: ChartLabelSchema,
  endLabel: ChartLabelSchema,
  axisLabels: z.array(ChartLabelSchema).min(2).max(4),
  caption: TemplateTextSchema.optional(),
});

/** A timed bar or ring that ticks off its items ("Reading your answers…"). */
const ProgressBlockSchema = z.strictObject({
  type: z.literal("progress"),
  ...base,
  style: z.enum(["bar", "ring"]),
  items: z.array(TemplateTextSchema.max(120)).min(1).max(5),
  durationMs: z.number().int().min(1000).max(20_000),
  advanceWhenDone: z.boolean().optional(),
});

const SpacerBlockSchema = z.strictObject({
  type: z.literal("spacer"),
  ...base,
  height: MarginValueSchema,
});

// ---------- Custom blocks ----------

const CommitSlideSchema = TemplateTextSchema.max(200);

/**
 * Components written in code for what blocks can't express (a counter that reads the answers,
 * dials, the plan summary). Each takes only the small, strict props below; adding one is a code
 * change, never data.
 */
export const CUSTOM_BLOCKS = {
  /** The research line picked by the visitor's situation (fallback: another answer). */
  science_quote: z.strictObject({
    from: FunnelQuestionKeySchema,
    fallback: FunnelQuestionKeySchema.optional(),
  }),
  /** "What you hear vs what they hear" figure. */
  own_voice_figure: z.strictObject({}),
  /** Counts up what staying quiet costs, from a numbered answer. */
  quiet_cost_counter: z.strictObject({ answer: FunnelQuestionKeySchema }),
  /** "Your friend would say…" lines chosen by an answer. */
  friend_says: z.strictObject({ answer: FunnelQuestionKeySchema }),
  /** Minutes-a-day dials: asks a question, saving the picked minutes as its answer. */
  minutes_dials: z.strictObject({
    question: FunnelQuestionSchema,
    minutes: z.array(z.number().int().min(1).max(120)).min(2).max(6),
  }),
  /** The plan's end date, worked out from the minutes answer. */
  predict_summary: z.strictObject({ minutesKey: FunnelQuestionKeySchema }),
  /** The plan recap built from the answers. */
  plan_summary: z.strictObject({ goalKey: FunnelQuestionKeySchema }),
  /** Promise slides the visitor taps through. */
  commit_slides: z.strictObject({ slides: z.array(CommitSlideSchema).min(2).max(5) }),
  /** Terms and privacy consent under the first screen. */
  consent_banner: z.strictObject({
    termsHref: RelativeHrefSchema,
    privacyHref: RelativeHrefSchema.optional(),
  }),
} as const;
export type CustomBlockName = keyof typeof CUSTOM_BLOCKS;

/**
 * Custom blocks that never move the visitor on (never call `next`), so they may sit on the email
 * gate. A new component is left out until it is checked: one that moves on could leave the gate
 * without the email.
 */
export const CUSTOM_BLOCKS_THAT_STAY: ReadonlySet<CustomBlockName> = new Set<CustomBlockName>([
  "science_quote",
  "own_voice_figure",
  "quiet_cost_counter",
  "friend_says",
  "minutes_dials",
  "predict_summary",
  "plan_summary",
  "consent_banner",
]);
export const CustomBlockNameSchema = z.enum(
  Object.keys(CUSTOM_BLOCKS) as [CustomBlockName, ...CustomBlockName[]],
);

const CustomBlockSchema = z
  .strictObject({
    type: z.literal("custom"),
    ...base,
    component: CustomBlockNameSchema,
    props: z.record(z.string(), z.unknown()),
  })
  .superRefine((block, ctx) => {
    const result = CUSTOM_BLOCKS[block.component].safeParse(block.props);
    if (result.success) return;
    for (const issue of result.error.issues) {
      ctx.addIssue({ code: "custom", path: ["props", ...issue.path], message: issue.message });
    }
  });

// ---------- Containers ----------

type BlockBase = {
  id: string;
  margin?: z.infer<typeof BlockMarginSchema>;
  padding?: z.infer<typeof BlockPaddingSchema>;
};
export type HeadingBlock = z.infer<typeof HeadingBlockSchema>;
export type TextBlock = z.infer<typeof TextBlockSchema>;
export type ImageBlock = z.infer<typeof ImageBlockSchema>;
export type VideoBlock = z.infer<typeof VideoBlockSchema>;
export type ButtonBlock = z.infer<typeof ButtonBlockSchema>;
export type OptionsBlock = z.infer<typeof OptionsBlockSchema>;
export type InputBlock = z.infer<typeof InputBlockSchema>;
export type ChartBlock = z.infer<typeof ChartBlockSchema>;
export type ProgressBlock = z.infer<typeof ProgressBlockSchema>;
export type SpacerBlock = z.infer<typeof SpacerBlockSchema>;
export type CustomBlock = z.infer<typeof CustomBlockSchema>;

// Written out (not inferred) because they contain blocks. The types allow any nesting; the schema
// allows ROW_MAX_DEPTH levels.
/** Blocks side by side; on a phone they stack unless `stackOnMobile` is false. */
export interface RowBlock extends BlockBase {
  type: "row";
  blocks: FunnelBlock[];
  gap?: number;
  align?: "start" | "center" | "end" | "stretch";
  justify?: "start" | "center" | "end" | "between";
  wrap?: boolean;
  /** Runs edge to edge, past the screen's padding. */
  fullBleed?: boolean;
  /** Widens past the column on a desktop. */
  expandOnDesktop?: boolean;
  stackOnMobile?: boolean;
}
/** A card: blocks one under another on a surface. */
export interface StackBlock extends BlockBase {
  type: "stack";
  blocks: FunnelBlock[];
  gap?: number;
  background?: z.infer<typeof ThemeColorTokenSchema>;
  border?: boolean;
  radius?: z.infer<typeof ThemeRadiusSchema>;
}

export type FunnelBlock =
  | HeadingBlock
  | TextBlock
  | ImageBlock
  | VideoBlock
  | ButtonBlock
  | OptionsBlock
  | InputBlock
  | ChartBlock
  | ProgressBlock
  | SpacerBlock
  | CustomBlock
  | RowBlock
  | StackBlock;
export type FunnelBlockType = FunnelBlock["type"];
export type ContainerBlock = RowBlock | StackBlock;

const rowFields = {
  type: z.literal("row"),
  ...base,
  gap: GapSchema.optional(),
  align: z.enum(["start", "center", "end", "stretch"]).optional(),
  justify: z.enum(["start", "center", "end", "between"]).optional(),
  wrap: z.boolean().optional(),
  fullBleed: z.boolean().optional(),
  expandOnDesktop: z.boolean().optional(),
  stackOnMobile: z.boolean().optional(),
};
const stackFields = {
  type: z.literal("stack"),
  ...base,
  gap: GapSchema.optional(),
  background: ThemeColorTokenSchema.optional(),
  border: z.boolean().optional(),
  radius: ThemeRadiusSchema.optional(),
};

const CONTENT_BLOCK_SCHEMAS = [
  HeadingBlockSchema,
  TextBlockSchema,
  ImageBlockSchema,
  VideoBlockSchema,
  ButtonBlockSchema,
  OptionsBlockSchema,
  InputBlockSchema,
  ChartBlockSchema,
  ProgressBlockSchema,
  SpacerBlockSchema,
  CustomBlockSchema,
] as const;

const isContainerInput = (input: unknown) =>
  typeof input === "object" &&
  input !== null &&
  "type" in input &&
  (input.type === "row" || input.type === "stack");

// The levels are spelled out instead of a recursive schema: ROW_MAX_DEPTH (2) is the structure
// itself, so a stored screen nested 1000 deep fails at level 3 instead of recursing into it.
/** Level 3: inside a container that is inside a container. Content blocks only. */
const DeepestBlockSchema = z.discriminatedUnion("type", CONTENT_BLOCK_SCHEMAS, {
  error: (issue) =>
    issue.code === "invalid_union" && isContainerInput(issue.input)
      ? `Rows and cards nest at most ${ROW_MAX_DEPTH} deep`
      : undefined,
});
/** Level 2: inside a top-level container. Content blocks, or containers of content blocks. */
const InnerBlockSchema = z.discriminatedUnion("type", [
  ...CONTENT_BLOCK_SCHEMAS,
  z.strictObject({
    ...rowFields,
    blocks: z.array(DeepestBlockSchema).min(1).max(ROW_MAX_ITEMS),
  }),
  z.strictObject({
    ...stackFields,
    blocks: z.array(DeepestBlockSchema).min(1).max(STACK_MAX_ITEMS),
  }),
]);

/** A block at the top of a screen (level 1). */
export const FunnelBlockSchema: z.ZodType<FunnelBlock> = z.discriminatedUnion("type", [
  ...CONTENT_BLOCK_SCHEMAS,
  z.strictObject({ ...rowFields, blocks: z.array(InnerBlockSchema).min(1).max(ROW_MAX_ITEMS) }),
  z.strictObject({
    ...stackFields,
    blocks: z.array(InnerBlockSchema).min(1).max(STACK_MAX_ITEMS),
  }),
]);

export const isContainerBlock = (block: FunnelBlock): block is ContainerBlock =>
  block.type === "row" || block.type === "stack";

/** Every block, depth first, with its path (from `path`). */
export function walkBlocks(
  blocks: readonly FunnelBlock[],
  visit: (block: FunnelBlock, path: (string | number)[]) => void,
  path: (string | number)[] = ["blocks"],
): void {
  blocks.forEach((block, i) => {
    const at = [...path, i];
    visit(block, at);
    if (isContainerBlock(block)) walkBlocks(block.blocks, visit, [...at, "blocks"]);
  });
}

/** One question a block asks, where its key sits (relative to the block). */
export interface BlockQuestion {
  block: OptionsBlock | InputBlock | CustomBlock;
  question: z.infer<typeof FunnelQuestionSchema>;
  /** Path from the block to the question. */
  at: (string | number)[];
}

/** The question a block asks, if it asks one. */
export function blockQuestion(block: FunnelBlock): BlockQuestion | undefined {
  if (block.type === "options") return { block, question: block.question, at: ["question"] };
  if (block.type === "input" && block.question) {
    return { block, question: block.question, at: ["question"] };
  }
  if (block.type === "custom" && block.component === "minutes_dials") {
    // Props may not be valid yet (this runs inside the screen check): bad props are the custom
    // block's own issue, not a question.
    const props = CUSTOM_BLOCKS.minutes_dials.safeParse(block.props);
    return props.success
      ? { block, question: props.data.question, at: ["props", "question"] }
      : undefined;
  }
  return undefined;
}

/** An options block that picks the screen's exit. */
export const isRoutingOptions = (block: FunnelBlock): block is OptionsBlock =>
  block.type === "options" &&
  (block.mode === "single" ? block.routeByAnswer === true : block.route !== undefined);

// ---------- Screen ----------

/**
 * A block screen's content: its blocks top to bottom, its background (a palette token and/or an
 * image), `column` (the phone-width column) or `full` width, and whether the header and back
 * button show.
 */
export const BlockScreenContentSchema = z
  .strictObject({
    blocks: z.array(FunnelBlockSchema).min(1).max(BLOCKS_MAX),
    background: ThemeColorTokenSchema.optional(),
    backgroundImage: FunnelImageSchema.optional(),
    width: z.enum(["column", "full"]).optional(),
    chrome: z
      .strictObject({ header: z.boolean().optional(), back: z.boolean().optional() })
      .optional(),
  })
  .superRefine((content, ctx) => {
    const issue = issuesOf(ctx);
    let count = 0;
    let questions = 0;
    const blockIds = new Set<string>();
    const optionIds = new Set<string>();
    const questionKeys = new Set<string>();
    const routing: { at: (string | number)[]; block: OptionsBlock; exits: Set<string> }[] = [];
    const selfAdvancing: (string | number)[][] = [];
    /** Blocks the visitor answers (questions and the email input), in screen order. */
    const answered: { at: (string | number)[]; block: FunnelBlock }[] = [];
    const nextButtons: (string | number)[][] = [];
    const exitButtons: { at: (string | number)[]; exit: string }[] = [];
    let asksEmail = false;
    /** Blocks that leave the screen without submitting it, or submit it unchecked. */
    const bypasses: { at: (string | number)[]; message: string }[] = [];

    walkBlocks(content.blocks, (block, at) => {
      count += 1;
      if (blockIds.has(block.id)) issue([...at, "id"], `Block id "${block.id}" is used twice`);
      blockIds.add(block.id);

      if (blockQuestion(block) || (block.type === "input" && block.kind === "email")) {
        answered.push({ at, block });
      }
      const asked = blockQuestion(block);
      if (asked) {
        questions += 1;
        const { key } = asked.question;
        if (questionKeys.has(key)) issue([...at, ...asked.at, "key"], `"${key}" is asked twice`);
        questionKeys.add(key);
      }
      if (block.type === "options") {
        block.options.forEach((option, i) => {
          if (optionIds.has(option.id)) {
            issue([...at, "options", i, "id"], `Option id "${option.id}" is used twice`);
          }
          optionIds.add(option.id);
        });
      }
      if (isRoutingOptions(block)) {
        if (routing.length > 0) issue(at, "Only one options block on a screen picks the exit");
        const exits =
          block.mode === "single"
            ? block.options.map((option) => option.id)
            : (block.route?.rules.map((rule) => rule.exit) ?? []);
        routing.push({ at, block, exits: new Set(exits) });
      }
      if (block.type === "input" && block.kind === "email" && block.required === true) {
        asksEmail = true;
      }
      if (block.type === "progress" && block.advanceWhenDone) {
        selfAdvancing.push(at);
        bypasses.push({
          at: [...at, "advanceWhenDone"],
          message: "This screen asks for the email: it can't move on by itself",
        });
      }
      if (block.type === "button" && block.action.type === "next") nextButtons.push(at);
      if (block.type === "button" && block.action.type === "exit") {
        exitButtons.push({ at, exit: block.action.exit });
        bypasses.push({
          at: [...at, "action"],
          message: "This screen asks for the email: a button can't leave without it",
        });
      }
      if (block.type === "custom" && !CUSTOM_BLOCKS_THAT_STAY.has(block.component)) {
        bypasses.push({
          at,
          message: `This screen asks for the email: "${block.component}" moves on by itself`,
        });
      }
    });

    if (count > BLOCKS_MAX) {
      issue(["blocks"], `A screen has at most ${BLOCKS_MAX} blocks, counting those inside rows`);
    }
    if (questions > SCREEN_QUESTIONS_MAX) {
      issue(["blocks"], `A screen asks at most ${SCREEN_QUESTIONS_MAX} questions`);
    }
    const router = routing[0];
    // Every answer needs a way to be submitted, or the visitor is stuck: a next button (on a
    // routing screen it submits, and the answer still picks the exit), or, for a single choice
    // only, leaving on the pick. Leaving on the pick is refused when the screen asks anything
    // else, which would be left unanswered. An exit button leaves without submitting.
    const submits = nextButtons.length > 0;
    for (const { at, block } of answered) {
      if (block.type === "options" && block.mode === "single" && block.autoAdvance) {
        if (answered.length > 1) {
          issue(
            [...at, "autoAdvance"],
            "This screen asks something else too: leaving on the pick would skip it",
          );
        }
      } else if (!submits) {
        issue(
          at,
          block.type === "options" && block.mode === "single"
            ? "Leave on the pick (autoAdvance) or add a Continue button to submit it"
            : "Add a Continue button to submit the answer",
        );
      }
    }
    // A progress that moves on by itself would leave before there is an answer to route by.
    if (router) {
      for (const at of selfAdvancing) {
        issue(
          [...at, "advanceWhenDone"],
          "The answer picks this screen's exit: it can't move on by itself",
        );
      }
    }
    for (const { at, exit } of exitButtons) {
      if (router?.exits.has(exit)) {
        issue([...at, "action", "exit"], `"${exit}" is already an exit of the options`);
      }
    }
    // A required email makes the screen the email gate (blockScreenAsksEmail), and the graph
    // checks treat every path through it as signed up: only the Continue button may leave it.
    if (asksEmail) for (const { at, message } of bypasses) issue(at, message);
  });
export type BlockScreenContent = z.infer<typeof BlockScreenContentSchema>;
