import { z } from "zod";
import { PaywallPlansSchema } from "./billing-plans.js";
import { FunnelAssetIdSchema } from "./funnel-assets.js";
import { FunnelQuestionKeySchema, type FunnelSessionAnswers } from "./funnel.js";
import { QuizScreenIdSchema } from "./funnel-quiz-screens.js";
import {
  FunnelAnswerKeySchema,
  FunnelOptionSchema,
  FunnelRuleSchema,
  FunnelStepIdSchema,
  OptionsProviderNameSchema,
  PersonalizerNameSchema,
  TemplateTextSchema,
  type FunnelRule,
} from "./funnel-definition.js";

/**
 * Screen templates (funnel builder phase 3, SPEC §15.3). A screen of a v2 funnel is
 * `{ template, content, variants?, showIf?, position?, group? }`: the template is code (its
 * renderer in apps/web/funnel/templates), the content is data that fills the template's slots.
 * Slots are only approved pieces — copy, a mascot mood, a site image or an uploaded image or video
 * (an asset id), options, a button label —
 * so a stored definition can never carry CSS or markup: the renderers apply the design system.
 *
 * Content templates (questions, statement, video, loader) are filled entirely by their content.
 * System templates (mic, recording, sign-up, results, plan, paywall) keep their logic in code and
 * expose at most the copy that is safe to change; without it they show their built-in copy.
 */

// ---------- Approved pieces ----------

/** The mascot's moods (apps/web/components/mascot.tsx checks it matches its own type). */
export const FunnelMascotMoodSchema = z.enum(["idle", "listening", "happy", "thinking"]);
export type FunnelMascotMood = z.infer<typeof FunnelMascotMoodSchema>;

/** Plain text on screen (labels, alt text): `{{` / `}}` would show as typed, so they're refused. */
const PlainTextSchema = FunnelOptionSchema.shape.label;

/** Alt text: plain text, empty for decorative media. */
const AltTextSchema = z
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
 * An uploaded video (asset id), shown muted, looping and inline, with an optional uploaded image
 * as its poster (shown before it plays, and instead of it when motion is reduced). `alt` describes
 * it for screen readers; empty when it's only decoration.
 */
export const FunnelVideoSchema = z.strictObject({
  asset: FunnelAssetIdSchema,
  poster: FunnelAssetIdSchema.optional(),
  alt: AltTextSchema,
});
export type FunnelVideo = z.infer<typeof FunnelVideoSchema>;

const ButtonLabelSchema = PlainTextSchema.max(40);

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

const ExitNameSchema = z.string().regex(/^[a-z0-9-]{1,64}$/);

// ---------- Content schemas ----------

type Issue = (path: (string | number)[], message: string) => void;
const issuesOf =
  (ctx: z.RefinementCtx): Issue =>
  (path, message) =>
    ctx.addIssue({ code: "custom", path, message });

/**
 * Option ids and values are each unique, so an exit and an answer always mean one option; at most
 * one option opens the date picker, whose date has one key to go to.
 */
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

const looks = {
  mascot: FunnelMascotMoodSchema.optional(),
  image: FunnelImageSchema.optional(),
};
const StaticOptionsSchema = z.array(FunnelTemplateOptionSchema).min(1).max(20);
const TextListSchema = z.array(TemplateTextSchema).max(10);

/** How a choice lays out its options: a column of buttons, or a two-column grid of cards. */
const ChoiceLayoutSchema = z.enum(["list", "grid"]);

const singleChoiceSlots = {
  heading: TemplateTextSchema,
  subtitle: TemplateTextSchema.optional(),
  /** An "Is this you?" statement, shown as a quote card above the options. */
  quote: TemplateTextSchema.optional(),
  ...looks,
};
const SingleChoiceContentSchema = z
  .strictObject({
    ...singleChoiceSlots,
    question: FunnelQuestionSchema,
    options: z.union([
      StaticOptionsSchema,
      z.strictObject({ provider: OptionsProviderNameSchema }),
    ]),
    /** One exit per option (its id) instead of a single "next". */
    routeByAnswer: z.boolean().optional(),
    layout: ChoiceLayoutSchema.optional(),
  })
  .superRefine((content, ctx) => {
    if (Array.isArray(content.options)) return checkOptions(content.options, issuesOf(ctx));
    if (content.routeByAnswer) {
      ctx.addIssue({
        code: "custom",
        path: ["routeByAnswer"],
        message: "Options from a provider can't route by answer",
      });
    }
  });

/** "Route by the pick": the first rule naming any picked option decides the exit. */
const MultiRouteRuleSchema = z.strictObject({
  exit: ExitNameSchema,
  when: z.array(z.string().min(1).max(64)).min(1).max(20),
});

const multiChoiceSlots = {
  heading: TemplateTextSchema,
  subtitle: TemplateTextSchema.optional(),
  ...looks,
  buttonLabel: ButtonLabelSchema.optional(),
};
const MultiChoiceContentSchema = z
  .strictObject({
    ...multiChoiceSlots,
    question: FunnelQuestionSchema,
    options: StaticOptionsSchema,
    /** Without it: "pick, then Continue" (one "next" exit). */
    route: z.strictObject({ rules: z.array(MultiRouteRuleSchema).min(1).max(20) }).optional(),
    /** `chips`: small pills that wrap, for short words ("Quiet", "Fast"). */
    layout: z.enum(["list", "grid", "chips"]).optional(),
    /** The most options a visitor may pick ("Pick up to 2"). */
    max: z.number().int().min(1).max(20).optional(),
  })
  .superRefine((content, ctx) => {
    const issue = issuesOf(ctx);
    checkOptions(content.options, issue);
    if (content.max !== undefined && content.max > content.options.length) {
      issue(["max"], `Can't be more than the ${content.options.length} options`);
    }
    const ids = new Set(content.options.map((option) => option.id));
    const exits = new Set<string>();
    content.route?.rules.forEach((rule, i) => {
      const at = ["route", "rules", i];
      if (rule.exit === ELSE_EXIT || rule.exit === NEXT_EXIT) {
        issue([...at, "exit"], `"${rule.exit}" is the exit for no matching rule`);
      } else if (exits.has(rule.exit)) {
        issue([...at, "exit"], `Exit "${rule.exit}" is used by another rule`);
      }
      exits.add(rule.exit);
      rule.when.forEach((id, j) => {
        if (!ids.has(id)) issue([...at, "when", j], `"${id}" is not an option of this screen`);
      });
    });
  });

const sliderSlots = {
  heading: TemplateTextSchema,
  lowLabel: TemplateTextSchema,
  highLabel: TemplateTextSchema,
  ...looks,
  buttonLabel: ButtonLabelSchema.optional(),
};
const SliderContentSchema = z.strictObject({ ...sliderSlots, question: FunnelQuestionSchema });

const statementSlots = {
  heading: TemplateTextSchema.optional(),
  body: TemplateTextSchema.optional(),
  ...looks,
  /**
   * Only the statement has a video slot: question screens keep their options above the fold on a
   * phone. Shown instead of the image when both are set (a variation may set either).
   */
  video: FunnelVideoSchema.optional(),
  buttonLabel: ButtonLabelSchema.optional(),
};
/** A calm screen of copy. A personalizer writes the copy from the answers unless it's given. */
const StatementContentSchema = z
  .strictObject({ ...statementSlots, personalizer: PersonalizerNameSchema.optional() })
  .refine(
    (c) => c.personalizer !== undefined || (c.heading !== undefined && c.body !== undefined),
    {
      message: "A statement needs a heading and body, or a personalizer",
    },
  );

const videoSlots = {
  heading: TemplateTextSchema,
  takeaways: TextListSchema,
  buttonLabel: ButtonLabelSchema.optional(),
};
const VideoContentSchema = z.strictObject({
  ...videoSlots,
  /** Continue unlocks after this many seconds (at most 10 min), or when the video ends. */
  unlockAfterSec: z.number().int().positive().max(600),
});

const loaderSlots = {
  heading: TemplateTextSchema,
  checklist: TextListSchema,
  /** A "From the research" card under the checklist. */
  fact: TemplateTextSchema.optional(),
};
const LoaderContentSchema = z
  .strictObject({
    ...loaderSlots,
    /** Pacing only; a minute is already far longer than any loader should feel. */
    durationMs: z.number().int().positive().max(60_000),
    /**
     * Pauses at `atPct` and asks a question in a bottom sheet: yes or no, or its own 2-4 options
     * ("Often / Sometimes / Rarely").
     */
    questions: z
      .array(
        z.strictObject({
          atPct: z.number().int().min(1).max(99),
          question: FunnelQuestionSchema,
          heading: TemplateTextSchema,
          options: z
            .array(
              z.strictObject({ value: FunnelOptionSchema.shape.value, label: PlainTextSchema }),
            )
            .min(2)
            .max(4)
            .optional(),
        }),
      )
      .max(5),
    /** Short reviews that take turns while it loads. */
    reviews: z
      .array(z.strictObject({ quote: TemplateTextSchema, author: PlainTextSchema.max(60) }))
      .max(5)
      .optional(),
  })
  .superRefine((content, ctx) => {
    content.questions.forEach((q, i) => {
      const values = new Set(q.options?.map((o) => o.value));
      if (q.options && values.size !== q.options.length) {
        ctx.addIssue({
          code: "custom",
          path: ["questions", i, "options"],
          message: "Duplicate option value",
        });
      }
    });
  });

/** Built-in animated pictures for reflections (drawn in SVG by the web app). */
export const REFLECTION_ARTS = [
  "people",
  "person",
  "speaker",
  "read-vs-heard",
  "soundwave",
] as const;

const reflectionSlots = {
  /** The screen's colour: the whole page turns blue or navy, so it never looks like a question. */
  tone: z.enum(["blue", "navy"]).optional(),
  art: z.enum(REFLECTION_ARTS).optional(),
  image: FunnelImageSchema.optional(),
  /** An uploaded looping video, shown instead of the art and the image. */
  video: FunnelVideoSchema.optional(),
  heading: TemplateTextSchema.optional(),
  /** Headlines that take turns (about 1.5 s each); Continue shows after the last one. */
  lines: z.array(TemplateTextSchema).min(2).max(6).optional(),
  body: TemplateTextSchema.optional(),
  /** A short source line under the copy ("Schroeder & Epley, Psychological Science, 2015"). */
  source: TemplateTextSchema.optional(),
  /** Two cards side by side ("What you hear" / "What they hear"). */
  compare: z
    .tuple([
      z.strictObject({ title: TemplateTextSchema, body: TemplateTextSchema.optional() }),
      z.strictObject({ title: TemplateTextSchema, body: TemplateTextSchema.optional() }),
    ])
    .optional(),
  buttonLabel: ButtonLabelSchema.optional(),
};
/** An answer's value → a number (option values → counts or days). */
const NumberByValueSchema = z.record(z.string().min(1).max(64), z.number().int().min(0).max(1000));
/** Days to the moment: a date picked on `answer`, else a preset per option, else the fallback. */
const CalendarSchema = z.strictObject({
  /** The question; a date picked on it is read from `<answer>-date`. */
  answer: FunnelQuestionKeySchema,
  days: NumberByValueSchema,
  fallbackDays: z.number().int().min(1).max(365),
});
/**
 * A full-colour screen that reacts to the answers: a statement in a style of its own, with
 * changing headlines, a counter (`{{count}}`: a numbered answer × `times`, counted up) or a
 * calendar (`{{days}}`: days to a picked date, or a preset per option, else `fallbackDays`).
 */
const ReflectionContentSchema = z
  .strictObject({
    ...reflectionSlots,
    counter: z
      .strictObject({
        answer: FunnelQuestionKeySchema,
        values: NumberByValueSchema,
        times: z.number().int().min(1).max(1000),
      })
      .optional(),
    calendar: CalendarSchema.optional(),
  })
  .superRefine((content, ctx) => {
    const issue = issuesOf(ctx);
    if (content.heading === undefined && content.lines === undefined) {
      issue(["heading"], "A reflection needs a heading or changing lines");
    }
    const copy = [content.heading, content.body, ...(content.lines ?? [])].join(" ");
    if (copy.includes("{{count}}") && !content.counter)
      issue(["counter"], "{{count}} needs a counter");
    if (copy.includes("{{days}}") && !content.calendar)
      issue(["calendar"], "{{days}} needs a calendar");
  });

const micSlots = {
  heading: TemplateTextSchema.optional(),
  subtitle: TemplateTextSchema.optional(),
  buttonLabel: ButtonLabelSchema.optional(),
  /** Makes the voice check optional: a second button, leaving by the "skip" exit. */
  skipLabel: ButtonLabelSchema.optional(),
};
/** The exit of a microphone screen's skip button. */
export const SKIP_EXIT = "skip";
/**
 * Where a skippable microphone screen saves the visitor's choice ("taken" or "skipped"); the
 * answer picks its exit, and the session keeps it for the numbers.
 */
export const VOICE_CHECK_KEY = "voice-check";
export const VOICE_CHECK_VALUES = ["taken", "skipped"] as const;

const ArchetypeIdSchema = z.string().regex(/^[a-z0-9-]{1,64}$/);
/**
 * A speaking profile (The Rusher, The Quiet Expert...). `signs`: answers that point to it; the
 * archetype with most signs among the visitor's answers wins (the first on a tie).
 */
const ArchetypeSchema = z.strictObject({
  id: ArchetypeIdSchema,
  name: PlainTextSchema.max(60),
  tagline: TemplateTextSchema,
  habits: z.array(PlainTextSchema.max(60)).min(1).max(3),
  signs: z
    .array(
      z.strictObject({
        answer: FunnelQuestionKeySchema,
        values: z.array(z.string().min(1).max(64)).min(1).max(20),
      }),
    )
    .min(1)
    .max(10),
});
const profileSlots = {
  heading: TemplateTextSchema.optional(),
  art: z.enum(REFLECTION_ARTS).optional(),
  buttonLabel: ButtonLabelSchema.optional(),
};
/**
 * The profile reveal: the archetype the answers point to, its tagline, "N of M signs" and the
 * habits to change first. The archetype's id is saved under `question`, so later copy can name it
 * (`{{q:<key>}}`) and it shows in the session's answers.
 */
const ProfileContentSchema = z
  .strictObject({
    ...profileSlots,
    question: FunnelQuestionSchema,
    archetypes: z.array(ArchetypeSchema).min(2).max(8),
  })
  .superRefine((content, ctx) => {
    const ids = new Set<string>();
    content.archetypes.forEach((archetype, i) => {
      if (ids.has(archetype.id)) {
        ctx.addIssue({
          code: "custom",
          path: ["archetypes", i, "id"],
          message: "Duplicate archetype id",
        });
      }
      ids.add(archetype.id);
    });
  });

const planReadySlots = {
  heading: TemplateTextSchema,
  /** A social-proof line under the plan ("4.7 rating, people with the same goal"). */
  proof: TemplateTextSchema.optional(),
  buttonLabel: ButtonLabelSchema.optional(),
};
/**
 * "Your plan is ready": a plan number, a Now -> Goal chart (the labels of the `now` and `goal`
 * answers, the goal by `{{date}}`: the calendar's day), and the plan's steps.
 */
const PlanReadyContentSchema = z.strictObject({
  ...planReadySlots,
  now: FunnelQuestionKeySchema,
  goal: FunnelQuestionKeySchema,
  calendar: CalendarSchema.optional(),
  steps: z
    .array(z.strictObject({ title: PlainTextSchema.max(80), days: PlainTextSchema.max(30) }))
    .min(1)
    .max(8),
});

/**
 * The paywall's copy and sections (Unmuted v1, spec §31), all optional: without them it's the
 * paywall it was. A variation may change any of them; the plans it sells stay out (an A/B test of
 * plans uses a split).
 */
const paywallSlots = {
  heading: TemplateTextSchema.optional(),
  /** A sticky countdown; when it ends the intro prices really end (the API keeps the deadline). */
  timer: z.strictObject({ minutes: z.number().int().min(1).max(60) }).optional(),
  /** The plan recap: a few labelled lines, usually `{{q:…}}` answers. */
  recap: z
    .array(z.strictObject({ label: PlainTextSchema.max(30), value: TemplateTextSchema }))
    .max(6)
    .optional(),
  /** The Now → Goal chart, as on the plan-ready screen. */
  chart: z
    .strictObject({
      now: FunnelQuestionKeySchema,
      goal: FunnelQuestionKeySchema,
      calendar: CalendarSchema.optional(),
    })
    .optional(),
  /** Social proof: a rating line and short reviews. */
  rating: TemplateTextSchema.optional(),
  reviews: z
    .array(z.strictObject({ quote: TemplateTextSchema, author: PlainTextSchema.max(60) }))
    .max(5)
    .optional(),
  /** "What's inside": a looping video of a session, and/or lines. */
  video: FunnelVideoSchema.optional(),
  inside: TextListSchema.optional(),
  science: TemplateTextSchema.optional(),
  guarantee: TemplateTextSchema.optional(),
  faq: z
    .array(z.strictObject({ question: PlainTextSchema.max(120), answer: TemplateTextSchema }))
    .max(8)
    .optional(),
  /** "Continue with the free plan" (shown unless false). */
  freeExit: z.boolean().optional(),
};

/**
 * How long a funnel's paywall offer lasts: the longest timer of its paywalls, in minutes, or null
 * when none has one. The API starts the deadline from this, never from what a client says.
 */
export function paywallTimerMinutes(nodes: Record<string, { template: string; content: unknown }>) {
  let longest: number | null = null;
  for (const node of Object.values(nodes)) {
    if (node.template !== "paywall") continue;
    const minutes = (node.content as { timer?: { minutes: number } }).timer?.minutes;
    if (minutes !== undefined && (longest === null || minutes > longest)) longest = minutes;
  }
  return longest;
}

const emailGateSlots = {
  heading: TemplateTextSchema.optional(),
  subtitle: TemplateTextSchema.optional(),
  /** Shows a newsletter checkbox with this label; none: no checkbox. */
  optInLabel: PlainTextSchema.max(80).optional(),
  buttonLabel: ButtonLabelSchema.optional(),
};
const planSlots = { buttonLabel: ButtonLabelSchema.optional() };

// ---------- Registry ----------

/**
 * One template: what its content may hold, what a variant may change (its copy and look slots,
 * never options, questions or routing), and the exits a screen with this content has.
 */
function template<S extends z.ZodRawShape, C extends z.ZodType>(
  slots: S,
  contentSchema: C,
  exits: (content: z.output<C>) => string[],
) {
  const slotsSchema = z.strictObject(slots).partial();
  const variantSchema = slotsSchema.refine(
    (change) => Object.keys(change).length > 0,
    "A variant changes at least one thing",
  );
  return { contentSchema, slotsSchema, variantSchema, exits };
}

const next = () => [NEXT_EXIT];

export const FUNNEL_TEMPLATES = {
  single_choice: template(singleChoiceSlots, SingleChoiceContentSchema, (c) =>
    c.routeByAnswer && Array.isArray(c.options) ? c.options.map((o) => o.id) : [NEXT_EXIT],
  ),
  multi_choice: template(multiChoiceSlots, MultiChoiceContentSchema, (c) =>
    c.route ? [...c.route.rules.map((rule) => rule.exit), ELSE_EXIT] : [NEXT_EXIT],
  ),
  // The same questions with the options at the bottom of the screen, in thumb reach (Unmuted
  // spec §1 rule 1). Same content, so a screen can switch between the two and keep everything.
  single_choice_bottom: template(singleChoiceSlots, SingleChoiceContentSchema, (c) =>
    c.routeByAnswer && Array.isArray(c.options) ? c.options.map((o) => o.id) : [NEXT_EXIT],
  ),
  multi_choice_bottom: template(multiChoiceSlots, MultiChoiceContentSchema, (c) =>
    c.route ? [...c.route.rules.map((rule) => rule.exit), ELSE_EXIT] : [NEXT_EXIT],
  ),
  slider: template(sliderSlots, SliderContentSchema, next),
  statement: template(statementSlots, StatementContentSchema, next),
  reflection: template(reflectionSlots, ReflectionContentSchema, next),
  video: template(videoSlots, VideoContentSchema, next),
  loader_with_questions: template(loaderSlots, LoaderContentSchema, next),
  // The same loader drawn with a progress ring and a bar per checklist line (Unmuted spec #25).
  loader_ring: template(loaderSlots, LoaderContentSchema, next),
  mic_permission: template(micSlots, z.strictObject(micSlots), (c) =>
    c.skipLabel ? [NEXT_EXIT, SKIP_EXIT] : [NEXT_EXIT],
  ),
  recording: template({}, z.strictObject({}), next),
  auth_gate: template({}, z.strictObject({}), next),
  results: template({}, z.strictObject({}), next),
  plan_summary: template(planSlots, z.strictObject(planSlots), next),
  email_gate: template(emailGateSlots, z.strictObject(emailGateSlots), next),
  profile: template(profileSlots, ProfileContentSchema, next),
  plan_ready: template(planReadySlots, PlanReadyContentSchema, next),
  // One screen of the ported Unmuted quiz (#106), drawn exactly as designed: its copy, art and
  // answers are code (apps/web/funnel/quiz), so it has no slots, only which screen it is.
  quiz_screen: template({}, z.strictObject({ screen: QuizScreenIdSchema }), next),
  // Nobody gets past the paywall.
  // The plans it offers aren't a slot: a variation can't change them (A/B tests use a split).
  paywall: template(
    paywallSlots,
    z.strictObject({ ...paywallSlots, plans: PaywallPlansSchema.optional() }),
    () => [],
  ),
};

export type FunnelTemplateId = keyof typeof FUNNEL_TEMPLATES;
export const FUNNEL_TEMPLATE_IDS = Object.keys(FUNNEL_TEMPLATES) as FunnelTemplateId[];
export type FunnelTemplateContent<T extends FunnelTemplateId> = z.output<
  (typeof FUNNEL_TEMPLATES)[T]["contentSchema"]
>;

// ---------- Nodes ----------

const PositionSchema = z.strictObject({ x: z.number().finite(), y: z.number().finite() });
export const VariantIdSchema = z.string().regex(/^[a-z0-9-]{1,64}$/);
/** Lowercase letters, digits and -, so the canvas can name a group's node `group:<id>`. */
const GroupIdSchema = z.string().regex(/^[a-z0-9-]{1,64}$/);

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
const layout = { position: PositionSchema.optional(), group: GroupIdSchema.optional() };

/**
 * A variation of a screen: other copy and looks (a partial of the template's slots) merged over
 * the base content. Which one a visitor sees is `pickVariant`'s (funnel-graph.ts): the wire they
 * came through, else a union pointing at it, else a phase-3 `when` rule, else the default. The
 * default is what's left when nothing picks, so it has no rule; it may change nothing, because the
 * base content is the default's look (its own content, usually `{}`, only overrides that).
 */
function variantEntry<V extends z.ZodType<object>>(slots: V) {
  return z
    .strictObject({
      id: VariantIdSchema,
      when: FunnelRuleSchema.optional(),
      default: z.literal(true).optional(),
      content: slots,
    })
    .superRefine((entry, ctx) => {
      // The slots' type is generic here; only their keys matter.
      const variant = entry as { when?: unknown; default?: true; content: object };
      if (variant.default && variant.when) {
        ctx.addIssue({
          code: "custom",
          path: ["when"],
          message: "The default variation has no rule: it shows when nothing else is picked",
        });
      }
      if (!variant.default && Object.keys(variant.content).length === 0) {
        ctx.addIssue({
          code: "custom",
          path: ["content"],
          message: "A variant changes at least one thing",
        });
      }
    });
}

/**
 * A screen of one template. `variants`: other copy for some visitors (variantEntry); one of them
 * is the default (the graph rules ask for exactly one). `showIf`: skipped when false. `position`:
 * where the graph editor draws it (layout only). `group`: the collapsible group the editor shows
 * it in (screens with the same id form one; layout only, the runtime ignores it). `name`: what
 * the screen library calls it (an editor label: never shown to visitors). `section`: the part of
 * the funnel the screen belongs to ("You", "How you sound"…); the progress bar is split into the
 * sections and labels the current one.
 */
function templateNode<T extends FunnelTemplateId, C extends z.ZodType, S extends z.ZodType<object>>(
  id: T,
  { contentSchema, slotsSchema }: { contentSchema: C; slotsSchema: S },
) {
  return z.strictObject({
    template: z.literal(id),
    name: ScreenNameSchema.optional(),
    content: contentSchema,
    variants: z.array(variantEntry(slotsSchema)).min(1).max(10).optional(),
    showIf: FunnelRuleSchema.optional(),
    section: FunnelSectionSchema.optional(),
    ...layout,
  });
}

/** Fewest and most options one union combines. */
export const UNION_INPUTS_MIN = 2;
export const UNION_INPUTS_MAX = 6;

/** One option of an earlier single or multiple choice; `option` is the option's id. */
export const FunnelUnionInputSchema = z.strictObject({
  node: FunnelStepIdSchema,
  option: z.string().min(1).max(64),
});
export type FunnelUnionInput = z.infer<typeof FunnelUnionInputSchema>;

/**
 * A union (AND) node, not a screen: it holds when the visitor picked every one of its options on
 * their path, and then the variation its `out` edge points at is shown (`pickVariant`). Navigation
 * that reaches one passes straight through `out`; it never renders. That its inputs are real
 * options asked before its target is a graph rule (funnel-graph.ts): it needs the whole graph.
 */
export const FunnelUnionNodeSchema = z.strictObject({
  template: z.literal("union"),
  content: z.strictObject({
    allOf: z
      .array(FunnelUnionInputSchema)
      .min(UNION_INPUTS_MIN)
      .max(UNION_INPUTS_MAX)
      .superRefine((inputs, ctx) => {
        const seen = new Set<string>();
        inputs.forEach(({ node, option }, i) => {
          const key = `${node}:${option}`;
          if (seen.has(key))
            ctx.addIssue({ code: "custom", path: [i], message: "Duplicate input" });
          seen.add(key);
        });
      }),
  }),
  // Never set; declared so code can read `variants`, `showIf` and `name` off any node without
  // narrowing.
  name: z.never().optional(),
  variants: z.never().optional(),
  showIf: z.never().optional(),
  ...layout,
});
export type FunnelUnionNodeDef = z.infer<typeof FunnelUnionNodeSchema>;

// ---------- Router and split (no UI) ----------

/** Fewest and most rules one router checks. */
export const ROUTER_RULES_MIN = 1;
export const ROUTER_RULES_MAX = 8;
/** Fewest and most branches one split sends visitors down. */
export const SPLIT_BRANCHES_MIN = 2;
export const SPLIT_BRANCHES_MAX = 4;

/** What the editor calls a router rule or a split branch: plain text, never shown to visitors. */
const RouteLabelSchema = PlainTextSchema.max(60);

/** Never set on a router or split; declared so code can read screen fields off any node. */
const noScreenFields = {
  name: z.never().optional(),
  variants: z.never().optional(),
  showIf: z.never().optional(),
};

/** Ids are exits: unique, and never "else" (the exit for no rule matching). */
function checkExitIds(items: readonly { id: string }[], ctx: z.RefinementCtx): void {
  const seen = new Set<string>();
  items.forEach(({ id }, i) => {
    if (id === ELSE_EXIT) {
      ctx.addIssue({
        code: "custom",
        path: [i, "id"],
        message: `"${ELSE_EXIT}" is a reserved exit`,
      });
    } else if (seen.has(id)) {
      ctx.addIssue({ code: "custom", path: [i, "id"], message: "Duplicate id" });
    }
    seen.add(id);
  });
}

/**
 * A router (brief §3.1), not a screen: navigation that reaches one checks its rules in order
 * (the `FunnelRule` language, on the app's view of the answers) and leaves through the first
 * that matches, else through "else". That its rules only read answers known by then is a graph
 * rule (funnel-graph.ts).
 */
export const FunnelRouterNodeSchema = z.strictObject({
  template: z.literal("router"),
  content: z.strictObject({
    rules: z
      .array(
        z.strictObject({
          id: ExitNameSchema,
          when: FunnelRuleSchema,
          label: RouteLabelSchema.optional(),
        }),
      )
      .min(ROUTER_RULES_MIN)
      .max(ROUTER_RULES_MAX)
      .superRefine(checkExitIds),
  }),
  ...noScreenFields,
  ...layout,
});
export type FunnelRouterNodeDef = z.infer<typeof FunnelRouterNodeSchema>;

/**
 * A split (brief §3.6b), not a screen: an A/B test. Each branch gets that share of visitors
 * (whole percents adding up to 100; 0 pauses a branch). The API draws every split of the session's
 * version when the session starts (`FunnelSession.splits`), so a visitor always takes the same
 * branch and can't pick one.
 */
export const FunnelSplitNodeSchema = z.strictObject({
  template: z.literal("split"),
  content: z.strictObject({
    branches: z
      .array(
        z.strictObject({
          id: ExitNameSchema,
          label: RouteLabelSchema.min(1),
          weight: z.number().int().min(0).max(100),
        }),
      )
      .min(SPLIT_BRANCHES_MIN)
      .max(SPLIT_BRANCHES_MAX)
      .superRefine((branches, ctx) => {
        checkExitIds(branches, ctx);
        const total = branches.reduce((sum, branch) => sum + branch.weight, 0);
        if (total !== 100) {
          ctx.addIssue({ code: "custom", message: `Shares add up to ${total}%, not 100%` });
        }
      }),
  }),
  ...noScreenFields,
  ...layout,
});
export type FunnelSplitNodeDef = z.infer<typeof FunnelSplitNodeSchema>;

export const FunnelNodeSchema = z.discriminatedUnion("template", [
  templateNode("single_choice", FUNNEL_TEMPLATES.single_choice),
  templateNode("multi_choice", FUNNEL_TEMPLATES.multi_choice),
  templateNode("single_choice_bottom", FUNNEL_TEMPLATES.single_choice_bottom),
  templateNode("multi_choice_bottom", FUNNEL_TEMPLATES.multi_choice_bottom),
  templateNode("slider", FUNNEL_TEMPLATES.slider),
  templateNode("statement", FUNNEL_TEMPLATES.statement),
  templateNode("reflection", FUNNEL_TEMPLATES.reflection),
  templateNode("video", FUNNEL_TEMPLATES.video),
  templateNode("loader_with_questions", FUNNEL_TEMPLATES.loader_with_questions),
  templateNode("loader_ring", FUNNEL_TEMPLATES.loader_ring),
  templateNode("mic_permission", FUNNEL_TEMPLATES.mic_permission),
  templateNode("recording", FUNNEL_TEMPLATES.recording),
  templateNode("auth_gate", FUNNEL_TEMPLATES.auth_gate),
  templateNode("results", FUNNEL_TEMPLATES.results),
  templateNode("plan_summary", FUNNEL_TEMPLATES.plan_summary),
  templateNode("email_gate", FUNNEL_TEMPLATES.email_gate),
  templateNode("profile", FUNNEL_TEMPLATES.profile),
  templateNode("plan_ready", FUNNEL_TEMPLATES.plan_ready),
  templateNode("quiz_screen", FUNNEL_TEMPLATES.quiz_screen),
  templateNode("paywall", FUNNEL_TEMPLATES.paywall),
  FunnelUnionNodeSchema,
  FunnelRouterNodeSchema,
  FunnelSplitNodeSchema,
]);
/** Any node of a graph: a screen, or a node without UI (union, router, split). */
export type FunnelNodeDef = z.infer<typeof FunnelNodeSchema>;
/** A node visitors never see: it only steers navigation or picks a variation. */
export type FunnelLogicNodeDef = FunnelUnionNodeDef | FunnelRouterNodeDef | FunnelSplitNodeDef;
/** A node visitors see: one of the screen templates (FUNNEL_TEMPLATES). */
export type FunnelScreenNodeDef = Exclude<FunnelNodeDef, FunnelLogicNodeDef>;
export type FunnelNodeOf<T extends FunnelTemplateId> = Extract<FunnelNodeDef, { template: T }>;
/** One variation of a screen, whatever its template. */
export type FunnelVariantDef = NonNullable<FunnelScreenNodeDef["variants"]>[number];

/** The single-choice templates: options at the top (single_choice) or at the bottom. */
export const SINGLE_CHOICE_TEMPLATES = ["single_choice", "single_choice_bottom"] as const;
/** The multiple-choice templates: options at the top (multi_choice) or at the bottom. */
export const MULTI_CHOICE_TEMPLATES = ["multi_choice", "multi_choice_bottom"] as const;
export type SingleChoiceTemplateId = (typeof SINGLE_CHOICE_TEMPLATES)[number];
export type MultiChoiceTemplateId = (typeof MULTI_CHOICE_TEMPLATES)[number];

/**
 * A single-choice screen, whichever layout. Every rule about single choices (routing by answer,
 * questions, unions) goes through this, so the two layouts can never behave differently.
 */
export const isSingleChoice = <N extends { template: string }>(
  node: N | undefined,
): node is Extract<N, { template: SingleChoiceTemplateId }> =>
  node !== undefined && (SINGLE_CHOICE_TEMPLATES as readonly string[]).includes(node.template);
/** A multiple-choice screen, whichever layout (see isSingleChoice). */
export const isMultiChoice = <N extends { template: string }>(
  node: N | undefined,
): node is Extract<N, { template: MultiChoiceTemplateId }> =>
  node !== undefined && (MULTI_CHOICE_TEMPLATES as readonly string[]).includes(node.template);

/** The plan loaders: the classic look (loader_with_questions) or the ring (loader_ring). */
export const LOADER_TEMPLATES = ["loader_with_questions", "loader_ring"] as const;
export type LoaderTemplateId = (typeof LOADER_TEMPLATES)[number];
/** A plan loader, whichever look (see isSingleChoice). */
export const isLoader = <N extends { template: string }>(
  node: N | undefined,
): node is Extract<N, { template: LoaderTemplateId }> =>
  node !== undefined && (LOADER_TEMPLATES as readonly string[]).includes(node.template);

export const isUnionNode = (node: FunnelNodeDef): node is FunnelUnionNodeDef =>
  node.template === "union";
export const isRouterNode = (node: FunnelNodeDef): node is FunnelRouterNodeDef =>
  node.template === "router";
export const isSplitNode = (node: FunnelNodeDef): node is FunnelSplitNodeDef =>
  node.template === "split";
/**
 * A node navigation passes through by itself (a router or a split): every one of its exits must
 * lead on.
 */
export const isRoutingNode = (
  node: FunnelNodeDef,
): node is FunnelRouterNodeDef | FunnelSplitNodeDef => isRouterNode(node) || isSplitNode(node);
/** A node visitors see (not a union, router or split). */
export const isScreenNode = (node: FunnelNodeDef): node is FunnelScreenNodeDef =>
  !isUnionNode(node) && !isRoutingNode(node);

/** A screen's exits, from its template and content. */
export function nodeExits(node: FunnelNodeDef): string[] {
  if (isUnionNode(node)) return [UNION_EXIT];
  if (isRouterNode(node)) return [...node.content.rules.map((rule) => rule.id), ELSE_EXIT];
  if (isSplitNode(node)) return node.content.branches.map((branch) => branch.id);
  // TypeScript can't pair `node.template` with `node.content` through the union; the registry's
  // own type guarantees each template's `exits` reads its own content.
  const exits = FUNNEL_TEMPLATES[node.template].exits as (content: unknown) => string[];
  return exits(node.content);
}

/**
 * The exit the visitor takes out of a screen, given their answers: the picked option's id on a
 * single choice that routes, the first matching rule (or else) on a multiple choice that routes,
 * else "next". Undefined when the answer it needs isn't there (or the screen has no exits).
 */
export function exitTaken(node: FunnelNodeDef, answers: FunnelSessionAnswers): string | undefined {
  if (isUnionNode(node)) return UNION_EXIT;
  // Not the visitor's choice: the answers or the session's split draw decide (funnel-routing.ts).
  if (isRoutingNode(node)) return undefined;
  if (isSingleChoice(node) && node.content.routeByAnswer) {
    const { options, question } = node.content;
    const answer = answers[question.key];
    if (!Array.isArray(options)) return undefined;
    return options.find((option) => option.value === answer)?.id;
  }
  if (isMultiChoice(node) && node.content.route) {
    const { options, question, route } = node.content;
    const answer = answers[question.key];
    if (!Array.isArray(answer) || answer.length === 0) return undefined;
    const picked = new Set(
      options.filter((option) => answer.includes(option.value)).map((option) => option.id),
    );
    return route.rules.find((rule) => rule.when.some((id) => picked.has(id)))?.exit ?? ELSE_EXIT;
  }
  if (node.template === "mic_permission" && node.content.skipLabel) {
    const choice = answers[VOICE_CHECK_KEY];
    return choice === "skipped" ? SKIP_EXIT : choice === "taken" ? NEXT_EXIT : undefined;
  }
  return nodeExits(node).includes(NEXT_EXIT) ? NEXT_EXIT : undefined;
}

/**
 * The exit a skipped screen (its `showIf` is false) is passed through: "else" for a multiple
 * choice that routes (nothing was picked, so no rule matches), else its first exit.
 */
export function skippedExit(node: FunnelNodeDef): string | undefined {
  if (isMultiChoice(node) && node.content.route) return ELSE_EXIT;
  return nodeExits(node)[0];
}

/**
 * The content a screen shows with variation `variantId`: that variation's slots merged over the
 * base content (the base as it is for none, or for an id the screen doesn't have). Variants only
 * hold copy and look slots, so the merge never changes options, questions or exits.
 */
export function variantContent<N extends FunnelNodeDef>(
  node: N,
  variantId: string | undefined,
): N["content"] {
  const variants: readonly { id: string; content: object }[] = node.variants ?? [];
  const variant = variants.find((v) => v.id === variantId);
  return variant ? { ...node.content, ...variant.content } : node.content;
}

/**
 * The content a visitor sees by phase-3 rules alone: the first variant whose `when` matches
 * (`matches`, the runtime's rule check), else the default, else the base content, with that
 * variant's id for analytics. `pickVariant` (funnel-graph.ts) also weighs wires and unions.
 */
export function nodeContent<N extends FunnelNodeDef>(
  node: N,
  matches: (rule: FunnelRule) => boolean,
): { content: N["content"]; variantId: string | undefined } {
  const variants: readonly FunnelVariantDef[] = node.variants ?? [];
  const variant =
    variants.find((v) => v.when !== undefined && matches(v.when)) ??
    variants.find((v) => v.default);
  return { content: variantContent(node, variant?.id), variantId: variant?.id };
}
