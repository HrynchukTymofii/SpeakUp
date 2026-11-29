import { z } from "zod";
import {
  FUNNEL_OPTIONS,
  FunnelAnswersSchema,
  FunnelQuestionKeySchema,
  type FunnelAnswers,
  type FunnelSessionAnswers,
} from "./funnel.js";
import {
  FunnelAnswerKeySchema,
  FunnelDefinitionSchema,
  FunnelRuleSchema,
  FunnelStepIdSchema,
  isAllowedAnswerValue,
  LoaderStepSchema,
  MultiChoiceStepSchema,
  ReflectionStepSchema,
  ruleKeys,
  SingleChoiceStepSchema,
  SliderStepSchema,
  VideoLessonStepSchema,
  type FunnelAnswerKey,
  type FunnelDraftDefinition,
  type FunnelStepDef,
  type FunnelStepType,
} from "./funnel-definition.js";
import { NEEDS_BEFORE, TYPE_NAMES } from "./funnel-screens.js";

/**
 * Funnel definition v2 (funnel builder phase 2, SPEC §15.3): the funnel is a graph, not a list.
 * Nodes are screens keyed by id (the id is also the URL segment); edges say where each exit of a
 * screen leads. Screens keep the v1 step fields, except that a question names its own key
 * (`question.key`) and, optionally, which app field the answer fills (`question.savesTo`).
 *
 * v1 lists are still stored and edited (the list editor saves v1 until the graph editor exists);
 * everything that runs a funnel converts with `toV2` first.
 */

/** Most screens in one funnel; a funnel stays readable well below this. */
export const FUNNEL_MAX_NODES = 100;

// ---------- Questions ----------

/** What a question's answer is: one value, several, or a number (the 1–5 slider). */
type AnswerKind = "single" | "multi" | "number";

/** Which kind of answer each app field holds (the 10 FunnelAnswers keys). */
const FIELD_KIND: Record<FunnelAnswerKey, AnswerKind> = {
  goal: "single",
  situations: "multi",
  language: "single",
  symptoms: "multi",
  "self-rating": "number",
  time: "single",
  deadline: "single",
  focus: "single",
  "practice-now": "single",
  reminders: "single",
};

const KIND_NAME: Record<AnswerKind, string> = {
  single: "single choice",
  multi: "multiple choice",
  number: "slider",
};

/**
 * Connects a question to the app: its answer is copied into this app field on sign-up. `map`
 * turns the screen's option values into the field's values; an option it leaves out stays funnel
 * data. Without `map`, the option values are already the field's values.
 */
const SavesToSchema = z.strictObject({
  field: FunnelAnswerKeySchema,
  map: z.record(z.string().min(1).max(64), z.string().min(1).max(64)).optional(),
});

const QuestionSchema = z.strictObject({
  key: FunnelQuestionKeySchema,
  savesTo: SavesToSchema.optional(),
});
export type FunnelQuestionDef = z.infer<typeof QuestionSchema>;

// ---------- Nodes ----------

const PositionSchema = z.strictObject({ x: z.number().finite(), y: z.number().finite() });

/** Every node: an optional `showIf` (skipped when false) and a canvas position (layout only). */
const nodeBase = { showIf: FunnelRuleSchema.optional(), position: PositionSchema.optional() };

const SingleChoiceNodeSchema = SingleChoiceStepSchema.omit({ id: true, answerKey: true }).extend({
  ...nodeBase,
  question: QuestionSchema,
  /** One exit per option (its value) instead of a single "next". */
  routeByAnswer: z.boolean().optional(),
});

const MultiChoiceNodeSchema = MultiChoiceStepSchema.omit({ id: true, answerKey: true }).extend({
  ...nodeBase,
  question: QuestionSchema,
});

const SliderNodeSchema = SliderStepSchema.omit({ id: true, answerKey: true }).extend({
  ...nodeBase,
  question: QuestionSchema,
});

const LoaderNodeSchema = LoaderStepSchema.omit({ id: true, questions: true }).extend({
  ...nodeBase,
  /** Yes/no questions: their options are always "yes" and "no". */
  questions: z
    .array(
      z.strictObject({
        atPct: z.number().int().min(1).max(99),
        question: QuestionSchema,
        title: LoaderStepSchema.shape.title,
      }),
    )
    .max(5),
});

const plainNode = <T extends string>(type: T) =>
  z.strictObject({ ...nodeBase, type: z.literal(type) });

export const FunnelNodeSchema = z.discriminatedUnion("type", [
  SingleChoiceNodeSchema,
  MultiChoiceNodeSchema,
  SliderNodeSchema,
  ReflectionStepSchema.omit({ id: true }).extend(nodeBase),
  VideoLessonStepSchema.omit({ id: true }).extend(nodeBase),
  plainNode("mic_permission"),
  plainNode("recording"),
  plainNode("auth_gate"),
  plainNode("results"),
  LoaderNodeSchema,
  plainNode("plan_summary"),
  plainNode("paywall"),
]);
export type FunnelNodeDef = z.infer<typeof FunnelNodeSchema>;

/** The exit an answer can't choose: every screen but a routing choice and the paywall has it. */
export const NEXT_EXIT = "next";

/**
 * A screen's exits. A single choice that routes by answer has one per option value; the paywall
 * has none (nobody gets past it); every other screen has "next".
 */
export function nodeExits(node: FunnelNodeDef): string[] {
  if (node.type === "paywall") return [];
  if (node.type === "single_choice" && node.routeByAnswer && Array.isArray(node.options)) {
    return node.options.map((option) => option.value);
  }
  return [NEXT_EXIT];
}

// ---------- Questions of a definition ----------

const FOCUS_VALUES = FUNNEL_OPTIONS.focus.map((option) => option.value);
const YES_NO_VALUES = FUNNEL_OPTIONS.yesNo.map((option) => option.value);

/** One question a funnel asks, with what its answer may be. `values` is null for a slider. */
export interface FunnelQuestionInfo {
  nodeId: string;
  question: FunnelQuestionDef;
  kind: AnswerKind;
  values: readonly string[] | null;
  /** Where in the definition the question is, for validation messages. */
  path: (string | number)[];
}

function nodeQuestions(id: string, node: FunnelNodeDef): FunnelQuestionInfo[] {
  const at = (...rest: (string | number)[]) => ["nodes", id, ...rest];
  switch (node.type) {
    case "single_choice":
      return [
        {
          nodeId: id,
          question: node.question,
          kind: "single",
          // A provider (focusFromTopIssues) offers some of the focus values.
          values: Array.isArray(node.options) ? node.options.map((o) => o.value) : FOCUS_VALUES,
          path: at("question"),
        },
      ];
    case "multi_choice":
      return [
        {
          nodeId: id,
          question: node.question,
          kind: "multi",
          values: node.options.map((o) => o.value),
          path: at("question"),
        },
      ];
    case "slider":
      return [
        { nodeId: id, question: node.question, kind: "number", values: null, path: at("question") },
      ];
    case "loader_with_questions":
      return node.questions.map((q, i) => ({
        nodeId: id,
        question: q.question,
        kind: "single",
        values: YES_NO_VALUES,
        path: at("questions", i, "question"),
      }));
    default:
      return [];
  }
}

/** Every question of a definition. */
export function funnelQuestions(def: FunnelDefinitionV2): FunnelQuestionInfo[] {
  return Object.entries(def.nodes).flatMap(([id, node]) => nodeQuestions(id, node));
}

/** Is `value` an answer this question can hold? A slider holds a whole number from 1 to 5. */
function isQuestionAnswer(info: FunnelQuestionInfo, value: unknown): boolean {
  if (info.kind === "number") {
    return typeof value === "number" && Number.isInteger(value) && value >= 1 && value <= 5;
  }
  const values = info.values ?? [];
  if (info.kind === "single") return typeof value === "string" && values.includes(value);
  return (
    Array.isArray(value) &&
    value.length <= values.length &&
    new Set(value).size === value.length &&
    value.every((v) => typeof v === "string" && values.includes(v))
  );
}

const questionsByKey = (def: FunnelDefinitionV2) =>
  new Map(funnelQuestions(def).map((info) => [info.question.key, info]));

/**
 * What a session playing this definition may store: only its questions' keys, each with one of
 * its options (or, for a slider, a number in range). Replaces the fixed 10-key answer object.
 */
export function sessionAnswersSchema(def: FunnelDefinitionV2) {
  const questions = questionsByKey(def);
  return z
    .record(FunnelQuestionKeySchema, z.unknown())
    .superRefine((answers, ctx) => {
      for (const [key, value] of Object.entries(answers)) {
        const info = questions.get(key);
        if (!info) {
          ctx.addIssue({
            code: "custom",
            path: [key],
            message: `This funnel doesn't ask "${key}"`,
          });
        } else if (!isQuestionAnswer(info, value)) {
          ctx.addIssue({ code: "custom", path: [key], message: `Not an answer to "${key}"` });
        }
      }
    })
    .transform((answers) => answers as FunnelSessionAnswers);
}

/** Stored answers (raw JSON) that are still answers to this definition; the rest is dropped. */
export function cleanSessionAnswers(def: FunnelDefinitionV2, raw: unknown): FunnelSessionAnswers {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return {};
  const questions = questionsByKey(def);
  const out: FunnelSessionAnswers = {};
  for (const [key, value] of Object.entries(raw)) {
    const info = questions.get(key);
    if (info && isQuestionAnswer(info, value)) out[key] = value as FunnelSessionAnswers[string];
  }
  return out;
}

/**
 * The app's view of a session's answers: only answers whose question saves to an app field,
 * mapped through `savesTo.map` and checked against that field. This is what reaches
 * `User.onboarding` on sign-up, and what personalized copy and `showIf` rules read.
 */
export function toAppAnswers(
  def: FunnelDefinitionV2,
  answers: FunnelSessionAnswers,
): FunnelAnswers {
  const out: Record<string, unknown> = {};
  for (const info of funnelQuestions(def)) {
    const { key, savesTo } = info.question;
    const value = answers[key];
    if (!savesTo || value === undefined || !isQuestionAnswer(info, value)) continue;
    const { field, map } = savesTo;
    let mapped: unknown = value;
    if (map && typeof value === "string") mapped = map[value];
    if (map && Array.isArray(value)) {
      const list = value.map((v) => map[v]).filter((v): v is string => v !== undefined);
      mapped = list.length > 0 ? [...new Set(list)] : undefined;
    }
    if (mapped !== undefined && FunnelAnswersSchema.safeParse({ [field]: mapped }).success) {
      out[field] = mapped;
    }
  }
  return FunnelAnswersSchema.parse(out);
}

// ---------- Definition ----------

const EdgeSchema = z.strictObject({
  from: FunnelStepIdSchema,
  exit: z.string().min(1).max(64),
  to: FunnelStepIdSchema,
});
export type FunnelEdge = z.infer<typeof EdgeSchema>;

type Issue = (path: (string | number)[], message: string) => void;

/** `savesTo` must fit the question: same kind of answer, and values the app field can hold. */
function checkSavesTo(info: FunnelQuestionInfo, issue: Issue): void {
  const { savesTo } = info.question;
  if (!savesTo) return;
  const path = [...info.path, "savesTo"];
  const { field, map } = savesTo;
  if (FIELD_KIND[field] !== info.kind) {
    issue([...path, "field"], `A ${KIND_NAME[info.kind]} can't save to ${field}`);
    return;
  }
  if (info.kind === "number") {
    if (map) issue([...path, "map"], "A slider saves its number as it is, without a map");
    return;
  }
  const values = info.values ?? [];
  if (map) {
    for (const [from, to] of Object.entries(map)) {
      if (!values.includes(from)) {
        issue([...path, "map", from], `"${from}" is not an option of this screen`);
      }
      if (!isAllowedAnswerValue(field, to)) {
        issue([...path, "map", from], `"${to}" is not a ${field} answer`);
      }
    }
    return;
  }
  for (const value of values) {
    if (!isAllowedAnswerValue(field, value)) issue(path, `"${value}" is not a ${field} answer`);
  }
}

/** Rules inside one node: unique option values, and only static options can route. */
function checkNode(id: string, node: FunnelNodeDef, issue: Issue): void {
  if (node.type !== "single_choice" && node.type !== "multi_choice") return;
  if (!Array.isArray(node.options)) {
    if (node.type === "single_choice" && node.routeByAnswer) {
      issue(["nodes", id, "routeByAnswer"], "Options from a provider can't route by answer");
    }
    return;
  }
  const seen = new Set<string>();
  node.options.forEach((option, i) => {
    if (seen.has(option.value)) {
      issue(["nodes", id, "options", i, "value"], "Duplicate option value");
    }
    seen.add(option.value);
  });
}

const intersect = <T>(a: Set<T>, b: Set<T>) => new Set([...a].filter((x) => b.has(x)));

/**
 * The graph rules (SPEC §15.3): the start exists and reaches every screen; each exit has exactly
 * one edge (a screen with none connected ends the funnel, like a v1 list without a paywall); no
 * loops; and the v1 order rules hold on EVERY path: a screen's prerequisites (funnelFlowIssues)
 * and the app fields its `showIf` reads come before it on all paths into it.
 */
function checkGraph(def: FunnelDefinitionV2, ctx: z.RefinementCtx): void {
  const issue: Issue = (path, message) => ctx.addIssue({ code: "custom", path, message });
  const { nodes, edges, start } = def;
  const ids = Object.keys(nodes);
  const node = (id: string) => (Object.hasOwn(nodes, id) ? nodes[id] : undefined);

  if (!node(start)) issue(["start"], `Start screen "${start}" not found`);

  // from → exit → to, keeping only edges that make sense.
  const out = new Map<string, Map<string, string>>();
  edges.forEach((edge, i) => {
    const from = node(edge.from);
    if (!from) return issue(["edges", i, "from"], `Screen "${edge.from}" not found`);
    if (!node(edge.to)) return issue(["edges", i, "to"], `Screen "${edge.to}" not found`);
    if (!nodeExits(from).includes(edge.exit)) {
      return issue(["edges", i, "exit"], `"${edge.from}" has no exit "${edge.exit}"`);
    }
    const exits = out.get(edge.from) ?? new Map<string, string>();
    if (exits.has(edge.exit)) {
      return issue(["edges", i], `Exit "${edge.exit}" has more than one edge`);
    }
    exits.set(edge.exit, edge.to);
    out.set(edge.from, exits);
  });
  const successors = (id: string) => [...new Set(out.get(id)?.values() ?? [])];

  for (const [id, n] of Object.entries(nodes)) {
    checkNode(id, n, issue);
    const connected = out.get(id);
    if (!connected) continue; // an end screen
    for (const exit of nodeExits(n)) {
      if (!connected.has(exit)) issue(["nodes", id], `Exit "${exit}" goes nowhere`);
    }
  }

  // Each question key is asked once, so an answer always means one thing.
  const askedBy = new Map<string, string>();
  for (const info of funnelQuestions(def)) {
    if (askedBy.has(info.question.key)) {
      issue(
        [...info.path, "key"],
        `Question "${info.question.key}" is asked by another screen too`,
      );
    }
    askedBy.set(info.question.key, info.nodeId);
    checkSavesTo(info, issue);
  }

  // Topological order (Kahn). Screens left over sit on a loop.
  const indegree = new Map(ids.map((id) => [id, 0]));
  for (const id of ids) {
    for (const to of successors(id)) indegree.set(to, (indegree.get(to) ?? 0) + 1);
  }
  const order: string[] = [];
  const ready = ids.filter((id) => indegree.get(id) === 0);
  for (let id = ready.shift(); id !== undefined; id = ready.shift()) {
    order.push(id);
    for (const to of successors(id)) {
      const left = (indegree.get(to) ?? 0) - 1;
      indegree.set(to, left);
      if (left === 0) ready.push(to);
    }
  }
  if (order.length < ids.length) {
    issue(["edges"], "The screens form a loop: a funnel only goes forward");
    return;
  }
  if (!node(start)) return;

  // What every path into a screen has passed (types, saved app fields), and what some path has.
  type Seen = { types: Set<FunnelStepType>; fields: Set<FunnelAnswerKey>; anyFields: Set<string> };
  const before = new Map<string, Seen>([
    [start, { types: new Set(), fields: new Set(), anyFields: new Set() }],
  ]);
  for (const id of order) {
    const seen = before.get(id);
    const n = node(id);
    if (!seen || !n) continue; // not reachable from the start
    const at = ["nodes", id];

    for (const { needs, why } of NEEDS_BEFORE[n.type] ?? []) {
      if (!seen.types.has(needs)) {
        issue(at, `Needs the ${TYPE_NAMES[needs]} before it on every path: ${why}.`);
      }
    }
    if (n.showIf) {
      for (const key of new Set(ruleKeys(n.showIf))) {
        if (!seen.fields.has(key)) {
          issue([...at, "showIf"], `"${key}" isn't saved on every path before this screen`);
        }
      }
    }
    const saved = nodeQuestions(id, n).flatMap((info) =>
      info.question.savesTo ? [info.question.savesTo.field] : [],
    );
    const anyFields = new Set(seen.anyFields);
    for (const field of saved) {
      if (anyFields.has(field)) issue(at, `"${field}" is already saved earlier on a path`);
      anyFields.add(field);
    }

    const after: Seen = {
      types: new Set([...seen.types, n.type]),
      fields: new Set([...seen.fields, ...saved]),
      anyFields,
    };
    for (const to of successors(id)) {
      const known = before.get(to);
      before.set(
        to,
        known
          ? {
              types: intersect(known.types, after.types),
              fields: intersect(known.fields, after.fields),
              anyFields: new Set([...known.anyFields, ...after.anyFields]),
            }
          : after,
      );
    }
  }
  for (const id of ids) {
    if (!before.has(id)) issue(["nodes", id], "Can't be reached from the start");
  }
}

export const FunnelDefinitionV2Schema = z
  .strictObject({
    version: z.literal(2),
    start: FunnelStepIdSchema,
    nodes: z
      .record(FunnelStepIdSchema, FunnelNodeSchema)
      .refine((nodes) => Object.keys(nodes).length >= 1, "Add at least one screen")
      .refine(
        (nodes) => Object.keys(nodes).length <= FUNNEL_MAX_NODES,
        `A funnel has at most ${FUNNEL_MAX_NODES} screens`,
      ),
    edges: z.array(EdgeSchema).max(FUNNEL_MAX_NODES * 20),
  })
  .superRefine(checkGraph);
export type FunnelDefinitionV2 = z.infer<typeof FunnelDefinitionV2Schema>;

/** What `Funnel.definition` and `FunnelVersion.definition` may hold: a v1 list or a v2 graph. */
export const StoredFunnelDefinitionSchema = z.union([
  FunnelDefinitionSchema,
  FunnelDefinitionV2Schema,
]);
export type StoredFunnelDefinition = z.infer<typeof StoredFunnelDefinitionSchema>;

// ---------- v1 → v2 ----------

/** A v1 answer key becomes a question of the same key that saves to the app field of that name. */
const appQuestion = (key: FunnelAnswerKey): FunnelQuestionDef => ({ key, savesTo: { field: key } });

/** One v1 step as a v2 node (the id becomes the node's key). */
export function stepToNode(step: FunnelStepDef): FunnelNodeDef {
  switch (step.type) {
    case "single_choice": {
      const { id: _id, answerKey, ...rest } = step;
      return { ...rest, question: appQuestion(answerKey) };
    }
    case "multi_choice": {
      const { id: _id, answerKey, ...rest } = step;
      return { ...rest, question: appQuestion(answerKey) };
    }
    case "slider": {
      const { id: _id, answerKey, ...rest } = step;
      return { ...rest, question: appQuestion(answerKey) };
    }
    case "loader_with_questions": {
      const { id: _id, questions, ...rest } = step;
      return {
        ...rest,
        questions: questions.map(({ answerKey, ...q }) => ({
          ...q,
          question: appQuestion(answerKey),
        })),
      };
    }
    default: {
      const { id: _id, ...rest } = step;
      return rest;
    }
  }
}

/**
 * A pure conversion: a v1 list becomes a chain of "next" edges (none out of a paywall), with
 * `showIf` kept and each question saving to the app field it always filled. So a v1 funnel plays
 * exactly as before. A v2 definition is returned as it is. An empty v1 draft becomes a graph
 * with no screens (and an empty `start`), which the runtime treats as "nothing to show".
 */
export function toV2(def: FunnelDraftDefinition | FunnelDefinitionV2): FunnelDefinitionV2 {
  if (def.version === 2) return def;
  const nodes: Record<string, FunnelNodeDef> = {};
  for (const step of def.steps) nodes[step.id] = stepToNode(step);
  const edges: FunnelEdge[] = [];
  def.steps.forEach((step, i) => {
    const next = def.steps[i + 1];
    if (next && step.type !== "paywall")
      edges.push({ from: step.id, exit: NEXT_EXIT, to: next.id });
  });
  return { version: 2, start: def.steps[0]?.id ?? "", nodes, edges };
}
