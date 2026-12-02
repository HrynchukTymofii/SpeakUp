import { z } from "zod";
import { FunnelAssetIdSchema } from "./funnel-assets.js";
import {
  FunnelAnswerKeySchema,
  FunnelOptionSchema,
  TemplateTextSchema,
} from "./funnel-definition.js";
import { FunnelQuestionKeySchema } from "./funnel.js";

/**
 * The pieces every screen node is made of, template node (funnel-templates.ts) or block screen
 * (funnel-block-screen.ts): images, options, questions, exits, names and layout. A leaf module
 * (it imports no node module), so funnel-templates.ts can register block screens while the block
 * modules use these pieces without an import cycle. funnel-templates.ts re-exports the public
 * ones, so they're still imported from there.
 */

/** Plain text on screen (labels, alt text): `{{` / `}}` would show as typed, so they're refused. */
export const PlainTextSchema = FunnelOptionSchema.shape.label;

/** Alt text: plain text, empty for decorative media. */
export const AltTextSchema = z
  .string()
  .max(200)
  .refine((alt) => !alt.includes("{{") && !alt.includes("}}"), {
    message: "Alt text is plain text: {{ and }} aren't allowed",
  });

/**
 * An image the web app ships (a path under its `public/`): only our own origin, only image
 * files, no `..`.
 */
const IMAGE_PATH = /^\/[a-z0-9_-]+(?:\/[a-z0-9_-]+)*\.(?:png|jpe?g|webp|avif|svg)$/i;
/**
 * A screen's image: a site path (`src`, as before uploads) or an uploaded image (`asset`, its
 * id), exactly one of them. One object rather than a union, so a bad path is reported on `src`.
 * That the asset exists, is ready and is an image is checked by the API when publishing.
 */
export const FunnelImageSchema = z
  .strictObject({
    src: z
      .string()
      .max(300)
      .regex(IMAGE_PATH, "Use an image path on this site, like /funnel/x.png")
      .optional(),
    asset: FunnelAssetIdSchema.optional(),
    alt: AltTextSchema,
  })
  .superRefine((image, ctx) => {
    if ((image.src === undefined) === (image.asset === undefined)) {
      ctx.addIssue({
        code: "custom",
        path: image.src === undefined ? ["asset"] : ["src"],
        message:
          image.src === undefined
            ? "Pick an image"
            : "Use a path on this site or an uploaded image, not both",
      });
    }
  });
export type FunnelImage = z.infer<typeof FunnelImageSchema>;

/**
 * One answer option: `id` names it in the funnel (routing exits, route rules), `value` is the
 * answer stored. They start equal; an id can stay put while the stored value is remapped.
 */
export const FunnelTemplateOptionSchema = z.strictObject({
  id: z.string().min(1).max(64),
  value: FunnelOptionSchema.shape.value,
  label: PlainTextSchema,
  /**
   * A drawer (bottom sheet) that reacts to this pick before the funnel moves on, e.g. "You're not
   * alone. 7 in 10 people say this." Single choice only; keep it to the few emotional questions.
   */
  reaction: z
    .strictObject({ heading: TemplateTextSchema.optional(), body: TemplateTextSchema })
    .optional(),
  /** A photo on the option's card (a grid of photo cards: gender, age, leaders). */
  image: FunnelImageSchema.optional(),
  /** A short second line under the label ("Easy" under "5 min"). */
  hint: PlainTextSchema.max(40).optional(),
  /**
   * Picking it opens a date picker (single choice only, one option per screen). The option's value
   * is saved under the question's key, and the date (YYYY-MM-DD) under `<key>-date`.
   */
  pickDate: z.literal(true).optional(),
});
export type FunnelTemplateOption = z.infer<typeof FunnelTemplateOptionSchema>;

/**
 * Connects a question to the app: its answer is copied into this app field on sign-up. `map`
 * turns the screen's option values into the field's values; an option it leaves out stays funnel
 * data. Without `map`, the option values are already the field's values.
 */
const SavesToSchema = z.strictObject({
  field: FunnelAnswerKeySchema,
  map: z.record(z.string().min(1).max(64), z.string().min(1).max(64)).optional(),
});

/** A question's own key, and optionally the app field its answer fills. */
export const FunnelQuestionSchema = z.strictObject({
  key: FunnelQuestionKeySchema,
  savesTo: SavesToSchema.optional(),
});
export type FunnelQuestionDef = z.infer<typeof FunnelQuestionSchema>;

// ---------- Exits ----------

/** The exit an answer can't choose: every screen but a routing choice and the paywall has it. */
export const NEXT_EXIT = "next";
/** A multiple choice that routes by the pick leaves here when no rule matches. */
export const ELSE_EXIT = "else";
/** A union node's only exit: the screen (or variation) it points at. */
export const UNION_EXIT = "out";

export const ExitNameSchema = z.string().regex(/^[a-z0-9-]{1,64}$/);

// ---------- Names and layout ----------

export const PositionSchema = z.strictObject({ x: z.number().finite(), y: z.number().finite() });
export const VariantIdSchema = z.string().regex(/^[a-z0-9-]{1,64}$/);
/** Lowercase letters, digits and -, so the canvas can name a group's node `group:<id>`. */
export const GroupIdSchema = z.string().regex(/^[a-z0-9-]{1,64}$/);

/** Longest screen name: it fits a library card on two lines. */
export const SCREEN_NAME_MAX = 80;
/**
 * What a screen is called in the screen library (brief §3.6a). Optional: a screen without one is
 * called by its heading (the editor's `nodeTitle`), so screens saved before names still list.
 */
// Kept as typed (not trimmed): the editor saves each keystroke, and trimming would eat the space
// before the next word. Only a name with nothing visible is refused.
export const ScreenNameSchema = z
  .string()
  .max(SCREEN_NAME_MAX)
  .refine((name) => name.trim() !== "", "Can't be empty");

/** A progress-bar section's label, shown to visitors above the bar. */
export const FUNNEL_SECTION_MAX = 24;
export const FunnelSectionSchema = PlainTextSchema.max(FUNNEL_SECTION_MAX).refine(
  (label) => label.trim() !== "",
  "Can't be empty",
);

/** Where the editor draws a node, and the collapsible group it's in (layout only). */
export const layout = { position: PositionSchema.optional(), group: GroupIdSchema.optional() };
