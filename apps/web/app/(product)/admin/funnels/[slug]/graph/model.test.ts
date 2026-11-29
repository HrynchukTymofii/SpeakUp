import {
  DEFAULT_FUNNEL_DEFINITION,
  FunnelDraftDefinitionV2Schema,
  FunnelStepIdSchema,
  toV2,
  type FunnelDefinitionV2,
  type FunnelNodeDef,
} from "@speakup/shared";
import { describe, expect, it } from "vitest";
import {
  addNode,
  applyPositions,
  autoLayout,
  canConnect,
  COLUMN_GAP,
  connect,
  disconnect,
  duplicateNode,
  exitsOf,
  groupNodes,
  groupNodeId,
  groupSummary,
  newNodeId,
  removeNode,
  splitGroupHandle,
  toFlow,
  ungroup,
  uniqueId,
  updateNode,
  withLayout,
} from "./model";

const EMPTY: FunnelDefinitionV2 = { version: 2, start: "", nodes: {}, edges: [] };

const statement = (heading: string): FunnelNodeDef => ({
  template: "statement",
  content: { heading, body: "Body" },
});
const system = (template: "recording" | "auth_gate" | "paywall"): FunnelNodeDef => ({
  template,
  content: {},
});

/**
 * `pain` routes by answer: "investors" → `pitch`, "interviews" → `interview`; both meet at
 * `exercise`, then sign-up and the paywall. No positions, like a converted v1 chain.
 */
function branching(): FunnelDefinitionV2 {
  return {
    version: 2,
    start: "pain",
    nodes: {
      pain: {
        template: "single_choice",
        content: {
          heading: "What's hard?",
          question: { key: "pain" },
          routeByAnswer: true,
          options: [
            { id: "investors", value: "investors", label: "Talking to investors" },
            { id: "interviews", value: "interviews", label: "Job interviews" },
          ],
        },
      },
      pitch: statement("Pitches"),
      interview: statement("Interviews"),
      exercise: system("recording"),
      auth: system("auth_gate"),
      paywall: system("paywall"),
    },
    edges: [
      { from: "pain", exit: "investors", to: "pitch" },
      { from: "pain", exit: "interviews", to: "interview" },
      { from: "pitch", exit: "next", to: "exercise" },
      { from: "interview", exit: "next", to: "exercise" },
      { from: "exercise", exit: "next", to: "auth" },
      { from: "auth", exit: "next", to: "paywall" },
    ],
  };
}

/** groupNodes, for screens the funnel has. */
function group(def: FunnelDefinitionV2, ids: string[]) {
  const grouped = groupNodes(def, ids);
  if (!grouped) throw new Error("nothing grouped");
  return grouped;
}

/** Which group each screen is in, as the definition stores it. */
const groupsOf = (def: FunnelDefinitionV2) =>
  Object.fromEntries(
    Object.entries(def.nodes).flatMap(([id, node]) => (node.group ? [[id, node.group]] : [])),
  );

const valid = (def: FunnelDefinitionV2) =>
  FunnelDraftDefinitionV2Schema.safeParse(def).error?.issues ?? [];

describe("ids", () => {
  it("makes a URL-safe id from any base, numbered when taken", () => {
    expect(uniqueId(new Set(), "single_choice")).toBe("single-choice");
    expect(uniqueId(new Set(["single-choice"]), "single_choice")).toBe("single-choice-2");
    expect(uniqueId(new Set(["a", "a-2"]), "a")).toBe("a-3");
    expect(uniqueId(new Set(), "  Hello, World!  ")).toBe("hello-world");
    expect(uniqueId(new Set(), "!!!")).toBe("screen");
    const long = uniqueId(new Set(["x".repeat(64)]), "x".repeat(100));
    expect(FunnelStepIdSchema.safeParse(long).success).toBe(true);
  });

  it("names a new node after its template, never reusing an id in the funnel", () => {
    expect(newNodeId(branching(), "paywall")).toBe("paywall-2");
    expect(newNodeId(branching(), "statement")).toBe("statement");
  });
});

describe("exitsOf", () => {
  it("labels each exit: option text, Continue, rules and Else", () => {
    const def = branching();
    expect(exitsOf(def.nodes.pain as FunnelNodeDef)).toEqual([
      { id: "investors", label: "Talking to investors" },
      { id: "interviews", label: "Job interviews" },
    ]);
    expect(exitsOf(statement("x"))).toEqual([{ id: "next", label: "Continue" }]);
    expect(exitsOf(system("paywall"))).toEqual([]);
    const routed: FunnelNodeDef = {
      template: "multi_choice",
      content: {
        heading: "Which?",
        question: { key: "kinds" },
        options: [
          { id: "calls", value: "calls", label: "Calls" },
          { id: "talks", value: "talks", label: "Talks" },
        ],
        route: { rules: [{ exit: "team", when: ["calls", "talks"] }] },
      },
    };
    expect(exitsOf(routed)).toEqual([
      { id: "team", label: "Calls or Talks" },
      { id: "else", label: "Else" },
    ]);
  });
});

describe("toFlow", () => {
  it("makes a node per screen and an edge per connected exit, keyed by exit", () => {
    const def = withLayout(branching());
    const { nodes, edges } = toFlow(def);
    expect(nodes.map((n) => n.id)).toEqual(Object.keys(def.nodes));
    const pain = nodes.find((n) => n.id === "pain");
    expect(pain).toMatchObject({
      type: "screen",
      position: def.nodes.pain?.position,
      data: { isStart: true, exits: [{ id: "investors" }, { id: "interviews" }] },
    });
    expect(nodes.find((n) => n.id === "pitch")?.data.isStart).toBe(false);
    expect(edges).toContainEqual(
      expect.objectContaining({
        id: "pain:investors",
        source: "pain",
        sourceHandle: "investors",
        target: "pitch",
        data: { from: "pain", exit: "investors" },
      }),
    );
    expect(edges).toHaveLength(def.edges.length);
  });

  it("draws an empty funnel as nothing", () => {
    expect(toFlow(EMPTY)).toEqual({ nodes: [], edges: [] });
  });
});

describe("layout", () => {
  it("lays out a converted v1 chain left to right, one column per screen", () => {
    const chain = withLayout(toV2(DEFAULT_FUNNEL_DEFINITION));
    const xs = DEFAULT_FUNNEL_DEFINITION.steps.map((s) => chain.nodes[s.id]?.position?.x);
    expect(xs).toEqual(DEFAULT_FUNNEL_DEFINITION.steps.map((_, i) => i * COLUMN_GAP));
    expect(new Set(Object.values(chain.nodes).map((n) => n.position?.y))).toEqual(new Set([0]));
  });

  it("puts branches in the same column on different rows, and the merge after both", () => {
    const def = autoLayout(branching());
    const at = (id: string) => def.nodes[id]?.position;
    expect(at("pitch")?.x).toBe(at("interview")?.x);
    expect(at("pitch")?.y).not.toBe(at("interview")?.y);
    expect(at("exercise")?.x).toBeGreaterThan(at("pitch")?.x ?? Infinity);
    // No two screens on the same spot.
    const spots = Object.values(def.nodes).map((n) => `${n.position?.x},${n.position?.y}`);
    expect(new Set(spots).size).toBe(spots.length);
  });

  it("keeps positions it was given; places only new screens, clear of the rest", () => {
    const placed = autoLayout(branching());
    expect(withLayout(placed)).toBe(placed);
    const { def } = addNode(placed, statement("Later"));
    const extra = { ...def, nodes: { ...def.nodes, loose: statement("Loose") } };
    const laid = withLayout(extra);
    expect(laid.nodes.pain?.position).toEqual(placed.nodes.pain?.position);
    const maxY = Math.max(...Object.values(placed.nodes).map((n) => n.position?.y ?? 0));
    expect(laid.nodes.loose?.position?.y).toBeGreaterThan(maxY);
  });

  it("survives a loop (an invalid draft) without hanging", () => {
    const def = branching();
    const looped = { ...def, edges: [...def.edges, { from: "paywall", exit: "next", to: "pain" }] };
    expect(Object.values(autoLayout(looped).nodes).every((n) => n.position)).toBe(true);
  });

  it("writes dragged positions back, rounded; moving a collapsed group moves its screens", () => {
    const def = autoLayout(branching());
    const moved = applyPositions(def, [{ id: "pitch", position: { x: 10.4, y: 20.6 } }]);
    expect(moved.nodes.pitch?.position).toEqual({ x: 10, y: 21 });
    const grouped = group(def, ["pitch", "interview"]);
    const from = toFlow(grouped.def, { collapsed: new Set([grouped.groupId]) }).nodes.find(
      (n) => n.id === groupNodeId(grouped.groupId),
    );
    if (!from) throw new Error("no group node");
    const shifted = applyPositions(grouped.def, [
      { id: from.id, position: { x: from.position.x + 100, y: from.position.y } },
    ]);
    expect(shifted.nodes.pitch?.position?.x).toBe((def.nodes.pitch?.position?.x ?? 0) + 100);
    expect(shifted.nodes.interview?.position?.x).toBe(
      (def.nodes.interview?.position?.x ?? 0) + 100,
    );
  });
});

describe("editing nodes", () => {
  it("adds the first screen as the start", () => {
    const { def, id } = addNode(EMPTY, statement("Hi"));
    expect(id).toBe("statement");
    expect(def.start).toBe("statement");
    expect(valid(def)).toEqual([]);
  });

  it("adds a screen after another: to its right, on its first open exit", () => {
    const base = autoLayout(branching());
    const opened = disconnect(base, "pitch", "next");
    const { def, id } = addNode(opened, statement("Tip"), { after: "pitch" });
    expect(def.edges).toContainEqual({ from: "pitch", exit: "next", to: id });
    expect(def.nodes[id]?.position?.x).toBe((base.nodes.pitch?.position?.x ?? 0) + COLUMN_GAP);
    // Every exit taken: placed, not connected.
    const full = addNode(base, statement("Aside"), { after: "pain" });
    expect(full.def.edges).toEqual(base.edges);
  });

  it("removes a screen with its edges; removing the start picks the next one", () => {
    const def = removeNode(branching(), "exercise");
    expect(def.nodes.exercise).toBeUndefined();
    expect(def.edges.some((e) => e.from === "exercise" || e.to === "exercise")).toBe(false);
    const noStart = removeNode(branching(), "pain");
    expect(["pitch", "interview"]).toContain(noStart.start);
    let all = branching();
    for (const id of Object.keys(all.nodes)) all = removeNode(all, id);
    expect(all).toEqual(EMPTY);
  });

  it("duplicates a screen with a fresh id and question key, unconnected", () => {
    const base = autoLayout(branching());
    const duplicated = duplicateNode(base, "pain");
    if (!duplicated) throw new Error("not duplicated");
    const { def, id } = duplicated;
    expect(id).toBe("pain-2");
    const copy = def.nodes[id];
    expect(copy?.template).toBe("single_choice");
    if (copy?.template !== "single_choice") throw new Error("copy");
    expect(copy.content.question.key).toBe("pain-2");
    expect(copy.position).not.toEqual(base.nodes.pain?.position);
    expect(def.edges).toEqual(base.edges);
    // The copy doesn't share objects with the original.
    expect(copy.content).not.toBe(base.nodes.pain?.content);
  });

  it("updating a screen drops edges of exits it no longer has", () => {
    const def = branching();
    const pain = def.nodes.pain;
    if (pain?.template !== "single_choice") throw new Error("fixture");
    const plain = { ...pain, content: { ...pain.content, routeByAnswer: false } };
    const updated = updateNode(def, "pain", plain);
    expect(updated.edges.filter((e) => e.from === "pain")).toEqual([]);
    expect(updated.nodes.pain).toBe(plain);
  });
});

describe("connecting exits", () => {
  it("connects an exit, replacing what it led to before", () => {
    const def = connect(branching(), "pain", "investors", "interview");
    expect(def.edges.filter((e) => e.from === "pain" && e.exit === "investors")).toEqual([
      { from: "pain", exit: "investors", to: "interview" },
    ]);
  });

  it("disconnects an exit", () => {
    const def = disconnect(branching(), "pain", "investors");
    expect(def.edges.some((e) => e.from === "pain" && e.exit === "investors")).toBe(false);
  });

  it("refuses connections the graph rules would reject: unknown exit, itself, a loop", () => {
    const def = branching();
    expect(canConnect(def, "pain", "investors", "exercise")).toBe(true);
    expect(canConnect(def, "pain", "nope", "exercise")).toBe(false);
    expect(canConnect(def, "pitch", "next", "pitch")).toBe(false);
    expect(canConnect(def, "auth", "next", "pain")).toBe(false);
    expect(canConnect(def, "paywall", "next", "pain")).toBe(false);
    expect(canConnect(def, "pain", "investors", "gone")).toBe(false);
    expect(connect(def, "auth", "next", "pain")).toBe(def);
  });
});

describe("groups", () => {
  it("groups screens in the definition, and ungroups them", () => {
    const { def, groupId } = group(branching(), ["pain", "pitch", "interview"]);
    expect(groupId).toBe("group");
    expect(groupsOf(def)).toEqual({ pain: "group", pitch: "group", interview: "group" });
    // The graph is otherwise the same, and still passes the schema.
    expect(def.edges).toEqual(branching().edges);
    expect(valid(def)).toEqual([]);
    expect(groupsOf(ungroup(def, groupId))).toEqual({});
    expect(Object.hasOwn(ungroup(def, groupId).nodes.pain ?? {}, "group")).toBe(false);
    // A screen is in one group at most: grouping it again moves it, under a new id.
    const again = group(def, ["pitch", "exercise"]);
    expect(again.groupId).toBe("group-2");
    expect(groupsOf(again.def)).toEqual({
      pain: "group",
      pitch: "group-2",
      interview: "group",
      exercise: "group-2",
    });
  });

  it("ignores unknown screens", () => {
    const { def } = group(branching(), ["pitch", "gone"]);
    expect(Object.keys(groupsOf(def))).toEqual(["pitch"]);
    expect(groupNodes(branching(), ["gone"])).toBeNull();
  });

  it("puts a copy of a grouped screen beside the group, not in it", () => {
    const { def } = group(withLayout(branching()), ["pitch", "interview"]);
    const copy = duplicateNode(def, "pitch");
    expect(copy && copy.def.nodes[copy.id]?.group).toBeUndefined();
  });

  it("forgets a removed screen's group with the screen", () => {
    const { def, groupId } = group(branching(), ["pitch", "interview"]);
    expect(groupSummary(removeNode(def, "pitch"), groupId).members).toEqual(["interview"]);
  });

  it("counts the paths through a branch group", () => {
    const { def, groupId } = group(branching(), ["pain", "pitch", "interview"]);
    expect(groupSummary(def, groupId)).toEqual({
      members: ["pain", "pitch", "interview"],
      paths: 2,
    });
  });

  it("draws a collapsed group as one node, with the edges in and out rerouted", () => {
    const { def, groupId } = group(withLayout(branching()), ["pain", "pitch", "interview"]);
    const { nodes, edges } = toFlow(def, { collapsed: new Set([groupId]) });
    const groupNode = nodes.find((n) => n.id === groupNodeId(groupId));
    expect(groupNode).toMatchObject({
      type: "branchGroup",
      data: { groupId, members: ["pain", "pitch", "interview"], paths: 2, isStart: true },
    });
    expect(nodes.some((n) => n.id === "pitch")).toBe(false);
    // Edges inside the group are hidden; the two leaving it start at the group node.
    expect(edges.filter((e) => e.source === groupNode?.id).map((e) => e.sourceHandle)).toEqual([
      "pitch:next",
      "interview:next",
    ]);
    expect(splitGroupHandle("pitch:next")).toEqual({ from: "pitch", exit: "next" });
    expect(splitGroupHandle("next")).toBeNull();
    expect(edges.some((e) => e.source === "pain")).toBe(false);
    // Expanded, the members are drawn and tagged with their group.
    const open = toFlow(def, { collapsed: new Set() });
    expect(open.nodes.find((n) => n.id === "pitch")?.data.groupId).toBe(groupId);
    // Without a view, every group is drawn expanded.
    expect(toFlow(def).nodes.some((n) => n.id === "pitch")).toBe(true);
  });

  it("reroutes an edge into a collapsed group to the group node", () => {
    const { def, groupId } = group(withLayout(branching()), ["exercise", "auth"]);
    const { edges } = toFlow(def, { collapsed: new Set([groupId]) });
    expect(edges.filter((e) => e.target === groupNodeId(groupId)).map((e) => e.id)).toEqual([
      "pitch:next",
      "interview:next",
    ]);
  });
});
