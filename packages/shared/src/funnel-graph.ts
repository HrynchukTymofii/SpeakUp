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
  type FunnelRule,
  type FunnelStepDef,
} from "./funnel-definition.js";
import { blockScreenQuestions, blockVariantChanges, isBlockScreen } from "./funnel-block-screen.js";
import { TEXT_INPUT_MAX_LENGTH, walkBlocks } from "./funnel-blocks.js";
import {
  FunnelNodeSchema,
  FunnelQuestionSchema,
  isRouterNode,
  isRoutingNode,
  isMultiChoice,
  isScreenNode,
  isSingleChoice,
  isUnionNode,
  NEXT_EXIT,
  VOICE_CHECK_KEY,
  VOICE_CHECK_VALUES,
  nodeExits,
  nodeKinds,
  UNION_EXIT,
  VariantIdSchema,
  type FunnelNodeDef,
  type FunnelQuestionDef,
  type FunnelTemplateScreenNodeDef,
  type FunnelUnionInput,
  type FunnelVariantDef,
} from "./funnel-templates.js";
import { FunnelThemeSchema } from "./funnel-theme.js";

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

/**
 * One question a funnel asks, with what its answer may be. `values` is null for a slider and for
 * `text`, a typed answer on a block screen (any short string, never saved to an app field).
 */
export interface FunnelQuestionInfo {
  nodeId: string;
  question: FunnelQuestionDef;
  kind: AnswerKind | "text";
  values: readonly string[] | null;
  /** Where in the definition the question is, for validation messages. */
  path: (string | number)[];
}

function nodeQuestions(id: string, node: FunnelNodeDef): FunnelQuestionInfo[] {
  const at = (...rest: (string | number)[]) => ["nodes", id, "content", ...rest];
  const values = (options: readonly { value: string }[]) => options.map((o) => o.value);
  switch (node.template) {
    case "blocks":
      return blockScreenQuestions(id, node);
    case "single_choice":
    case "single_choice_bottom": {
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
    case "multi_choice_bottom":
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
    case "loader_ring":
      return node.content.questions.map((q, i) => ({
        nodeId: id,
        question: q.question,
        kind: "single",
        values: q.options ? q.options.map((o) => o.value) : YES_NO_VALUES,
        path: at("questions", i, "question"),
      }));
    case "mic_permission":
      return node.content.skipLabel
        ? [
            {
              nodeId: id,
              question: { key: VOICE_CHECK_KEY },
              kind: "single",
              values: [...VOICE_CHECK_VALUES],
              path: at("skipLabel"),
            },
          ]
        : [];
    case "profile":
      return [
        {
          nodeId: id,
          question: node.content.question,
          kind: "single",
          values: node.content.archetypes.map((a) => a.id),
          path: at("question"),
        },
      ];
    default:
      return [];
  }
}

/** Every question of a definition. */
export function funnelQuestions(def: FunnelDefinitionV2): FunnelQuestionInfo[] {
  return Object.entries(def.nodes).flatMap(([id, node]) => nodeQuestions(id, node));
}

/**
 * Is `value` an answer this question can hold? A slider holds a whole number from 1 to 5, a typed
 * answer a string of 1 to TEXT_INPUT_MAX_LENGTH characters.
 */
function isQuestionAnswer(info: FunnelQuestionInfo, value: unknown): boolean {
  if (info.kind === "text") {
    return typeof value === "string" && value.length >= 1 && value.length <= TEXT_INPUT_MAX_LENGTH;
  }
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

/** Each question key with the screens asking it (several only on separate branches). */
function questionsByKey(def: FunnelDefinitionV2): Map<string, FunnelQuestionInfo[]> {
  const byKey = new Map<string, FunnelQuestionInfo[]>();
  for (const info of funnelQuestions(def)) {
    byKey.set(info.question.key, [...(byKey.get(info.question.key) ?? []), info]);
  }
  return byKey;
}

/** An answer to any of the screens asking the key (each branch may offer its own options). */
const isAnswerTo = (infos: readonly FunnelQuestionInfo[], value: unknown) =>
  infos.some((info) => isQuestionAnswer(info, value));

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
        const infos = questions.get(key);
        if (!infos) {
          ctx.addIssue({
            code: "custom",
            path: [key],
            message: `This funnel doesn't ask "${key}"`,
          });
        } else if (!isAnswerTo(infos, value)) {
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
    const infos = questions.get(key);
    if (infos && isAnswerTo(infos, value)) out[key] = value as FunnelSessionAnswers[string];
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

/**
 * Exit `exit` of `from` leads to `to`. `variant`: the variation of `to` this wire shows (a wire
 * straight into a variation, or a union's `out`); without it, `pickVariant` decides.
 */
const EdgeSchema = z.strictObject({
  from: FunnelStepIdSchema,
  exit: z.string().min(1).max(64),
  to: FunnelStepIdSchema,
  variant: VariantIdSchema.optional(),
});
export type FunnelEdge = z.infer<typeof EdgeSchema>;

type Issue = (path: (string | number)[], message: string) => void;

/** `savesTo` must fit the question: same kind of answer, and values the app field can hold. */
function checkSavesTo(info: FunnelQuestionInfo, issue: Issue): void {
  const { savesTo } = info.question;
  if (!savesTo) return;
  const path = [...info.path, "savesTo"];
  // App fields hold known values; a typed answer could be anything (and may be personal).
  if (info.kind === "text") {
    issue(path, "A typed answer can't save to an app field");
    return;
  }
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

/**
 * Rules inside one node beyond its content (which its template checks): unique variant ids, and
 * at most one default (a draft may have none yet: publishing asks for one, checkGraphRules).
 */
function checkNode(id: string, node: FunnelNodeDef, issue: Issue): void {
  if (!isScreenNode(node)) return;
  const seen = new Set<string>();
  let defaults = 0;
  node.variants?.forEach((variant: FunnelVariantDef, i) => {
    const at = ["nodes", id, "variants", i];
    if (seen.has(variant.id)) issue([...at, "id"], "Duplicate variant id");
    seen.add(variant.id);
    if (variant.default && ++defaults > 1) {
      issue([...at, "default"], "Only one variation can be the default");
    }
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
 * unique variant ids; each question key asked once on any path, as one kind of answer; `savesTo`
 * that fits its question. Content and ids are the node schema's. A draft may be half-built: see
 * checkGraphRules.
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

  // Each question key is asked once on any path, as one kind of answer, so an answer always
  // means one thing. Separate branches may each ask it (Unmuted v1 asks the age on a screen per
  // gender, with the pictures of that gender), but they must save it to the app the same way:
  // answers are mapped to app fields by key alone (toAppAnswers without a path), so differing
  // savesTo would all be applied. Twice on one block screen is that screen's own issue
  // (BlockScreenContentSchema).
  const reaches = reachability(def);
  const askedBy = new Map<string, FunnelQuestionInfo[]>();
  for (const info of funnelQuestions(def)) {
    const { key } = info.question;
    const earlier = askedBy.get(key) ?? [];
    const others = earlier.filter((other) => other.nodeId !== info.nodeId);
    const onOnePath = (other: FunnelQuestionInfo) =>
      reaches(other.nodeId, info.nodeId) || reaches(info.nodeId, other.nodeId);
    if (others.some((other) => other.kind !== info.kind || onOnePath(other))) {
      issue([...info.path, "key"], `Question "${key}" is asked by another screen too`);
    } else if (others.some((other) => !sameSavesTo(other.question, info.question))) {
      issue(
        [...info.path, "savesTo"],
        `Question "${key}" saves to the app differently on another screen`,
      );
    }
    askedBy.set(key, [...earlier, info]);
    checkSavesTo(info, issue);
  }
}

/** Both questions save to the same app field with the same map, or neither saves. */
function sameSavesTo(
  a: FunnelQuestionInfo["question"],
  b: FunnelQuestionInfo["question"],
): boolean {
  if (!a.savesTo || !b.savesTo) return !a.savesTo && !b.savesTo;
  if (a.savesTo.field !== b.savesTo.field) return false;
  const mapA = Object.entries(a.savesTo.map ?? {});
  const mapB = b.savesTo.map ?? {};
  return (
    mapA.length === Object.keys(mapB).length &&
    mapA.every(([from, to]) => Object.hasOwn(mapB, from) && mapB[from] === to)
  );
}

/** `reaches(a, b)`: some path of connected exits leads from screen a to screen b (loops too). */
function reachability(def: FunnelDefinitionV2): (from: string, to: string) => boolean {
  const out = exitTargets(def);
  const memo = new Map<string, Set<string>>();
  const below = (id: string): Set<string> => {
    const known = memo.get(id);
    if (known) return known;
    const found = new Set<string>();
    memo.set(id, found);
    const stack = [...(out.get(id)?.values() ?? [])];
    for (let next = stack.pop(); next !== undefined; next = stack.pop()) {
      if (found.has(next)) continue;
      found.add(next);
      stack.push(...(out.get(next)?.values() ?? []));
    }
    return found;
  };
  return (from, to) => below(from).has(to);
}

/**
 * The graph rules (SPEC §15.3), which a funnel must pass to be published or served (a draft may
 * break them while it's being built): each exit of a screen connected once any is (a screen with
 * none connected ends the funnel, like a v1 list without a paywall); no loops; the start reaches
 * every screen; and the v1 order rules hold on EVERY path: a screen's prerequisites
 * (funnelFlowIssues) and the app fields its `showIf` and its variants' rules read come before it
 * on all paths into it, and an app field is saved once on any path. Variations: a screen with
 * some has exactly one default, and a wire into one names a variation its target has. Unions: wired
 * to a screen, their inputs real options of single or multiple choices asked before that screen on
 * every path into it (so they're known when it shows); a union isn't a screen, so nothing need
 * lead to it. Edges the structure refuses are left out, so this never reports them twice.
 */
function checkGraphRules(def: FunnelDefinitionV2, issue: Issue): void {
  const { nodes, start } = def;
  const ids = Object.keys(nodes);
  const node = (id: string) => (Object.hasOwn(nodes, id) ? nodes[id] : undefined);
  if (ids.length === 0) return;

  const out = exitTargets(def);
  const successors = (id: string) => [...new Set(out.get(id)?.values() ?? [])];

  for (const [id, n] of Object.entries(nodes)) {
    if (isScreenNode(n) && n.variants && !n.variants.some((v: FunnelVariantDef) => v.default)) {
      issue(["nodes", id, "variants"], "Choose a default variation");
    }
    // A draft may hold a new block variation that changes nothing yet; what's published can't.
    if (isBlockScreen(n)) {
      n.variants?.forEach((v, i) => {
        if (!v.default && blockVariantChanges(v.content) === 0) {
          issue(
            ["nodes", id, "variants", i, "content"],
            `Variation "${v.id}" of screen "${id}" changes nothing yet`,
          );
        }
      });
    }
  }
  def.edges.forEach((edge, i) => {
    const to = node(edge.to);
    if (edge.variant === undefined || !to) return;
    const variants: readonly FunnelVariantDef[] = isScreenNode(to) ? (to.variants ?? []) : [];
    if (!variants.some((v) => v.id === edge.variant)) {
      issue(["edges", i, "variant"], `Screen "${edge.to}" has no variation "${edge.variant}"`);
    }
  });

  for (const [id, n] of Object.entries(nodes)) {
    const connected = out.get(id);
    // A screen with no exit connected ends the funnel; a router can't: it shows nothing.
    if (!connected && !isRoutingNode(n)) continue;
    for (const exit of nodeExits(n)) {
      if (!connected?.has(exit)) issue(["nodes", id], `Exit "${exit}" goes nowhere`);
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

  // What every path into a screen has passed (screens, types, saved app fields), and what some
  // path has saved.
  type Seen = {
    nodes: Set<string>;
    types: Set<string>;
    fields: Set<FunnelAnswerKey>;
    anyFields: Set<string>;
  };
  const before = new Map<string, Seen>([
    [start, { nodes: new Set(), types: new Set(), fields: new Set(), anyFields: new Set() }],
  ]);
  for (const id of order) {
    const seen = before.get(id);
    const n = node(id);
    if (!seen || !n) continue; // not reachable from the start
    const at = ["nodes", id];

    // System templates carry the v1 step type names, so the v1 order rules apply as they are.
    const kinds = nodeKinds(n);
    const needsBefore = Object.entries(NEEDS_BEFORE).find(([type]) => kinds.includes(type))?.[1];
    for (const { needs, why } of needsBefore ?? []) {
      // An email gate stands in for sign-up: the account is made after payment (Unmuted v1).
      const met = seen.types.has(needs) || (needs === "auth_gate" && seen.types.has("email_gate"));
      if (!met) {
        issue(at, `Needs the ${TYPE_NAMES[needs]} before it on every path: ${why}.`);
      }
    }
    // A rule only means what it says if its answers are known by the time the screen shows.
    const variants: readonly FunnelVariantDef[] = isScreenNode(n) ? (n.variants ?? []) : [];
    const rules = [
      ...(isScreenNode(n) && n.showIf ? [{ rule: n.showIf, path: [...at, "showIf"] }] : []),
      ...variants.flatMap((v, i) =>
        v.when ? [{ rule: v.when, path: [...at, "variants", i, "when"] }] : [],
      ),
      ...(isRouterNode(n)
        ? n.content.rules.map((r, i) => ({
            rule: r.when,
            path: [...at, "content", "rules", i, "when"],
          }))
        : []),
    ];
    const kind = isRouterNode(n) ? "router" : "screen";
    for (const { rule, path } of rules) {
      for (const key of new Set(ruleKeys(rule))) {
        if (!seen.fields.has(key)) {
          issue(path, `"${key}" isn't saved on every path before this ${kind}`);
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
      nodes: new Set([...seen.nodes, id]),
      types: new Set([...seen.types, ...kinds]),
      fields: new Set([...seen.fields, ...saved]),
      anyFields,
    };
    for (const to of successors(id)) {
      const known = before.get(to);
      before.set(
        to,
        known
          ? {
              nodes: intersect(known.nodes, after.nodes),
              types: intersect(known.types, after.types),
              fields: intersect(known.fields, after.fields),
              anyFields: new Set([...known.anyFields, ...after.anyFields]),
            }
          : after,
      );
    }
  }
  for (const id of ids) {
    const n = node(id);
    if (n && !isUnionNode(n) && !before.has(id))
      issue(["nodes", id], "Can't be reached from the start");
  }

  for (const [id, n] of Object.entries(nodes)) {
    if (!isUnionNode(n)) continue;
    const target = out.get(id)?.get(UNION_EXIT);
    if (target === undefined) {
      issue(["nodes", id], "Wire this union to a screen");
      continue;
    }
    const asked = before.get(target)?.nodes;
    n.content.allOf.forEach((input, i) => {
      const at = ["nodes", id, "content", "allOf", i];
      const source = node(input.node);
      if (!source) return issue(at, `Screen "${input.node}" not found`);
      const options = choiceOptions(source);
      if (options.length === 0) {
        return issue(at, `"${input.node}" isn't a single or multiple choice`);
      }
      if (!options.some((o) => o.id === input.option)) {
        return issue(at, `"${input.node}" has no option "${input.option}"`);
      }
      // An unreachable target is reported on its own.
      if (asked && !asked.has(input.node)) {
        issue(at, `"${input.node}" isn't asked on every path before "${target}"`);
      }
    });
  }
}

/** An option a union can name, with the question whose answer holds its value. */
type ChoiceOption = { id: string; value: string; key: string };

/**
 * The options a union can name on a node: a single choice's (static ones), a multiple choice's,
 * or those of a block screen's options blocks (option ids are unique on a screen). Empty for any
 * other node.
 */
function choiceOptions(node: FunnelNodeDef): ChoiceOption[] {
  const withKey = (key: string, options: readonly { id: string; value: string }[]) =>
    options.map(({ id, value }) => ({ id, value, key }));
  if (isBlockScreen(node)) {
    const found: ChoiceOption[] = [];
    walkBlocks(node.content.blocks, (block) => {
      if (block.type === "options") found.push(...withKey(block.question.key, block.options));
    });
    return found;
  }
  if (isMultiChoice(node)) return withKey(node.content.question.key, node.content.options);
  if (isSingleChoice(node) && Array.isArray(node.content.options)) {
    return withKey(node.content.question.key, node.content.options);
  }
  return [];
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

// ---------- Which variation a visitor sees ----------

/**
 * Does a `showIf` or variant rule hold for these answers (the app's view, `toAppAnswers`)? An
 * unanswered field equals nothing, so `notEquals` on it is true and `in` false; an emptied
 * multiple choice counts as unanswered.
 */
export function matchesFunnelRule(rule: FunnelRule, answers: FunnelAnswers): boolean {
  if ("all" in rule) return rule.all.every((r) => matchesFunnelRule(r, answers));
  if ("any" in rule) return rule.any.some((r) => matchesFunnelRule(r, answers));
  if ("not" in rule) return !matchesFunnelRule(rule.not, answers);
  const value: unknown = answers[rule.answer];
  const answered = Array.isArray(value) ? value.length > 0 : value !== undefined;
  switch (rule.op) {
    case "equals":
      return value === rule.value;
    case "notEquals":
      return value !== rule.value;
    case "in":
      return rule.values.some((v) => v === value);
    case "includes":
      return Array.isArray(value) && (value as readonly unknown[]).includes(rule.value);
    case "answered":
      return answered;
    case "notAnswered":
      return !answered;
  }
}

/** Did the visitor pick this option (of a single or multiple choice)? */
function optionPicked(
  def: FunnelDefinitionV2,
  input: FunnelUnionInput,
  answers: FunnelSessionAnswers,
): boolean {
  const source = Object.hasOwn(def.nodes, input.node) ? def.nodes[input.node] : undefined;
  const option = source && choiceOptions(source).find((o) => o.id === input.option);
  if (!option) return false;
  const answer = answers[option.key];
  return Array.isArray(answer) ? answer.includes(option.value) : answer === option.value;
}

/**
 * Which variation of screen `nodeId` a visitor sees (undefined: the base content, for a screen
 * without variations, or a phase-3 one with no default when no rule matches):
 *
 * 1. the variation the wire they came through (`arrivedVia`) points at;
 * 2. else the one a union points at whose options they all picked on their `path`: the union
 *    with the most inputs wins, and a tie goes to the variation higher in the stack;
 * 3. else the first whose phase-3 `when` rule matches;
 * 4. else the default.
 *
 * `answers` are by question key. Only screens on `path` count (an answer left on a branch the
 * visitor went back from doesn't); an empty path (none known yet) counts every answer.
 */
export function pickVariant(
  def: FunnelDefinitionV2,
  nodeId: string,
  visit: { arrivedVia?: FunnelEdge; answers: FunnelSessionAnswers; path: readonly string[] },
): FunnelVariantDef | undefined {
  const node = Object.hasOwn(def.nodes, nodeId) ? def.nodes[nodeId] : undefined;
  if (!node || !isScreenNode(node) || !node.variants) return undefined;
  const variants: readonly FunnelVariantDef[] = node.variants;
  const { arrivedVia, answers } = visit;

  const wired = arrivedVia?.to === nodeId && variants.find((v) => v.id === arrivedVia.variant);
  if (wired) return wired;

  const path = visit.path.length > 0 ? visit.path : undefined;
  const onPath = path && new Set(path);
  let best: { inputs: number; at: number } | undefined;
  for (const edge of def.edges) {
    if (edge.to !== nodeId || edge.variant === undefined) continue;
    const union = Object.hasOwn(def.nodes, edge.from) ? def.nodes[edge.from] : undefined;
    const at = variants.findIndex((v) => v.id === edge.variant);
    if (!union || !isUnionNode(union) || at === -1) continue;
    const { allOf } = union.content;
    const holds = allOf.every(
      (input) => (!onPath || onPath.has(input.node)) && optionPicked(def, input, answers),
    );
    const better =
      !best || allOf.length > best.inputs || (allOf.length === best.inputs && at < best.at);
    if (holds && better) best = { inputs: allOf.length, at };
  }
  if (best) return variants[best.at];

  const appAnswers = toAppAnswers(def, answers, path);
  return (
    variants.find((v) => v.when !== undefined && matchesFunnelRule(v.when, appAnswers)) ??
    variants.find((v) => v.default)
  );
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
    /** The funnel's look (block screens); without one, DEFAULT_FUNNEL_THEME. */
    theme: FunnelThemeSchema.optional(),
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
function fromLegacyNode(node: LegacyNodeDef): FunnelTemplateScreenNodeDef {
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
      // System screens: their built-in copy, nothing overridden. (TypeScript can't pair each
      // type with its node across this many templates; each takes empty content.)
      return { template: node.type, content: {}, ...rest } as FunnelTemplateScreenNodeDef;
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
      return [id, legacy.success ? fromLegacyNode(legacy.data) : withDefaultVariant(node)];
    }),
  );
  return { ...raw, nodes: upgraded };
}

/**
 * A raw node whose variants have no default (phase 3: rules only, the base content shown when
 * none matched) with a default added last that changes nothing, so it shows what it always did.
 * Anything else is returned as it is.
 */
function withDefaultVariant(node: unknown): unknown {
  if (typeof node !== "object" || node === null || !("variants" in node)) return node;
  const { variants } = node;
  if (!Array.isArray(variants) || variants.length === 0) return node;
  const isDefault = (v: unknown) =>
    typeof v === "object" && v !== null && "default" in v && v.default === true;
  if (variants.some(isDefault)) return node;
  const ids = new Set(
    variants.map((v: unknown) =>
      typeof v === "object" && v !== null && "id" in v ? String(v.id) : "",
    ),
  );
  let id = "default";
  for (let n = 2; ids.has(id); n++) id = `default-${n}`;
  return { ...node, variants: [...variants, { id, default: true, content: {} }] };
}

/**
 * The graph with a default variation added to every screen whose variations have none (a phase-3
 * draft). Reading a served graph does this already (ReadableFunnelDefinitionV2Schema); the editor
 * does it when it opens a draft, so the screen can be published.
 */
export function withDefaultVariants(def: FunnelDefinitionV2): FunnelDefinitionV2 {
  const nodes = Object.fromEntries(
    Object.entries(def.nodes).map(([id, node]) => [id, withDefaultVariant(node) as FunnelNodeDef]),
  );
  return { ...def, nodes };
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
export function stepToNode(step: FunnelStepDef): FunnelTemplateScreenNodeDef {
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
