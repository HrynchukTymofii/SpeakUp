import { z } from "zod";
import { AudioMimeTypeSchema } from "./api/attempts.js";
import { SlugSchema } from "./api/courses.js";

/**
 * Web funnel contracts (SPEC §15). Answer options live here — not only in the web config — so the
 * API accepts exactly the values the funnel offers (the reference funnel does the same).
 * Labels are user-facing copy; values are stable ids stored in the DB. Never rename a value.
 */
export interface FunnelOption {
  value: string;
  label: string;
}

const opts = <const V extends string>(...pairs: [V, string][]) =>
  pairs.map(([value, label]) => ({ value, label }));

export const FUNNEL_OPTIONS = {
  goal: opts(
    ["job-interviews", "Job interviews"],
    ["pitching", "Pitching (investors, clients, demo day)"],
    ["presentations", "Presentations & public speaking"],
    ["meetings", "Meetings & calls at work"],
    ["conversations", "Everyday conversations"],
    ["clarity", "Clarity & accent"],
  ),
  situations: opts(
    ["meetings", "In meetings"],
    ["calls", "On calls / video"],
    ["groups", "Speaking to a group"],
    ["small-talk", "Small talk with strangers"],
    ["on-the-spot", "When I’m put on the spot"],
  ),
  language: opts(
    ["native", "Yes"],
    ["fluent", "No, I’m fluent"],
    ["intermediate", "No, I’m intermediate"],
    ["learning", "No, I’m still learning"],
  ),
  symptoms: opts(
    ["too-fast", "I talk too fast"],
    ["fillers", "I say “um”, “like”, “you know”"],
    ["lose-thread", "I lose my train of thought"],
    ["quiet", "My voice gets quiet"],
    ["repeat", "People ask me to repeat myself"],
  ),
  time: opts(["5", "5 min"], ["10", "10 min"], ["15", "15 min"], ["20", "20+ min"]),
  deadline: opts(
    ["week", "Within a week"],
    ["month", "Within a month"],
    ["months", "In a few months"],
    ["none", "No, just improving"],
  ),
  // "What should we work on first?" — offered from the result's top issues (+ confidence).
  focus: opts(
    ["pace", "Pace"],
    ["pauses", "Pauses"],
    ["fillers", "Filler words"],
    ["clarity", "Clarity"],
    ["accuracy", "Accuracy"],
    ["structure", "Structure"],
    ["voice", "Energy"],
    ["content", "What I say"],
    ["confidence", "Overall confidence"],
  ),
  yesNo: opts(["yes", "Yes"], ["no", "No"]),
} as const;

/**
 * The funnel's speaking check depends on the goal: answering "tell me about yourself" for an
 * interview is a different skill from a 30-second pitch. Each goal has its own impromptu
 * exercise (`check-<goal>`, seeded in packages/db); unknown or missing goal → `check-general`.
 */
export const GENERAL_SPEAKING_CHECK = "check-general";
export function speakingCheckSlug(goal: string | undefined): string {
  const known = FUNNEL_OPTIONS.goal.some((o) => o.value === goal);
  return known && goal ? `check-${goal}` : GENERAL_SPEAKING_CHECK;
}

type Values<K extends keyof typeof FUNNEL_OPTIONS> = (typeof FUNNEL_OPTIONS)[K][number]["value"];
const oneOf = <K extends keyof typeof FUNNEL_OPTIONS>(key: K) =>
  z.enum(FUNNEL_OPTIONS[key].map((o) => o.value) as [Values<K>, ...Values<K>[]]);

/**
 * Every answer the funnel collects, keyed by step id. All optional (answers arrive one step at
 * a time). Strict: unknown keys are rejected. The keys/values also satisfy
 * `OnboardingAnswersSchema`, because on claim they are copied into `User.onboarding`.
 */
export const FunnelAnswersSchema = z.strictObject({
  goal: oneOf("goal").optional(),
  situations: z.array(oneOf("situations")).max(5).optional(),
  language: oneOf("language").optional(),
  symptoms: z.array(oneOf("symptoms")).max(5).optional(),
  "self-rating": z.number().int().min(1).max(5).optional(),
  time: oneOf("time").optional(),
  deadline: oneOf("deadline").optional(),
  focus: oneOf("focus").optional(),
  "practice-now": oneOf("yesNo").optional(),
  reminders: oneOf("yesNo").optional(),
});
export type FunnelAnswers = z.infer<typeof FunnelAnswersSchema>;

/**
 * A funnel question's key (definition v2, `question.key`). Defined by the funnel, so it is open:
 * the session stores `{ [key]: answer }`, and the API checks each answer against the questions
 * of the funnel version the session plays (funnel-graph.ts `sessionAnswersSchema`).
 */
export const FunnelQuestionKeySchema = z.string().regex(/^[a-z0-9-]{1,64}$/);

/** One answer: an option value, several option values, or a slider's number. */
export const FunnelAnswerValueSchema = z.union([
  z.string().min(1).max(64),
  z.array(z.string().min(1).max(64)).max(20),
  z.number().int(),
]);
export type FunnelAnswerValue = z.infer<typeof FunnelAnswerValueSchema>;

/** Most answers a session can hold; far more than any funnel asks. */
export const FUNNEL_MAX_ANSWERS = 200;

/** A session's answers, keyed by question key. Shape only; the version's questions check values. */
export const FunnelSessionAnswersSchema = z
  .record(FunnelQuestionKeySchema, FunnelAnswerValueSchema)
  .refine((answers) => Object.keys(answers).length <= FUNNEL_MAX_ANSWERS, "Too many answers");
export type FunnelSessionAnswers = z.infer<typeof FunnelSessionAnswersSchema>;

/** Max length of an anonymous baseline recording (SPEC §9). */
export const FUNNEL_MAX_RECORDING_SEC = 45;

/**
 * A funnel's URL id (`/f/<slug>`). Same shape as lesson slugs, but shorter. It lives here, not in
 * api/funnels.ts, because that module imports the definition schema, which imports this file.
 */
export const FunnelSlugSchema = SlugSchema.min(1).max(64);
export type FunnelSlug = z.infer<typeof FunnelSlugSchema>;

/** ASCII control characters. Postgres rejects NUL in text, and none belong in a UTM value. */
// eslint-disable-next-line no-control-regex -- matching control characters is the point
export const CONTROL_CHARS = /[\u0000-\u001F\u007F]/g;

const attributionValue = z
  .string()
  .transform((value) => value.replace(CONTROL_CHARS, ""))
  .pipe(z.string().trim().min(1).max(200));

const attributionShape = {
  utmSource: attributionValue.optional(),
  utmMedium: attributionValue.optional(),
  utmCampaign: attributionValue.optional(),
  utmContent: attributionValue.optional(),
  utmTerm: attributionValue.optional(),
  referrerHost: z
    .string()
    .trim()
    .max(200)
    .regex(
      /^(?=.{1,253}$)[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)*$/i,
      "referrerHost must be a hostname, not a URL",
    )
    .optional(),
};

/**
 * First-touch attribution sent when a guest session is created. Only the referrer's HOST is
 * kept: a full referrer URL can carry search terms or other personal data in its path/query.
 */
export const FunnelAttributionSchema = z.strictObject(attributionShape);
export type FunnelAttribution = z.infer<typeof FunnelAttributionSchema>;

/**
 * The same fields, but an invalid value is dropped instead of failing the parse. Attribution
 * comes from the landing URL (visitor-controlled) and is persisted first-touch, so rejecting
 * it would block that visitor's guest session on every retry. Unknown keys are still an error:
 * the web client only ever sends the fields above.
 */
const LenientFunnelAttributionSchema = z.strictObject({
  utmSource: attributionShape.utmSource.catch(undefined),
  utmMedium: attributionShape.utmMedium.catch(undefined),
  utmCampaign: attributionShape.utmCampaign.catch(undefined),
  utmContent: attributionShape.utmContent.catch(undefined),
  utmTerm: attributionShape.utmTerm.catch(undefined),
  referrerHost: attributionShape.referrerHost.catch(undefined),
});

/**
 * POST /v1/funnel/sessions body. Everything is optional — older web builds send no body at all.
 * `funnel.version` is the content revision the guest was shown (`Funnel.version`).
 */
export const CreateFunnelSessionBodySchema = z.strictObject({
  funnel: z.strictObject({ slug: FunnelSlugSchema, version: z.number().int().min(1) }).optional(),
  // Lenient: bad attribution must never cost us the session (see the schema above).
  attribution: LenientFunnelAttributionSchema.optional(),
});
export type CreateFunnelSessionBody = z.infer<typeof CreateFunnelSessionBodySchema>;

/**
 * A session's A/B split draws (`FunnelSession.splits`): split node id → the branch id drawn. Both
 * are ids of the funnel graph (lowercase letters, digits and -).
 */
export const SessionSplitsSchema = z.record(
  z.string().regex(/^[a-z0-9-]{1,64}$/),
  z.string().regex(/^[a-z0-9-]{1,64}$/),
);
export type SessionSplits = z.infer<typeof SessionSplitsSchema>;

/**
 * POST /v1/funnel/sessions → the guest token, shown ONCE (the server keeps only its hash), and
 * the branch drawn for each A/B split of the version the session plays. `splits` is missing from
 * an API older than splits.
 */
export const CreateFunnelSessionResponseSchema = z.object({
  token: z.string(),
  splits: SessionSplitsSchema.optional(),
});
export type CreateFunnelSessionResponse = z.infer<typeof CreateFunnelSessionResponseSchema>;

/** Most hops one PATCH carries: the wires walked since the last save, a handful at most. */
export const FUNNEL_HOPS_MAX = 20;

const GraphIdSchema = z.string().regex(/^[a-z0-9-]{1,64}$/);

/**
 * One wire of the funnel graph a visitor walked: out of exit `exit` of node `from` into node `to`
 * (also through nodes without UI: routers, splits, unions). The start is `from` and `exit` null,
 * `to` the start node. The funnel insights count these (FunnelHop).
 */
export const FunnelHopSchema = z.strictObject({
  from: GraphIdSchema.nullable(),
  exit: GraphIdSchema.nullable(),
  to: GraphIdSchema,
});
export type FunnelHop = z.infer<typeof FunnelHopSchema>;

/**
 * PATCH /v1/funnel/sessions/current — answers are merged into what's stored. Keys are the
 * funnel's question keys; the API checks them against the version the session plays. `hops`: the
 * wires walked since the last PATCH (older web builds send none); the API keeps those that are
 * wires of that version.
 */
export const UpdateFunnelSessionBodySchema = z.strictObject({
  answers: FunnelSessionAnswersSchema,
  currentStep: z
    .string()
    .regex(/^[a-z0-9-]{1,64}$/)
    .optional(),
  hops: z.array(FunnelHopSchema).max(FUNNEL_HOPS_MAX).optional(),
});
export type UpdateFunnelSessionBody = z.infer<typeof UpdateFunnelSessionBodySchema>;

/**
 * PATCH /v1/funnel/sessions/current → the session's split draws (a session that had none for a
 * split of its version gets it now). An API older than splits answers 204 with no body.
 */
export const UpdateFunnelSessionResponseSchema = z.object({ splits: SessionSplitsSchema });
export type UpdateFunnelSessionResponse = z.infer<typeof UpdateFunnelSessionResponseSchema>;

/**
 * PUT /v1/funnel/sessions/current/email — the email gate (Unmuted v1): the visitor's email and
 * whether they want speaking tips, before the paywall and without an account. 204.
 */
export const SetFunnelEmailBodySchema = z.strictObject({
  email: z.string().trim().toLowerCase().max(254).pipe(z.email()),
  marketingOptIn: z.boolean(),
});
export type SetFunnelEmailBody = z.input<typeof SetFunnelEmailBodySchema>;

/**
 * POST /v1/funnel/sessions/current/offer — starts the paywall's countdown, once per session (the
 * API decides how long, from the funnel's paywall), and answers when it ends; null when the
 * paywall has no timer. After it, the intro prices are gone for real (spec §31).
 */
export const FunnelOfferResponseSchema = z.object({ expiresAt: z.iso.datetime().nullable() });
export type FunnelOfferResponse = z.infer<typeof FunnelOfferResponseSchema>;

/** POST /v1/funnel/attempts — the anonymous baseline. Turnstile proves a human is recording. */
export const CreateFunnelAttemptBodySchema = z.strictObject({
  mimeType: AudioMimeTypeSchema,
  turnstileToken: z.string().min(1).max(2048),
});
export type CreateFunnelAttemptBody = z.input<typeof CreateFunnelAttemptBodySchema>;

/** GET /v1/funnel/attempts/:id — progress only. The result is shown only after the claim. */
export const FunnelAttemptStatusResponseSchema = z.object({
  attempt: z.object({
    id: z.string(),
    status: z.enum(["awaiting_upload", "queued", "processing", "completed", "failed"]),
    stage: z.enum([
      "awaiting_upload",
      "queued",
      "transcribing",
      "analyzing",
      "completed",
      "failed",
    ]),
  }),
});
export type FunnelAttemptStatusResponse = z.infer<typeof FunnelAttemptStatusResponseSchema>;

/**
 * POST /v1/funnel/claim (Clerk JWT in Authorization). The guest token goes in the BODY because
 * the Authorization header already carries the Clerk token.
 */
export const ClaimFunnelBodySchema = z.strictObject({ guestToken: z.string().min(1).max(200) });
export type ClaimFunnelBody = z.infer<typeof ClaimFunnelBodySchema>;

export const ClaimFunnelResponseSchema = z.object({
  /** The baseline attempt now owned by the user (null if they never recorded one). */
  attemptId: z.string().nullable(),
});
export type ClaimFunnelResponse = z.infer<typeof ClaimFunnelResponseSchema>;
