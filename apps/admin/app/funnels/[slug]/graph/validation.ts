import {
  FunnelDraftDefinitionV2Schema,
  graphRuleIssues,
  missingScreens,
  type FunnelDefinitionV2,
  type FunnelNodeDef,
  type MissingScreen,
} from "@speakup/shared";
import type { FlowProblem } from "./model";
import { issueMessage } from "./node-form";
import { SLOTS } from "./screen-inspector";
import { nodeTitle } from "./templates";

/**
 * What's wrong with a funnel, placed on the canvas (funnel builder phase 4, brief §3.4): its
 * structure, which the shared draft schema checks (the API refuses to save a draft that breaks
 * it); the graph rules (`graphRuleIssues`: a draft may break them, publishing refuses); and the
 * paths `missingScreens` finds without a sign-up screen (publishing is refused) or a paywall
 * (only a suggestion). The schema and missingScreens stay the rules; this only says where
 * on the canvas each problem is.
 */

/** A problem as a screen or an edge shows it. */
export type ProblemMark = FlowProblem;

/** What a problem stops: saving the draft, publishing it, or nothing (a suggestion). */
export type Blocks = ProblemMark["blocks"];

/** How the canvas introduces a problem, by what it stops. */
export const BLOCKS_WORDS: Record<"save" | "publish" | "none", string> = {
  save: "Fix to save",
  publish: "Fix to publish",
  none: "Suggested",
};
export const blocksWord = (blocks: Blocks) => BLOCKS_WORDS[blocks ?? "none"];

/** "Fix to save: … . Suggested: …": what a screen reader hears after a node's or edge's name. */
export function marksText(marks: readonly ProblemMark[]): string {
  return marks.map((m) => `${blocksWord(m.blocks)}: ${m.message}`).join(". ");
}

/** A problem in the list: `nodeId` is the screen it's about, if it's about one. */
export type CanvasProblem = ProblemMark & { key: string; nodeId: string | undefined };

export type CanvasProblems = {
  /** Every problem, those that block saving first, then publishing, then suggestions. */
  list: CanvasProblem[];
  /** By screen id: each reason once. */
  byNode: Map<string, ProblemMark[]>;
  /** By edge id (`<from>:<exit>`, as `toFlow` names edges): each reason once. */
  byEdge: Map<string, ProblemMark[]>;
};

const RANK: Record<string, number> = { save: 0, publish: 1, null: 2 };
const rank = (blocks: Blocks) => RANK[String(blocks)] ?? 2;

/** A content field in the editor's words, for "Heading: Can't be empty". */
function fieldName(
  template: FunnelNodeDef["template"],
  key: string | undefined,
): string | undefined {
  if (key === undefined) return undefined;
  if (key === "question" || key === "questions") return "Question";
  if (key === "route" || key === "routeByAnswer") return "Routing";
  const slot = SLOTS[template].find((s) => s.key === key);
  if (!slot) return undefined;
  if ("label" in slot) return slot.label.replace(/ \(optional\)$/, "");
  const names: Record<string, string> = {
    mascot: "Mascot",
    image: "Image",
    video: "Video",
    button: "Button",
    options: "Options",
    personalizer: "Copy",
  };
  return names[slot.kind];
}

/** Edges that sit on a loop: the screen they lead to leads back to where they start. */
function loopEdges(def: FunnelDefinitionV2): string[] {
  const reaches = (from: string, to: string) => {
    const seen = new Set<string>();
    const stack = [from];
    for (let id = stack.pop(); id !== undefined; id = stack.pop()) {
      if (id === to) return true;
      if (seen.has(id)) continue;
      seen.add(id);
      for (const edge of def.edges) if (edge.from === id) stack.push(edge.to);
    }
    return false;
  };
  return def.edges.filter((e) => reaches(e.to, e.from)).map((e) => `${e.from}:${e.exit}`);
}

const PATH_WORDS: Record<MissingScreen["type"], { list: string; end: string; edge: string }> = {
  auth_gate: {
    list: "This path never reaches a sign-up screen",
    end: "A path ends here without a sign-up screen",
    edge: "On a path without a sign-up screen",
  },
  paywall: {
    list: "This path has no paywall",
    end: "A path ends here without a paywall",
    edge: "On a path without a paywall",
  },
};

export function canvasProblems(def: FunnelDefinitionV2): CanvasProblems {
  const list: CanvasProblem[] = [];
  const byNode = new Map<string, ProblemMark[]>();
  const byEdge = new Map<string, ProblemMark[]>();
  const mark = (map: Map<string, ProblemMark[]>, id: string, problem: ProblemMark) => {
    const marks = map.get(id) ?? [];
    if (!marks.some((m) => m.message === problem.message)) marks.push(problem);
    map.set(id, marks);
  };
  const node = (id: unknown) =>
    typeof id === "string" && Object.hasOwn(def.nodes, id) ? def.nodes[id] : undefined;
  const title = (id: string) => {
    const n = node(id);
    return n ? nodeTitle(n) : id;
  };

  // The structure (what the API needs to save the draft), then the graph rules (what it needs
  // to publish it: a draft may be half-built).
  const saveIssues = (FunnelDraftDefinitionV2Schema.safeParse(def).error?.issues ?? []).map(
    (issue) => ({ path: issue.path, message: issueMessage(issue), blocks: "save" as const }),
  );
  const publishIssues = graphRuleIssues(def).map((issue) => ({
    ...issue,
    blocks: "publish" as const,
  }));
  for (const { path, message, blocks } of [...saveIssues, ...publishIssues]) {
    const [where, at, part, key] = path;
    const screen = where === "nodes" ? node(at) : undefined;
    if (screen && typeof at === "string") {
      const field = part === "content" ? fieldName(screen.template, String(key)) : undefined;
      const text = field ? `${field}: ${message}` : message;
      mark(byNode, at, { blocks, message: text });
      list.push({ key: `${blocks}:${at}:${text}`, blocks, message: text, nodeId: at });
      continue;
    }
    if (where === "edges" && typeof at === "number") {
      const edge = def.edges[at];
      const from = edge && node(edge.from) ? edge.from : undefined;
      if (edge) mark(byEdge, `${edge.from}:${edge.exit}`, { blocks, message });
      list.push({ key: `${blocks}:edge:${at}:${message}`, blocks, message, nodeId: from });
      continue;
    }
    // The whole funnel: no start, a loop, too many screens.
    list.push({
      key: `${blocks}:${path.join(".")}:${message}`,
      blocks,
      message,
      nodeId: undefined,
    });
    if (where === "edges") {
      for (const id of loopEdges(def)) mark(byEdge, id, { blocks, message });
    }
  }

  for (const { type, required, message, paths } of missingScreens(def)) {
    const blocks: Blocks = required ? "publish" : null;
    const words = PATH_WORDS[type];
    if (paths.length === 0) {
      list.push({ key: `${type}:absent`, blocks, message, nodeId: undefined });
      continue;
    }
    for (const path of paths) {
      const end = path.at(-1);
      if (end === undefined) continue;
      list.push({
        key: `${type}:${path.join(">")}`,
        blocks,
        message: `${words.list}: ${path.map(title).join(" → ")}`,
        nodeId: end,
      });
      mark(byNode, end, { blocks, message: words.end });
      path.slice(0, -1).forEach((from, i) => {
        const to = path[i + 1];
        const edge = def.edges.find((e) => e.from === from && e.to === to);
        if (edge) mark(byEdge, `${edge.from}:${edge.exit}`, { blocks, message: words.edge });
      });
    }
  }

  const bySeverity = (a: ProblemMark, b: ProblemMark) => rank(a.blocks) - rank(b.blocks);
  list.sort(bySeverity);
  for (const marks of [...byNode.values(), ...byEdge.values()]) marks.sort(bySeverity);
  return { list, byNode, byEdge };
}
