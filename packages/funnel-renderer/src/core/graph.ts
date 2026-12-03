import {
  FunnelDraftDefinitionV2Schema,
  FunnelNodeSchema,
  nodeExits,
  pickVariant,
  toAppAnswers,
  type FunnelAnswers,
  type FunnelDefinitionV2,
  type FunnelEdge,
  type FunnelNodeDef,
  type FunnelSessionAnswers,
  type FunnelVariantDef,
} from "@speakup/shared";

/**
 * A block funnel: the shared v2 graph (funnel-graph.ts), whose nodes may be block screens
 * (`template: "blocks"`) and which may carry a theme. The names below are the renderer's own
 * from before block screens were registered in FunnelNodeSchema; they stay as aliases of the
 * shared schemas and helpers so the displayer's code and its users don't change.
 */

/** Any node of a block funnel: a template node (screen or logic) or a block screen. */
export const BlockFunnelNodeSchema = FunnelNodeSchema;
export type BlockFunnelNode = FunnelNodeDef;

/** A node's exits: a block screen's from its blocks, any other from its template. */
export const blockNodeExits: (node: BlockFunnelNode) => string[] = nodeExits;

/**
 * What the displayer plays: the structure every saved draft has (FunnelDraftDefinitionV2Schema:
 * edges between nodes that exist, out of exits their source has, one per exit; unique variation
 * ids, one default at most; each question asked once per path), with at least one screen, a start
 * among them, and wires into variations their target has. Not the publishing rules: a walk is
 * bounded anyway (walk.ts), so a loop can't hang the page; publishing is the admin's job.
 */
export const BlockFunnelDefinitionSchema = FunnelDraftDefinitionV2Schema.superRefine((def, ctx) => {
  if (Object.keys(def.nodes).length === 0) {
    ctx.addIssue({ code: "custom", path: ["nodes"], message: "Add at least one screen" });
  }
  def.edges.forEach((edge, i) => {
    const to = Object.hasOwn(def.nodes, edge.to) ? def.nodes[edge.to] : undefined;
    if (edge.variant === undefined || !to) return;
    const variants: readonly { id: string }[] = to.variants ?? [];
    if (!variants.some((v) => v.id === edge.variant)) {
      ctx.addIssue({
        code: "custom",
        path: ["edges", i, "variant"],
        message: `"${edge.to}" has no variation "${edge.variant}"`,
      });
    }
  });
});
export type BlockFunnelDefinition = FunnelDefinitionV2;

/**
 * The app's view of the answers (`toAppAnswers`): the questions that save to an app field, block
 * screens' included. Only screens on `path` count when it's given (an answer left on a branch the
 * visitor went back from doesn't).
 */
export function blockAppAnswers(
  def: BlockFunnelDefinition,
  answers: FunnelSessionAnswers,
  path?: readonly string[],
): FunnelAnswers {
  return toAppAnswers(def, answers, path);
}

/** A variation of a screen: its id, its rule, whether it's the default. */
export type BlockVariant = FunnelVariantDef;

/**
 * Which variation of node `nodeId` a visitor sees (`pickVariant`, funnel-graph.ts):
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
  return pickVariant(def, nodeId, visit);
}
