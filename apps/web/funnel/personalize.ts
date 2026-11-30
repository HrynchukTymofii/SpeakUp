import {
  FUNNEL_OPTIONS,
  FunnelAnswerKeySchema,
  type FunnelAnswerKey,
  type FunnelAnswers,
  type FunnelOption,
  type OptionsProviderName,
  type PersonalizerName,
} from "@speakup/shared";
import type { FunnelContext } from "./types";

/**
 * Personalized copy for the funnel (SPEC §15.3): small pure functions of the answers, so they're
 * easy to unit-test and to change without touching components.
 * Copy rule: no invented statistics or promises of outcomes.
 */

const REFLECTION_BY_GOAL: Record<string, { title: string; body: string }> = {
  "job-interviews": {
    title: "Interviews reward clear, structured answers more than perfect English.",
    body: "That’s a trainable skill — and we’ll start training it today.",
  },
  pitching: {
    title: "A great pitch sounds effortless because it was rehearsed out loud.",
    body: "Structure, pauses and how you use your voice decide whether people lean in.",
  },
  presentations: {
    title: "Confident speakers aren’t born. They rehearse out loud.",
    body: "Pace and pauses matter more than fancy words, and both improve with practice.",
  },
  meetings: {
    title: "In meetings, being clear beats being loud.",
    body: "Short, structured points get heard. We’ll help you practice exactly that.",
  },
  conversations: {
    title: "Everyday conversations get easier with small, regular practice.",
    body: "A few minutes of speaking out loud each day builds real comfort.",
  },
  clarity: {
    title: "Being understood is about rhythm, not about losing your accent.",
    body: "Pace, pauses and clear word endings make the biggest difference.",
  },
};
const DEFAULT_REFLECTION_1 = {
  title: "Speaking with confidence is a skill, not a personality trait.",
  body: "Like any skill, it gets better with focused practice.",
};

/** Step `reflection-1`: reacts to the goal. */
export function goalReflection(answers: FunnelAnswers): { title: string; body: string } {
  return (answers.goal && REFLECTION_BY_GOAL[answers.goal]) ?? DEFAULT_REFLECTION_1;
}

const REFLECTION_BY_SYMPTOM: Record<string, { title: string; body: string }> = {
  "too-fast": {
    title: "Speeding up is a nerves habit, not a skill gap.",
    body: "Your first exercise will measure your pace, so we can work from real numbers.",
  },
  fillers: {
    title: "Filler words are your brain buying time. Everyone uses them.",
    body: "We’ll count yours, then help you swap them for short, confident pauses.",
  },
  "lose-thread": {
    title: "Losing your train of thought usually means too many ideas at once.",
    body: "Simple structures — point, example, point — make it much easier to stay on track.",
  },
  quiet: {
    title: "A quiet voice is often a sign of rushing to finish.",
    body: "Slowing down and pausing gives your voice room. We’ll practice both.",
  },
  repeat: {
    title: "When people ask you to repeat yourself, pace is usually the fix.",
    body: "Your first exercise will show how fast you speak and where words get unclear.",
  },
};
const DEFAULT_REFLECTION_2 = {
  title: "Nerves change how we speak — usually in a few predictable ways.",
  body: "Your first exercise will measure them, so we can work from real numbers.",
};

/** Step `reflection-2`: reacts to the FIRST selected symptom (SPEC §15.2). */
export function symptomReflection(answers: FunnelAnswers): { title: string; body: string } {
  const first = answers.symptoms?.[0];
  return (first && REFLECTION_BY_SYMPTOM[first]) ?? DEFAULT_REFLECTION_2;
}

/** Step `focus`: the result's top 2 issues + "Overall confidence" (SPEC §15.2). */
export function focusOptions(topIssues: string[]): FunnelOption[] {
  const all = FUNNEL_OPTIONS.focus;
  const fromResult = topIssues
    .map((category) => all.find((o) => o.value === category))
    .filter((o): o is (typeof all)[number] => o !== undefined)
    .slice(0, 2);
  const confidence = all.find((o) => o.value === "confidence");
  // No result issues (e.g. a great take): fall back to the most common areas.
  const base =
    fromResult.length > 0 ? fromResult : all.filter((o) => ["pace", "fillers"].includes(o.value));
  return [...base, ...(confidence ? [confidence] : [])];
}

const FOCUS_LABEL: Record<string, string> = {
  pace: "find a comfortable pace",
  pauses: "use pauses with purpose",
  fillers: "replace filler words with pauses",
  clarity: "speak clearly and finish your words",
  accuracy: "read and speak precisely",
  structure: "structure what you say",
  voice: "bring your voice to life",
  content: "say more with fewer, sharper words",
  confidence: "build overall confidence",
};

const GOAL_LABEL: Record<string, string> = {
  "job-interviews": "job interviews",
  pitching: "pitching",
  presentations: "presentations",
  meetings: "meetings and calls",
  conversations: "everyday conversations",
  clarity: "being clearly understood",
};

export interface PlanWeek {
  week: number;
  title: string;
  detail: string;
}

/**
 * Step `plan`: a 4-week plan from goal, focus and time. Deliberately no promised outcomes
 * ("you'll be 40% more confident") — only what they'll practice (SPEC §15.2).
 */
export function buildPlan(answers: FunnelAnswers): {
  headline: string;
  minutesPerDay: string;
  weeks: PlanWeek[];
} {
  const focus = answers.focus ?? "confidence";
  const goal = answers.goal ? GOAL_LABEL[answers.goal] : undefined;
  const minutes = answers.time === "20" ? "20+" : (answers.time ?? "10");
  return {
    headline: goal ? `Your 4-week plan for ${goal}` : "Your 4-week speaking plan",
    minutesPerDay: minutes,
    weeks: [
      {
        week: 1,
        title: `Focus: ${FOCUS_LABEL[focus] ?? FOCUS_LABEL.confidence}`,
        detail: "Short daily exercises on your weakest area from today’s check.",
      },
      {
        week: 2,
        title: "Pace and pauses",
        detail: "Find your comfortable speed and learn where pauses help listeners.",
      },
      {
        week: 3,
        title: "Fewer fillers, clearer structure",
        detail: "Replace “um” with silence and practice simple answer structures.",
      },
      {
        week: 4,
        title: goal ? `Put it together: ${goal}` : "Put it together",
        detail: "Realistic practice for your goal, then a new check to compare with today.",
      },
    ],
  };
}

// ---------- Funnel definitions as data (SPEC §15.3) ----------

/** The option list each answer key's values come from; `self-rating` is a bare number. */
const OPTIONS_BY_KEY: Record<Exclude<FunnelAnswerKey, "self-rating">, readonly FunnelOption[]> = {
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

/** The user-facing text of an answer, or undefined when it isn't answered. */
function answerText(answers: FunnelAnswers, key: FunnelAnswerKey): string | undefined {
  if (key === "self-rating") {
    const rating = answers["self-rating"];
    return rating === undefined ? undefined : String(rating);
  }
  const raw = answers[key];
  const values: readonly string[] = Array.isArray(raw) ? raw : raw === undefined ? [] : [raw];
  if (values.length === 0) return undefined;
  const options = OPTIONS_BY_KEY[key];
  return values.map((v) => options.find((o) => o.value === v)?.label ?? v).join(", ");
}

// Same placeholder shape TemplateTextSchema accepts: {{answer:key}} or {{answer:key|fallback}}.
const ANSWER_PLACEHOLDER = /\{\{answer:([a-z-]+)(?:\|([^{}|]*))?\}\}/g;

/**
 * Fills `{{answer:key}}` placeholders in definition copy (TemplateText) with the answer's label
 * (multi answers joined with ", ", the self-rating as its number). Unanswered → the text after
 * `|`, or "" without one. Unknown keys are left as written; the schema rejects them on save.
 */
export function renderText(text: string, answers: FunnelAnswers): string {
  if (!text.includes("{{")) return text;
  return text.replace(ANSWER_PLACEHOLDER, (match, key: string, fallback?: string) => {
    const parsed = FunnelAnswerKeySchema.safeParse(key);
    if (!parsed.success) return match;
    return answerText(answers, parsed.data) ?? fallback ?? "";
  });
}

/** Reflection copy a stored definition can name (`content: { personalizer }`). */
export const PERSONALIZERS: Record<
  PersonalizerName,
  (ctx: FunnelContext) => { title: string; body: string }
> = {
  goalReflection: (ctx) => goalReflection(ctx.answers),
  symptomReflection: (ctx) => symptomReflection(ctx.answers),
};

/** Option lists a stored definition can name (`options: { provider }`). */
export const OPTIONS_PROVIDERS: Record<
  OptionsProviderName,
  (ctx: FunnelContext) => FunnelOption[]
> = {
  focusFromTopIssues: (ctx) => focusOptions(ctx.topIssues),
};

/** `{{q:<key>}}` or `{{q:<key>|fallback}}` in template text. */
const QUESTION_TEXT = /\{\{q:([a-z0-9-]{1,64})(?:\|([^{}|]*))?\}\}/g;

/**
 * Template text with every placeholder filled: any question's answer by its option label
 * (`{{q:…}}`, several joined by commas), what a reflection or plan works out (`{{count}}`,
 * `{{days}}`, `{{date}}`), then the app fields (`renderText`).
 */
export function fillText(
  text: string,
  ctx: FunnelContext,
  values: { count?: number; days?: number; date?: string } = {},
): string {
  if (!text.includes("{{")) return text;
  const filled = text
    .replace(QUESTION_TEXT, (_match, key: string, fallback?: string) => {
      const answer = ctx.questionAnswers[key];
      const picked = Array.isArray(answer) ? answer : answer === undefined ? [] : [String(answer)];
      if (picked.length === 0) return fallback ?? "";
      return picked.map((value) => ctx.labels?.[key]?.[value] ?? value).join(", ");
    })
    .replace(/\{\{(count|days|date)\}\}/g, (match, name: "count" | "days" | "date") =>
      values[name] === undefined ? match : String(values[name]),
    );
  return renderText(filled, ctx.answers);
}

const DAY_MS = 86_400_000;

/** Whole days from `today` to a YYYY-MM-DD date, at least 1; null for anything else. */
export function daysUntil(date: string, today: Date): number | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  if (!match) return null;
  const target = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  if (Number.isNaN(target.getTime())) return null;
  const start = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  return Math.max(1, Math.round((target.getTime() - start.getTime()) / DAY_MS));
}

/**
 * A reflection's numbers. count: the counter's answer as a number × `times` (0 unanswered).
 * days: to the date picked on the calendar's question, else that option's preset, else the
 * fallback.
 */
export function reflectionNumbers(
  content: {
    counter?: { answer: string; values: Record<string, number>; times: number } | undefined;
    calendar?: { answer: string; days: Record<string, number>; fallbackDays: number } | undefined;
  },
  ctx: FunnelContext,
  today: Date,
): { count?: number; days?: number } {
  const single = (key: string) => {
    const value = ctx.questionAnswers[key];
    return typeof value === "string" ? value : undefined;
  };
  const numbers: { count?: number; days?: number } = {};
  const { counter, calendar } = content;
  if (counter) {
    const answer = single(counter.answer);
    numbers.count = (answer === undefined ? 0 : (counter.values[answer] ?? 0)) * counter.times;
  }
  if (calendar) {
    const date = single(`${calendar.answer}-date`);
    const answer = single(calendar.answer);
    numbers.days =
      (date === undefined ? null : daysUntil(date, today)) ??
      (answer === undefined ? undefined : calendar.days[answer]) ??
      calendar.fallbackDays;
  }
  return numbers;
}
