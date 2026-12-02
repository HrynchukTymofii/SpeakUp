import {
  blockScreenExits,
  blockScreenQuestions,
  BlockScreenNodeSchema,
  FUNNEL_MAX_NODES,
  FunnelAnswersSchema,
  FunnelDraftDefinitionV2Schema,
  FunnelNodeSchema,
  FunnelStepIdSchema,
  FunnelThemeSchema,
  isBlockScreen,
  isMultiChoice,
  isSingleChoice,
  isUnionNode,
  matchesFunnelRule,
  nodeExits,
  toAppAnswers,
  walkBlocks,
  type BlockScreenNode,
  type FunnelAnswers,
  type FunnelDefinitionV2,
  type FunnelEdge,
  type FunnelNodeDef,
  type FunnelSessionAnswers,
  type FunnelUnionInput,
} from "@speakup/shared";
import { z } from "zod";

/**
 * A block funnel: the v2 graph (funnel-graph.ts) whose nodes may also be block screens
 * (`template: "blocks"`), plus an optional theme. Phase 1 kept block screens out of
 * FunnelNodeSchema so nothing stored changes; until they're registered there (SPEC §12), the
 * displayer reads its definitions with this schema.
 */

/** Any node of a block funnel: a template node (screen or logic) or a block screen. */
export const BlockFunnelNodeSchema = z.discriminatedUnion("template", [
  ...FunnelNodeSchema.options,
  BlockScreenNodeSchema,
]);
export type BlockFunnelNode = FunnelNodeDef | BlockScreenNode;

/** Same wire shape as a v2 graph's (from, exit, to, variant?). */
const EdgeSchema = FunnelDraftDefinitionV2Schema.shape.edges.element;

/** A node's exits: a block screen's from its blocks, any other from its template. */
export function blockNodeExits(node: BlockFunnelNode): string[] {
  return isBlockScreen(node) ? blockScreenExits(node.content) : nodeExits(node);
}

type Issue = (path: (string | number)[], message: string) => void;

/**
 * The structure every block funnel must have (as checkStructure in funnel-graph.ts, which isn't
 * exported and doesn't know block screens): a start among the nodes; edges between nodes that
 * exist, out of exits their source has, one per exit, into a variation their target has; unique
 * variation ids with at most one default. A walk is bounded anyway (walk.ts), so a loop can't
 * hang the page; the full publishing rules are the admin's job (phase 3).
 */
function checkStructure(def: BlockFunnelDefinition, issue: Issue): void {
  const { nodes, edges, start } = def;
  const node = (id: string) => (Object.hasOwn(nodes, id) ? nodes[id] : undefined);
  if (!node(start)) issue(["start"], `Start screen "${start}" not found`);

  const seen = new Map<string, Set<string>>();
  edges.forEach((edge, i) => {
    const from = node(edge.from);
    if (!from) return issue(["edges", i, "from"], `Screen "${edge.from}" not found`);
    const to = node(edge.to);
    if (!to) return issue(["edges", i, "to"], `Screen "${edge.to}" not found`);
    if (!blockNodeExits(from).includes(edge.exit)) {
      return issue(["edges", i, "exit"], `"${edge.from}" has no exit "${edge.exit}"`);
    }
    const exits = seen.get(edge.from) ?? new Set<string>();
    if (exits.has(edge.exit)) {
      return issue(["edges", i], `Exit "${edge.exit}" has more than one edge`);
    }
    exits.add(edge.exit);
    seen.set(edge.from, exits);
    const variants: readonly { id: string }[] = to.variants ?? [];
    if (edge.variant !== undefined && !variants.some((v) => v.id === edge.variant)) {
      issue(["edges", i, "variant"], `"${edge.to}" has no variation "${edge.variant}"`);
    }
  });

  for (const [id, n] of Object.entries(nodes)) {
    const ids = new Set<string>();
    let defaults = 0;
    const variants: readonly { id: string; default?: true }[] = n.variants ?? [];
    variants.forEach((variant, i) => {
      if (ids.has(variant.id)) issue(["nodes", id, "variants", i, "id"], "Duplicate variant id");
      ids.add(variant.id);
      if (variant.default && ++defaults > 1) {
        issue(["nodes", id, "variants", i, "default"], "Only one variation can be the default");
      }
    });
  }
}

export const BlockFunnelDefinitionSchema = z
  .strictObject({
    version: z.literal(2),
    start: FunnelStepIdSchema,
    nodes: z
      .record(FunnelStepIdSchema, BlockFunnelNodeSchema)
      .refine((nodes) => Object.keys(nodes).length >= 1, "Add at least one screen")
      .refine(
        (nodes) => Object.keys(nodes).length <= FUNNEL_MAX_NODES,
        `A funnel has at most ${FUNNEL_MAX_NODES} screens`,
      ),
    edges: z.array(EdgeSchema).max(FUNNEL_MAX_NODES * 20),
    /** The funnel's look; without one the displayer uses DEFAULT_FUNNEL_THEME. */
    theme: FunnelThemeSchema.optional(),
  })
  .superRefine((def, ctx) =>
    checkStructure(def, (path, message) => ctx.addIssue({ code: "custom", path, message })),
  );
export type BlockFunnelDefinition = z.infer<typeof BlockFunnelDefinitionSchema>;

const nodeOf = (def: BlockFunnelDefinition, id: string): BlockFunnelNode | undefined =>
  Object.hasOwn(def.nodes, id) ? def.nodes[id] : undefined;

/** The definition without its block screens: what the shared v2 helpers can read. */
function templateGraph(def: BlockFunnelDefinition): FunnelDefinitionV2 {
  const nodes: Record<string, FunnelNodeDef> = {};
  for (const [id, node] of Object.entries(def.nodes)) if (!isBlockScreen(node)) nodes[id] = node;
  return { version: 2, start: def.start, nodes, edges: [] };
}

/**
 * The app's view of the answers (as `toAppAnswers`, which reads template screens only), with the
 * block screens' questions that save to an app field folded in. Only screens on `path` count when
 * it's given (an answer left on a branch the visitor went back from doesn't).
 */
export function blockAppAnswers(
  def: BlockFunnelDefinition,
  answers: FunnelSessionAnswers,
  path?: readonly string[],
): FunnelAnswers {
  const out: Record<string, unknown> = { ...toAppAnswers(templateGraph(def), answers, path) };
  const onPath = path && new Set(path);
  for (const [id, node] of Object.entries(def.nodes)) {
    if (!isBlockScreen(node) || (onPath && !onPath.has(id))) continue;
    for (const info of blockScreenQuestions(id, node)) {
      const { key, savesTo } = info.question;
      const value = answers[key];
      if (!savesTo || value === undefined) continue;
      const values = info.values ?? [];
      const valid =
        info.kind === "single"
          ? typeof value === "string" && values.includes(value)
          : info.kind === "multi"
            ? Array.isArray(value) && value.every((v) => values.includes(v))
            : typeof value === "string";
      if (!valid) continue;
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
  }
  return FunnelAnswersSchema.parse(out);
}

/** The question key and value of option `optionId` on a choice node, if it has that option. */
function choiceOption(
  node: BlockFunnelNode,
  optionId: string,
): { key: string; value: string } | undefined {
  if (isBlockScreen(node)) {
    let found: { key: string; value: string } | undefined;
    walkBlocks(node.content.blocks, (block) => {
      if (found || block.type !== "options") return;
      const option = block.options.find((o) => o.id === optionId);
      if (option) found = { key: block.question.key, value: option.value };
    });
    return found;
  }
  if (isMultiChoice(node) || (isSingleChoice(node) && Array.isArray(node.content.options))) {
    const options = node.content.options as readonly { id: string; value: string }[];
    const option = options.find((o) => o.id === optionId);
    return option && { key: node.content.question.key, value: option.value };
  }
  return undefined;
}

function optionPicked(
  def: BlockFunnelDefinition,
  input: FunnelUnionInput,
  answers: FunnelSessionAnswers,
): boolean {
  const source = nodeOf(def, input.node);
  const option = source && choiceOption(source, input.option);
  if (!option) return false;
  const answer = answers[option.key];
  return Array.isArray(answer) ? answer.includes(option.value) : answer === option.value;
}

export interface BlockVariant {
  id: string;
  when?: Parameters<typeof matchesFunnelRule>[0];
  default?: true;
}

/**
 * Which variation of node `nodeId` a visitor sees, as `pickVariant` (funnel-graph.ts) but for
 * block screens too:
 *
 * 1. the variation the wire they came through (`arrivedVia`) points at;
 * 2. else the one a union points at whose options they all picked on their `path`: the union
 *    with the most inputs wins, and a tie goes to the variation higher in the list;
 * 3. else the first whose `when` rule matches the app's view of the answers;
 * 4. else the default.
 *
 * Undefined: the base content. An empty `path` (none known yet) counts every answer.
 */
export function pickBlockVariant(
  def: BlockFunnelDefinition,
  nodeId: string,
  visit: { arrivedVia?: FunnelEdge; answers: FunnelSessionAnswers; path: readonly string[] },
): BlockVariant | undefined {
  const node = nodeOf(def, nodeId);
  const variants: readonly BlockVariant[] | undefined = node?.variants;
  if (!variants) return undefined;
  const { arrivedVia, answers } = visit;

  const wired = arrivedVia?.to === nodeId && variants.find((v) => v.id === arrivedVia.variant);
  if (wired) return wired;

  const path = visit.path.length > 0 ? visit.path : undefined;
  const onPath = path && new Set(path);
  let best: { inputs: number; at: number } | undefined;
  for (const edge of def.edges) {
    if (edge.to !== nodeId || edge.variant === undefined) continue;
    const union = nodeOf(def, edge.from);
    const at = variants.findIndex((v) => v.id === edge.variant);
    if (!union || isBlockScreen(union) || !isUnionNode(union) || at === -1) continue;
    const { allOf } = union.content;
    const holds = allOf.every(
      (input) => (!onPath || onPath.has(input.node)) && optionPicked(def, input, answers),
    );
    const better =
      !best || allOf.length > best.inputs || (allOf.length === best.inputs && at < best.at);
    if (holds && better) best = { inputs: allOf.length, at };
  }
  if (best) return variants[best.at];

  const appAnswers = blockAppAnswers(def, answers, path);
  return (
    variants.find((v) => v.when !== undefined && matchesFunnelRule(v.when, appAnswers)) ??
    variants.find((v) => v.default)
  );
}
