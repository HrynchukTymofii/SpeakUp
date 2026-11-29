import { z } from "zod";
import {
  FUNNEL_OPTIONS,
  FunnelAnswersSchema,
  FunnelQuestionKeySchema,
  type FunnelAnswers,
  type FunnelSessionAnswers,
} from "./funnel.js";
import {
  FunnelDefinitionSchema,
  FunnelRuleSchema,
  FunnelStepIdSchema,
  FunnelDraftDefinitionSchema,
  isAllowedAnswerValue,
  LoaderStepSchema,
  MultiChoiceStepSchema,
  NEEDS_BEFORE,
  ReflectionStepSchema,
  ruleKeys,
  SingleChoiceStepSchema,
  SliderStepSchema,
  TYPE_NAMES,
  VideoLessonStepSchema,
  type FunnelAnswerKey,
  type FunnelDraftDefinition,
  type FunnelStepDef,
} from "./funnel-definition.js";
import {
  FunnelNodeSchema,
  FunnelQuestionSchema,
  NEXT_EXIT,
  nodeExits,
  type FunnelNodeDef,
  type FunnelQuestionDef,
  type FunnelTemplateOption,
} from "./funnel-templates.js";

/**
 * Funnel definition v2 (funnel builder phase 2, SPEC §15.3): the funnel is a graph, not a list.
 * Nodes are screens keyed by id (the id is also the URL segment); edges say where each exit of a
 * screen leads. Each screen is a template filled with content (funnel-templates.ts); a question
 * names its own key (`question.key`) and, optionally, which app field the answer fills
 * (`question.savesTo`).
 *
 * v1 lists may still be stored (rows saved before the graph editor) and are still accepted from
 * an editor; everything that runs or edits a funnel converts them with `toV2` first.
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

// ---------- Phase-2 nodes ----------

/**
 * The node shape of phase 2, before templates: the v1 step fields keyed by `type`. Nothing stores
 * it (admins save v1 lists), but a web build can still be served one by an API not yet deployed,
 * or from a cached response, so reading a v2 graph upgrades such nodes (`upgradeLegacyGraph`).
 * Remove once every deployed API sends template nodes (SPEC §12).
 */
const PositionSchema = z.strictObject({ x: z.number().finite(), y: z.number().finite() });
const legacyBase = { showIf: FunnelRuleSchema.optional(), position: PositionSchema.optional() };
const legacyPlain = <T extends string>(type: T) =>
  z.strictObject({ ...legacyBase, type: z.literal(type) });
const LegacyNodeSchema = z.discriminatedUnion("type", [
  SingleChoiceStepSchema.omit({ id: true, answerKey: true }).extend({
    ...legacyBase,
    question: FunnelQuestionSchema,
    routeByAnswer: z.boolean().optional(),
  }),
  MultiChoiceStepSchema.omit({ id: true, answerKey: true }).extend({
    ...legacyBase,
    question: FunnelQuestionSchema,
  }),
  SliderStepSchema.omit({ id: true, answerKey: true }).extend({
    ...legacyBase,
    question: FunnelQuestionSchema,
  }),
  ReflectionStepSchema.omit({ id: true }).extend(legacyBase),
  VideoLessonStepSchema.omit({ id: true }).extend(legacyBase),
  LoaderStepSchema.omit({ id: true, questions: true }).extend({
    ...legacyBase,
    questions: z
      .array(
        z.strictObject({
          atPct: z.number().int().min(1).max(99),
          question: FunnelQuestionSchema,
          title: LoaderStepSchema.shape.title,
        }),
      )
      .max(5),
  }),
  legacyPlain("mic_permission"),
  legacyPlain("recording"),
  legacyPlain("auth_gate"),
  legacyPlain("results"),
  legacyPlain("plan_summary"),
  legacyPlain("paywall"),
]);
type LegacyNodeDef = z.infer<typeof LegacyNodeSchema>;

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
  const at = (...rest: (string | number)[]) => ["nodes", id, "content", ...rest];
  const values = (options: readonly FunnelTemplateOption[]) => options.map((o) => o.value);
  switch (node.template) {
    case "single_choice": {
      const { options, question } = node.content;
      return [
        {
          nodeId: id,
          question,
          kind: "single",
          // A provider (focusFromTopIssues) offers some of the focus values.
          values: Array.isArray(options) ? values(options) : FOCUS_VALUES,
          path: at("question"),
        },
      ];
    }
    case "multi_choice":
      return [
        {
          nodeId: id,
          question: node.content.question,
          kind: "multi",
          values: values(node.content.options),
          path: at("question"),
        },
      ];
    case "slider":
      return [
        {
          nodeId: id,
          question: node.content.question,
          kind: "number",
          values: null,
          path: at("question"),
        },
      ];
    case "loader_with_questions":
      return node.content.questions.map((q, i) => ({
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
 *
 * `path`: the screens the visitor went through. Given, only their questions count: two branches
 * may save the same app field, and a visitor who answered one, went back and took the other must
 * get the answer from the branch they're on, not whichever screen comes first in the definition.
 */
export function toAppAnswers(
  def: FunnelDefinitionV2,
  answers: FunnelSessionAnswers,
  path?: readonly string[],
): FunnelAnswers {
  const out: Record<string, unknown> = {};
  const onPath = path && new Set(path);
  for (const info of funnelQuestions(def)) {
    if (onPath && !onPath.has(info.nodeId)) continue;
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

/** Rules inside one node beyond its content (which its template checks): unique variant ids. */
function checkNode(id: string, node: FunnelNodeDef, issue: Issue): void {
  const seen = new Set<string>();
  node.variants?.forEach((variant, i) => {
    if (seen.has(variant.id)) issue(["nodes", id, "variants", i, "id"], "Duplicate variant id");
    seen.add(variant.id);
  });
}

const intersect = <T>(a: Set<T>, b: Set<T>) => new Set([...a].filter((x) => b.has(x)));

/** Where each exit leads: from → exit → to, for edges between real screens and exits only. */
function exitTargets(def: FunnelDefinitionV2): Map<string, Map<string, string>> {
  const { nodes, edges } = def;
  const out = new Map<string, Map<string, string>>();
  for (const edge of edges) {
    const from = Object.hasOwn(nodes, edge.from) ? nodes[edge.from] : undefined;
    if (!from || !Object.hasOwn(nodes, edge.to) || !nodeExits(from).includes(edge.exit)) continue;
    const exits = out.get(edge.from) ?? new Map<string, string>();
    if (!exits.has(edge.exit)) exits.set(edge.exit, edge.to);
    out.set(edge.from, exits);
  }
  return out;
}

/**
 * A graph's structure (SPEC §15.3), all a draft must have so it can be saved and edited: a start
 * among its screens; edges between screens that exist, from exits their source has, one per exit;
 * unique variant ids; each question key asked once; `savesTo` that fits its question. Content and
 * ids are the node schema's. A draft may be half-built: see checkGraphRules.
 */
function checkStructure(def: FunnelDefinitionV2, ctx: z.RefinementCtx): void {
  const issue: Issue = (path, message) => ctx.addIssue({ code: "custom", path, message });
  const { nodes, edges, start } = def;
  const node = (id: string) => (Object.hasOwn(nodes, id) ? nodes[id] : undefined);

  if (Object.keys(nodes).length === 0) return; // an empty draft: nothing to check yet
  if (!node(start)) {
    issue(["start"], start === "" ? "Choose a start screen" : `Start screen "${start}" not found`);
  }

  const seen = new Map<string, Set<string>>();
  edges.forEach((edge, i) => {
    const from = node(edge.from);
    if (!from) return issue(["edges", i, "from"], `Screen "${edge.from}" not found`);
    if (!node(edge.to)) return issue(["edges", i, "to"], `Screen "${edge.to}" not found`);
    if (!nodeExits(from).includes(edge.exit)) {
      return issue(["edges", i, "exit"], `"${edge.from}" has no exit "${edge.exit}"`);
    }
    const exits = seen.get(edge.from) ?? new Set<string>();
    if (exits.has(edge.exit))
      return issue(["edges", i], `Exit "${edge.exit}" has more than one edge`);
    exits.add(edge.exit);
    seen.set(edge.from, exits);
  });

  for (const [id, n] of Object.entries(nodes)) checkNode(id, n, issue);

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
}

/**
 * The graph rules (SPEC §15.3), which a funnel must pass to be published or served (a draft may
 * break them while it's being built): each exit of a screen connected once any is (a screen with
 * none connected ends the funnel, like a v1 list without a paywall); no loops; the start reaches
 * every screen; and the v1 order rules hold on EVERY path: a screen's prerequisites
 * (funnelFlowIssues) and the app fields its `showIf` and its variants' rules read come before it
 * on all paths into it, and an app field is saved once on any path. Edges the structure refuses
 * are left out, so this never reports them twice.
 */
function checkGraphRules(def: FunnelDefinitionV2, issue: Issue): void {
  const { nodes, start } = def;
  const ids = Object.keys(nodes);
  const node = (id: string) => (Object.hasOwn(nodes, id) ? nodes[id] : undefined);
  if (ids.length === 0) return;

  const out = exitTargets(def);
  const successors = (id: string) => [...new Set(out.get(id)?.values() ?? [])];

  for (const [id, n] of Object.entries(nodes)) {
    const connected = out.get(id);
    if (!connected) continue; // an end screen
    for (const exit of nodeExits(n)) {
      if (!connected.has(exit)) issue(["nodes", id], `Exit "${exit}" goes nowhere`);
    }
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
  if (!node(start)) return; // the structure says so

  // What every path into a screen has passed (types, saved app fields), and what some path has.
  type Seen = { types: Set<string>; fields: Set<FunnelAnswerKey>; anyFields: Set<string> };
  const before = new Map<string, Seen>([
    [start, { types: new Set(), fields: new Set(), anyFields: new Set() }],
  ]);
  for (const id of order) {
    const seen = before.get(id);
    const n = node(id);
    if (!seen || !n) continue; // not reachable from the start
    const at = ["nodes", id];

    // System templates carry the v1 step type names, so the v1 order rules apply as they are.
    const needsBefore = Object.entries(NEEDS_BEFORE).find(([type]) => type === n.template)?.[1];
    for (const { needs, why } of needsBefore ?? []) {
      if (!seen.types.has(needs)) {
        issue(at, `Needs the ${TYPE_NAMES[needs]} before it on every path: ${why}.`);
      }
    }
    // A rule only means what it says if its answers are known by the time the screen shows.
    const rules = [
      ...(n.showIf ? [{ rule: n.showIf, path: [...at, "showIf"] }] : []),
      ...(n.variants ?? []).map((v, i) => ({ rule: v.when, path: [...at, "variants", i, "when"] })),
    ];
    for (const { rule, path } of rules) {
      for (const key of new Set(ruleKeys(rule))) {
        if (!seen.fields.has(key)) {
          issue(path, `"${key}" isn't saved on every path before this screen`);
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
      types: new Set([...seen.types, n.template]),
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

/**
 * Why a graph can't be published or served yet (the graph rules: checkGraphRules), as paths into
 * the definition and messages; empty when it can. A draft may break them; publishing can't.
 */
export function graphRuleIssues(
  def: FunnelDefinitionV2,
): { path: (string | number)[]; message: string }[] {
  const found: { path: (string | number)[]; message: string }[] = [];
  checkGraphRules(def, (path, message) => found.push({ path, message }));
  return found;
}

/** A graph with at least `minNodes` screens; `start` names the first. */
const graphObject = <S extends z.ZodType<string>>(start: S, minNodes: number) =>
  z.strictObject({
    version: z.literal(2),
    start,
    nodes: z
      .record(FunnelStepIdSchema, FunnelNodeSchema)
      .refine((nodes) => Object.keys(nodes).length >= minNodes, "Add at least one screen")
      .refine(
        (nodes) => Object.keys(nodes).length <= FUNNEL_MAX_NODES,
        `A funnel has at most ${FUNNEL_MAX_NODES} screens`,
      ),
    edges: z.array(EdgeSchema).max(FUNNEL_MAX_NODES * 20),
  });

/**
 * What visitors are served: at least one screen, a start that is one of them, and every graph
 * rule.
 */
export const FunnelDefinitionV2Schema = graphObject(FunnelStepIdSchema, 1).superRefine(
  (def, ctx) => {
    checkStructure(def, ctx);
    checkGraphRules(def, (path, message) => ctx.addIssue({ code: "custom", path, message }));
  },
);
export type FunnelDefinitionV2 = z.infer<typeof FunnelDefinitionV2Schema>;

/**
 * What an admin works on and saves: the structure only (checkStructure), so a funnel can be built
 * bit by bit: no screens yet (a new funnel starts empty, with `start` ""), a screen nothing leads
 * to yet, an exit not connected yet, even a loop or a broken order on some path. The graph rules
 * (graphRuleIssues) are checked when it's published. The type is the same as FunnelDefinitionV2.
 */
export const FunnelDraftDefinitionV2Schema = graphObject(
  z.union([FunnelStepIdSchema, z.literal("")]),
  0,
).superRefine(checkStructure);
export type FunnelDraftDefinitionV2 = z.infer<typeof FunnelDraftDefinitionV2Schema>;

// ---------- Phase-2 nodes → template nodes ----------

/** A static option list with ids: each option's id is its value, so phase-2 exits still match. */
const withIds = (options: readonly { value: string; label: string }[]) =>
  options.map(({ value, label }) => ({ id: value, value, label }));

/** A phase-2 (typed) node as the template node that renders the same screen. */
function fromLegacyNode(node: LegacyNodeDef): FunnelNodeDef {
  const rest = {
    ...(node.showIf ? { showIf: node.showIf } : {}),
    ...(node.position ? { position: node.position } : {}),
  };
  const subtitle = (text: string | undefined) => (text === undefined ? {} : { subtitle: text });
  switch (node.type) {
    case "single_choice":
      return {
        template: "single_choice",
        content: {
          heading: node.title,
          ...subtitle(node.subtitle),
          question: node.question,
          options: Array.isArray(node.options) ? withIds(node.options) : node.options,
          ...(node.routeByAnswer === undefined ? {} : { routeByAnswer: node.routeByAnswer }),
        },
        ...rest,
      };
    case "multi_choice":
      return {
        template: "multi_choice",
        content: {
          heading: node.title,
          ...subtitle(node.subtitle),
          question: node.question,
          options: withIds(node.options),
        },
        ...rest,
      };
    case "slider":
      return {
        template: "slider",
        content: {
          heading: node.title,
          lowLabel: node.lowLabel,
          highLabel: node.highLabel,
          question: node.question,
        },
        ...rest,
      };
    case "reflection":
      // The reflection screen always showed the happy mascot.
      return {
        template: "statement",
        content:
          "personalizer" in node.content
            ? { personalizer: node.content.personalizer, mascot: "happy" }
            : { heading: node.content.title, body: node.content.body, mascot: "happy" },
        ...rest,
      };
    case "video_lesson":
      return {
        template: "video",
        content: {
          heading: node.title,
          takeaways: node.takeaways,
          unlockAfterSec: node.unlockAfterSec,
        },
        ...rest,
      };
    case "loader_with_questions":
      return {
        template: "loader_with_questions",
        content: {
          heading: node.title,
          checklist: node.checklist,
          durationMs: node.durationMs,
          questions: node.questions.map(({ atPct, question, title }) => ({
            atPct,
            question,
            heading: title,
          })),
        },
        ...rest,
      };
    default:
      // System screens: their built-in copy, nothing overridden.
      return { template: node.type, content: {}, ...rest };
  }
}

/**
 * Raw v2 JSON with any phase-2 node replaced by its template node; anything else is returned as
 * it is, for the schema to judge.
 */
export function upgradeLegacyGraph(raw: unknown): unknown {
  if (typeof raw !== "object" || raw === null || !("nodes" in raw)) return raw;
  const { nodes } = raw;
  if (typeof nodes !== "object" || nodes === null || Array.isArray(nodes)) return raw;
  const upgraded = Object.fromEntries(
    Object.entries(nodes).map(([id, node]) => {
      const legacy = LegacyNodeSchema.safeParse(node);
      return [id, legacy.success ? fromLegacyNode(legacy.data) : node];
    }),
  );
  return { ...raw, nodes: upgraded };
}

/**
 * A v2 graph as it may be read (a stored row, an API response): phase-2 nodes are upgraded to
 * template nodes first. Not for what the API sends: a preprocess can't be encoded.
 */
export const ReadableFunnelDefinitionV2Schema = z.preprocess(
  upgradeLegacyGraph,
  FunnelDefinitionV2Schema,
);

/** What `Funnel.definition` and `FunnelVersion.definition` may hold: a v1 list or a v2 graph. */
export const StoredFunnelDefinitionSchema = z.union([
  FunnelDefinitionSchema,
  ReadableFunnelDefinitionV2Schema,
]);
export type StoredFunnelDefinition = z.infer<typeof StoredFunnelDefinitionSchema>;

/**
 * What `Funnel.draftDefinition` may hold, and what the editor may be sent: a v1 list or a v2
 * graph, either possibly empty. No preprocess (unlike the stored definition), so the API can
 * also encode it: drafts are only ever saved with template nodes. Read with `toV2`.
 */
export const StoredFunnelDraftSchema = z.discriminatedUnion("version", [
  FunnelDraftDefinitionSchema,
  FunnelDraftDefinitionV2Schema,
]);
export type StoredFunnelDraft = z.infer<typeof StoredFunnelDraftSchema>;

// ---------- v1 → v2 ----------

/** A v1 answer key becomes a question of the same key that saves to the app field of that name. */
const appQuestion = (key: FunnelAnswerKey): FunnelQuestionDef => ({ key, savesTo: { field: key } });

/** A v1 step as the phase-2 node it was. */
function stepToLegacy(step: FunnelStepDef): LegacyNodeDef {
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
 * One v1 step as a v2 node (the id becomes the node's key): its template, filled with the step's
 * copy, so it renders exactly as the step did.
 */
export function stepToNode(step: FunnelStepDef): FunnelNodeDef {
  return fromLegacyNode(stepToLegacy(step));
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
