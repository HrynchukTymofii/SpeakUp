import {
  FUNNEL_OPTIONS,
  FunnelAnswerKeySchema,
  isBlockScreen,
  walkBlocks,
  type FunnelAnswerKey,
  type FunnelAnswers,
  type FunnelOption,
  type FunnelSessionAnswers,
} from "@speakup/shared";
import type { BlockFunnelDefinition } from "./graph";

/**
 * Template text (TemplateTextSchema) filled in for one visitor: `{{q:key}}` (any question's
 * answer, by its option labels), `{{answer:field}}` (an app field), and `{{count}}`, `{{days}}`,
 * `{{date}}` (what a screen works out). Same rules as apps/web/funnel/personalize.ts `fillText`,
 * ported because the renderer never imports an app.
 *
 * The result is plain text: Inline.tsx parses `[links](/x)`, `**bold**` and `*accent*` in the
 * definition's copy first and only then fills each piece, so an answer can never become markup.
 */

/** Option labels by question key, then value (for `{{q:key}}`). */
export type QuestionLabels = Record<string, Record<string, string>>;

export interface TextContext {
  /** The visitor's answers, by question key. */
  answers: FunnelSessionAnswers;
  /** The app's view of them (blockAppAnswers), for `{{answer:field}}`. */
  appAnswers: FunnelAnswers;
  labels: QuestionLabels;
  /** What the screen works out; a placeholder without a value is left as written. */
  values?: { count?: number; days?: number; date?: string };
}

/** Every choice's option labels in `def`: template choices and block options blocks. */
export function questionLabels(def: BlockFunnelDefinition): QuestionLabels {
  const labels: QuestionLabels = {};
  const add = (key: string, options: readonly { value: string; label: string }[]) => {
    const byValue = (labels[key] ??= {});
    for (const option of options) byValue[option.value] ??= option.label;
  };
  for (const node of Object.values(def.nodes)) {
    if (isBlockScreen(node)) {
      walkBlocks(node.content.blocks, (block) => {
        if (block.type === "options") add(block.question.key, block.options);
      });
      continue;
    }
    const content = node.content as { question?: { key: string }; options?: unknown };
    if (content.question && Array.isArray(content.options)) {
      add(content.question.key, content.options as { value: string; label: string }[]);
    }
  }
  return labels;
}

/** The option list each app field's values come from; `self-rating` is a bare number. */
const OPTIONS_BY_FIELD: Record<Exclude<FunnelAnswerKey, "self-rating">, readonly FunnelOption[]> = {
  goal: FUNNEL_OPTIONS.goal,
  situations: FUNNEL_OPTIONS.situations,
  language: FUNNEL_OPTIONS.language,
  symptoms: FUNNEL_OPTIONS.symptoms,
  time: FUNNEL_OPTIONS.time,
  deadline: FUNNEL_OPTIONS.deadline,
  focus: FUNNEL_OPTIONS.focus,
  "practice-now": FUNNEL_OPTIONS.yesNo,
  reminders: FUNNEL_OPTIONS.yesNo,
};

function fieldText(answers: FunnelAnswers, field: FunnelAnswerKey): string | undefined {
  if (field === "self-rating") {
    const rating = answers["self-rating"];
    return rating === undefined ? undefined : String(rating);
  }
  const raw = answers[field];
  const values: readonly string[] = Array.isArray(raw) ? raw : raw === undefined ? [] : [raw];
  if (values.length === 0) return undefined;
  const options = OPTIONS_BY_FIELD[field];
  return values.map((v) => options.find((o) => o.value === v)?.label ?? v).join(", ");
}

// The placeholder shapes TemplateTextSchema accepts, in one pattern: the text is filled in one
// pass, so an answer that itself reads like a placeholder is never filled again.
const PLACEHOLDER =
  /\{\{(?:q:([a-z0-9-]{1,64})(?:\|([^{}|]*))?|answer:([a-z-]+)(?:\|([^{}|]*))?|(count|days|date))\}\}/g;

/** `text` with every placeholder it can fill filled. Plain text in, plain text out. */
export function fillText(text: string, ctx: TextContext): string {
  if (!text.includes("{{")) return text;
  const values = ctx.values ?? {};
  return text.replace(
    PLACEHOLDER,
    (
      match,
      question: string | undefined,
      questionFallback: string | undefined,
      field: string | undefined,
      fieldFallback: string | undefined,
      value: "count" | "days" | "date" | undefined,
    ) => {
      if (question !== undefined) {
        const answer = Object.hasOwn(ctx.answers, question) ? ctx.answers[question] : undefined;
        const picked = Array.isArray(answer)
          ? answer
          : answer === undefined
            ? []
            : [String(answer)];
        if (picked.length === 0) return questionFallback ?? "";
        return picked.map((v) => ctx.labels[question]?.[v] ?? v).join(", ");
      }
      if (field !== undefined) {
        const key = FunnelAnswerKeySchema.safeParse(field);
        if (!key.success) return match;
        return fieldText(ctx.appAnswers, key.data) ?? fieldFallback ?? "";
      }
      const worked = value === undefined ? undefined : values[value];
      return worked === undefined ? match : String(worked);
    },
  );
}
