import {
  blockVariantContent,
  DEFAULT_FUNNEL_DEFINITION,
  FunnelDraftDefinitionV2Schema,
  FunnelStepIdSchema,
  graphRuleIssues,
  toV2,
  type FunnelDefinitionV2,
  type FunnelNodeDef,
} from "@speakup/shared";
import { describe, expect, it } from "vitest";
import { TEST_THEME, blockFunnel } from "./block-test-funnel";
import {
  addNode,
  addUnion,
  addUnionInput,
  addVariant,
  applyPositions,
  arrangeIfOverlapping,
  autoLayout,
  canAddUnionInput,
  canConnect,
  canConnectOption,
  COLUMN_GAP,
  connect,
  connectOption,
  disconnect,
  duplicateNode,
  exitsOf,
  groupNodes,
  groupNodeId,
  groupSummary,
  newNodeId,
  optionHandleId,
  parseHandle,
  phonesOverlap,
  removeNode,
  removeUnionInput,
  removeVariant,
  screenShownFrom,
  setDefaultVariant,
  splitGroupHandle,
  toFlow,
  ungroup,
  unionInputHandleId,
  uniqueId,
  updateNode,
  variantHandleId,
  VARIANTS_MAX,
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
    expect(nodes.find((n) => n.id === "pitch")?.data).toMatchObject({ isStart: false });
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

describe("phones never overlap", () => {
  /** `branching()` as the old card editor saved it: one column, rows 200 px apart. */
  function cardRows(): FunnelDefinitionV2 {
    const def = branching();
    Object.keys(def.nodes).forEach((id, i) => {
      const node = def.nodes[id];
      if (node) def.nodes[id] = { ...node, position: { x: 0, y: i * 200 } };
    });
    return def;
  }

  it("finds phones drawn on top of each other, counting a stack at its collapsed size", () => {
    expect(phonesOverlap(cardRows())).toBe(true);
    expect(phonesOverlap(autoLayout(branching()))).toBe(false);
    // Side by side, just apart; a stack is wider by the phone drawn behind it, so it touches.
    const pair: FunnelDefinitionV2 = {
      version: 2,
      start: "a",
      nodes: {
        a: { ...statement("A"), position: { x: 0, y: 0 } },
        b: { ...statement("B"), position: { x: 180, y: 0 } },
      },
      edges: [],
    };
    expect(phonesOverlap(pair)).toBe(false);
    const a = pair.nodes.a;
    if (a?.template !== "statement") throw new Error("a");
    pair.nodes.a = {
      ...a,
      variants: [
        { id: "calm", content: { heading: "Calm" } },
        { id: "base", default: true, content: {} },
      ],
    };
    expect(phonesOverlap(pair)).toBe(true);
  });

  it("lays out again a draft whose phones overlap, and leaves any other as it is", () => {
    const arranged = arrangeIfOverlapping(cardRows());
    expect(phonesOverlap(arranged)).toBe(false);
    expect(arranged).toEqual(autoLayout(cardRows()));
    const fine = autoLayout(branching());
    expect(arrangeIfOverlapping(fine)).toBe(fine);
    // Not laid out yet (a v1 chain): the canvas's withLayout places it, nothing to fix.
    const unplaced = branching();
    expect(arrangeIfOverlapping(unplaced)).toBe(unplaced);
  });

  it("spaces rows for the tallest node, so a long screen never reaches the next", () => {
    expect(phonesOverlap(autoLayout(toV2(DEFAULT_FUNNEL_DEFINITION)))).toBe(false);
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

  it("adds a screen dropped on the board where it was dropped, not connected", () => {
    const base = autoLayout(branching());
    const { def, id } = addNode(base, statement("Dropped"), { at: { x: -500, y: 900 } });
    expect(def.nodes[id]?.position).toEqual({ x: -500, y: 900 });
    expect(def.edges).toEqual(base.edges);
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

describe("wiring one option", () => {
  /** `branching()` with `pain` not routing yet: every answer continues to `pitch`. */
  function oneWay(): FunnelDefinitionV2 {
    const def = branching();
    const pain = def.nodes.pain;
    if (pain?.template !== "single_choice") throw new Error("pain");
    const { routeByAnswer: _route, ...content } = pain.content;
    void _route;
    def.nodes.pain = { ...pain, content };
    def.edges = [
      { from: "pain", exit: "next", to: "pitch" },
      ...def.edges.filter((e) => e.from !== "pain"),
    ];
    return def;
  }

  it("connects an option of a choice that routes by answer like its exit", () => {
    const def = connectOption(branching(), "pain", "investors", "exercise");
    expect(def.edges).toContainEqual({ from: "pain", exit: "investors", to: "exercise" });
    expect(def.edges).toContainEqual({ from: "pain", exit: "interviews", to: "interview" });
  });

  it("turns routing on for a choice that didn't route, the other answers going where it led", () => {
    const def = connectOption(oneWay(), "pain", "interviews", "interview");
    const pain = def.nodes.pain;
    expect(pain?.template === "single_choice" && pain.content.routeByAnswer).toBe(true);
    expect(def.edges.filter((e) => e.from === "pain")).toEqual([
      { from: "pain", exit: "investors", to: "pitch" },
      { from: "pain", exit: "interviews", to: "interview" },
    ]);
    expect(valid(def)).toEqual([]);
  });

  it("refuses what an exit would refuse, options it doesn't have, and other screens", () => {
    const def = oneWay();
    expect(canConnectOption(def, "pain", "investors", "exercise")).toBe(true);
    expect(canConnectOption(def, "pain", "investors", "pain")).toBe(false);
    expect(canConnectOption(def, "pain", "nope", "exercise")).toBe(false);
    expect(canConnectOption(def, "pitch", "investors", "exercise")).toBe(false);
    expect(connectOption(def, "pain", "nope", "exercise")).toBe(def);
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

/**
 * `branching` with variations on `pitch` and a multiple choice (`kinds`) after `pain`, so unions
 * have two earlier questions to combine.
 */
function stacked(): FunnelDefinitionV2 {
  const def = branching();
  return {
    ...def,
    nodes: {
      ...def.nodes,
      kinds: {
        template: "multi_choice",
        content: {
          heading: "Which ones?",
          question: { key: "kinds" },
          options: [
            { id: "calls", value: "calls", label: "Calls" },
            { id: "talks", value: "talks", label: "Talks" },
          ],
        },
      },
      pitch: {
        template: "statement",
        content: { heading: "Pitches", body: "Body", mascot: "happy" },
        variants: [
          { id: "calm", content: { heading: "Calm pitches" } },
          { id: "base", default: true, content: {} },
        ],
      },
    },
    edges: [
      ...def.edges.filter((e) => !(e.from === "pain" && e.exit === "investors")),
      { from: "pain", exit: "investors", to: "kinds" },
      { from: "kinds", exit: "next", to: "pitch", variant: "calm" },
    ],
  };
}

const variantsOn = (def: FunnelDefinitionV2, id: string) => {
  const node = def.nodes[id];
  return node && node.template !== "union" ? node.variants : undefined;
};
const allOfOf = (def: FunnelDefinitionV2, id: string) => {
  const node = def.nodes[id];
  return node?.template === "union" ? node.content.allOf : undefined;
};
const publishable = (def: FunnelDefinitionV2) => [...valid(def), ...graphRuleIssues(def)];

describe("variations", () => {
  it("is a valid fixture", () => {
    expect(publishable(stacked())).toEqual([]);
  });

  it("adds a variation as a copy of the base copy; a screen without any gets a default first", () => {
    const first = addVariant(branching(), "interview");
    if (!first) throw new Error("not added");
    expect(first.variantId).toBe("variation");
    expect(variantsOn(first.def, "interview")).toEqual([
      { id: "default", default: true, content: {} },
      { id: "variation", content: { heading: "Interviews", body: "Body" } },
    ]);
    const second = addVariant(first.def, "interview", { heading: "Panels" });
    expect(second?.variantId).toBe("variation-2");
    expect(variantsOn(second?.def ?? EMPTY, "interview")?.at(-1)).toEqual({
      id: "variation-2",
      content: { heading: "Panels" },
    });
    expect(publishable(second?.def ?? EMPTY)).toEqual([]);
  });

  it("can't add a variation to a screen with no copy to change, a union or a full stack", () => {
    expect(addVariant(branching(), "exercise")).toBeNull();
    expect(addVariant(branching(), "gone")).toBeNull();
    const { def } = addUnion(stacked(), [
      { node: "pain", option: "investors" },
      { node: "kinds", option: "calls" },
    ]);
    expect(addVariant(def, "union")).toBeNull();
    let full: FunnelDefinitionV2 = stacked();
    for (let i = 2; i < VARIANTS_MAX; i++) full = addVariant(full, "pitch")?.def ?? full;
    expect(variantsOn(full, "pitch")).toHaveLength(VARIANTS_MAX);
    expect(addVariant(full, "pitch")).toBeNull();
  });

  it("removes a variation; wires to it then lead to the screen itself", () => {
    const def = removeVariant(stacked(), "pitch", "calm");
    expect(variantsOn(def, "pitch")).toEqual([{ id: "base", default: true, content: {} }]);
    expect(def.edges).toContainEqual({ from: "kinds", exit: "next", to: "pitch" });
    expect(publishable(def)).toEqual([]);
    // The last one gone: no variations at all.
    expect(variantsOn(removeVariant(def, "pitch", "base"), "pitch")).toBeUndefined();
  });

  it("removing the default promotes the first one left: its copy becomes the base", () => {
    const def = stacked();
    const pitch = def.nodes.pitch;
    if (pitch?.template !== "statement") throw new Error("fixture");
    def.nodes.pitch = {
      ...pitch,
      variants: [
        { id: "calm", when: { answer: "goal", op: "answered" }, content: { heading: "Calm" } },
        { id: "base", default: true, content: {} },
      ],
    };
    const removed = removeVariant(def, "pitch", "base");
    // Promoted like setDefaultVariant: no rule, its copy in the base, nothing of its own.
    expect(variantsOn(removed, "pitch")).toEqual([{ id: "calm", default: true, content: {} }]);
    expect(removed.nodes.pitch?.content).toEqual({
      heading: "Calm",
      body: "Body",
      mascot: "happy",
    });
    expect(publishable(removed)).toEqual([]);
  });

  it("sets the default: its copy becomes the base, and the old one keeps its look", () => {
    const def = setDefaultVariant(stacked(), "pitch", "calm");
    expect(variantsOn(def, "pitch")).toEqual([
      { id: "calm", default: true, content: {} },
      { id: "base", content: { heading: "Pitches", body: "Body", mascot: "happy" } },
    ]);
    // The base content is the default's look, so editing the screen edits what the default shows.
    expect(def.nodes.pitch?.content).toEqual({
      heading: "Calm pitches",
      body: "Body",
      mascot: "happy",
    });
    expect(publishable(def)).toEqual([]);
    expect(setDefaultVariant(stacked(), "pitch", "gone")).toEqual(stacked());
  });
});

describe("wires into variations", () => {
  it("connects an exit to one variation of a screen, or to the screen itself", () => {
    const def = connect(stacked(), "interview", "next", "pitch", "base");
    expect(def.edges).toContainEqual({
      from: "interview",
      exit: "next",
      to: "pitch",
      variant: "base",
    });
    const plain = connect(def, "interview", "next", "pitch");
    expect(plain.edges).toContainEqual({ from: "interview", exit: "next", to: "pitch" });
    expect(plain.edges.filter((e) => e.from === "interview")).toHaveLength(1);
  });

  it("refuses a variation the screen doesn't have, and a screen's exit into a union", () => {
    const { def } = addUnion(stacked(), [
      { node: "pain", option: "investors" },
      { node: "kinds", option: "calls" },
    ]);
    expect(canConnect(def, "interview", "next", "pitch", "gone")).toBe(false);
    expect(canConnect(def, "interview", "next", "exercise", "calm")).toBe(false);
    // A union is reached by condition wires from options, not by a screen's exit.
    expect(canConnect(def, "interview", "next", "union")).toBe(false);
    expect(canConnect(def, "union", "out", "pitch", "calm")).toBe(true);
    expect(canConnect(def, "union", "out", "union")).toBe(false);
  });
});

describe("unions", () => {
  const inputs = [
    { node: "pain", option: "investors" },
    { node: "kinds", option: "calls" },
  ];

  it("adds a union of earlier options, wired to a variation", () => {
    const { def, id } = addUnion(stacked(), inputs, {
      to: { node: "pitch", variant: "calm" },
      position: { x: 10.4, y: 20.6 },
    });
    expect(id).toBe("union");
    expect(def.nodes.union).toEqual({
      template: "union",
      content: { allOf: inputs },
      position: { x: 10, y: 21 },
    });
    expect(def.edges).toContainEqual({ from: "union", exit: "out", to: "pitch", variant: "calm" });
    expect(publishable(def)).toEqual([]);
    expect(addUnion(def, inputs).id).toBe("union-2");
  });

  it("adds and removes inputs, keeping two to six real options asked before the target", () => {
    const { def } = addUnion(stacked(), inputs, { to: { node: "pitch", variant: "calm" } });
    const talks = { node: "kinds", option: "talks" };
    const more = addUnionInput(def, "union", talks);
    expect(allOfOf(more, "union")).toEqual([...inputs, talks]);
    // Already there, not an option, not a choice, or the target itself: refused.
    expect(canAddUnionInput(more, "union", talks)).toBe(false);
    expect(canAddUnionInput(def, "union", { node: "kinds", option: "nope" })).toBe(false);
    expect(canAddUnionInput(def, "union", { node: "interview", option: "x" })).toBe(false);
    expect(addUnionInput(def, "gone", talks)).toBe(def);
    // Asked after the target: its answer isn't known when the target shows.
    const late = addUnion(stacked(), inputs, { to: { node: "kinds" } }).def;
    expect(canAddUnionInput(late, "union", { node: "pain", option: "interviews" })).toBe(true);
    expect(canAddUnionInput(late, "union", talks)).toBe(false);

    expect(allOfOf(removeUnionInput(more, "union", 0), "union")).toEqual([inputs[1], talks]);
    // Two is the fewest: remove the union instead.
    expect(removeUnionInput(def, "union", 0)).toBe(def);
  });

  it("drops inputs on a removed screen or option, and a union left with fewer than two", () => {
    const three = addUnion(stacked(), [...inputs, { node: "kinds", option: "talks" }], {
      to: { node: "pitch", variant: "calm" },
    }).def;
    const kinds = three.nodes.kinds;
    if (kinds?.template !== "multi_choice") throw new Error("fixture");
    const noCalls = updateNode(three, "kinds", {
      ...kinds,
      content: { ...kinds.content, options: kinds.content.options.slice(1) },
    });
    expect(allOfOf(noCalls, "union")).toEqual([inputs[0], { node: "kinds", option: "talks" }]);

    const noKinds = removeNode(three, "kinds");
    expect(noKinds.nodes.union).toBeUndefined();
    expect(noKinds.edges.some((e) => e.from === "union")).toBe(false);
    expect(valid(noKinds)).toEqual([]);
  });
});

describe("toFlow: variations and unions", () => {
  const flow = () => {
    const { def } = addUnion(withLayout(stacked()), inputs(), {
      to: { node: "pitch", variant: "base" },
    });
    return { def, ...toFlow(def) };
  };
  function inputs() {
    return [
      { node: "pain", option: "investors" },
      { node: "kinds", option: "calls" },
    ];
  }

  it("gives each variation of a screen its own target handle, the default marked", () => {
    const pitch = flow().nodes.find((n) => n.id === "pitch");
    expect(pitch?.type).toBe("screen");
    expect(pitch?.data).toMatchObject({
      variants: [
        { id: "calm", handle: variantHandleId("calm"), isDefault: false },
        { id: "base", handle: variantHandleId("base"), isDefault: true },
      ],
    });
    // A choice screen has a handle per option, where condition wires start.
    expect(flow().nodes.find((n) => n.id === "kinds")?.data).toMatchObject({
      options: [
        { id: "calls", label: "Calls", handle: optionHandleId("calls") },
        { id: "talks", label: "Talks", handle: optionHandleId("talks") },
      ],
    });
  });

  it("ends a wire into a variation at that variation's handle", () => {
    expect(flow().edges.find((e) => e.id === "kinds:next")).toMatchObject({
      source: "kinds",
      sourceHandle: "next",
      target: "pitch",
      targetHandle: variantHandleId("calm"),
      data: { from: "kinds", exit: "next", variant: "calm" },
    });
    expect(flow().edges.find((e) => e.id === "pitch:next")?.targetHandle).toBeUndefined();
  });

  it("draws a union with its exit wire and a condition wire from each input option", () => {
    const { nodes, edges } = flow();
    expect(nodes.find((n) => n.id === "union")).toMatchObject({
      type: "union",
      data: {
        inputs: [
          { node: "pain", option: "investors", label: "Talking to investors", handle: "input:0" },
          { node: "kinds", option: "calls", label: "Calls", handle: "input:1" },
        ],
      },
    });
    expect(edges.find((e) => e.id === "union:out")).toMatchObject({
      source: "union",
      sourceHandle: "out",
      target: "pitch",
      targetHandle: variantHandleId("base"),
    });
    const conditions = edges.filter((e) => e.data?.condition);
    expect(conditions).toEqual([
      expect.objectContaining({
        source: "pain",
        sourceHandle: optionHandleId("investors"),
        target: "union",
        targetHandle: unionInputHandleId(0),
        data: expect.objectContaining({ condition: { union: "union", input: 0 } }),
      }),
      expect.objectContaining({
        source: "kinds",
        sourceHandle: optionHandleId("calls"),
        target: "union",
        targetHandle: unionInputHandleId(1),
      }),
    ]);
    expect(parseHandle(unionInputHandleId(1))).toEqual({ kind: "input", index: 1 });
    expect(parseHandle(variantHandleId("calm"))).toEqual({ kind: "variant", variantId: "calm" });
    expect(parseHandle(optionHandleId("calls"))).toEqual({ kind: "option", optionId: "calls" });
    expect(parseHandle("next")).toBeNull();
  });
});

describe("routers", () => {
  /** a → route → (b | c); a union picks a variation-less screen. */
  const routed = (): FunnelDefinitionV2 => ({
    version: 2,
    start: "a",
    nodes: {
      a: statement("A"),
      route: {
        template: "router",
        content: {
          rules: [
            { id: "pitch", when: { answer: "goal", op: "answered" }, label: "Has a goal" },
            { id: "time", when: { answer: "time", op: "answered" } },
          ],
        },
      },
      b: statement("B"),
      c: statement("C"),
    },
    edges: [
      { from: "a", exit: "next", to: "route" },
      { from: "route", exit: "pitch", to: "b" },
    ],
  });

  it("labels each rule's exit (its label, else its place), then Else", () => {
    const route = routed().nodes.route;
    if (!route) throw new Error("fixture");
    expect(exitsOf(route)).toEqual([
      { id: "pitch", label: "Has a goal" },
      { id: "time", label: "Daily time is answered" },
      { id: "else", label: "Else" },
    ]);
  });

  it("previews the screen a router's first wired exit leads to", () => {
    expect(screenShownFrom(routed(), "route")).toBe("b");
    expect(screenShownFrom(routed(), "a")).toBe("a");
    const unwired = { ...routed(), edges: [] };
    expect(screenShownFrom(unwired, "route")).toBeUndefined();
  });

  it("draws a router as its own kind of node with its exits", () => {
    const node = toFlow(routed()).nodes.find((n) => n.id === "route");
    expect(node?.type).toBe("router");
    expect(node?.type === "router" && node.data.exits.map((e) => e.id)).toEqual([
      "pitch",
      "time",
      "else",
    ]);
  });

  it("wires screens into routers and routers on, never into a union or from a union to a router", () => {
    const def = routed();
    expect(canConnect(def, "route", "time", "c")).toBe(true);
    expect(canConnect(def, "c", "next", "route")).toBe(true);
    expect(canConnect(def, "b", "next", "route")).toBe(false); // a loop: route leads to b
    const withUnion = addUnion(def, [
      { node: "a", option: "x" },
      { node: "b", option: "y" },
    ]);
    expect(canConnect(withUnion.def, withUnion.id, "out", "route")).toBe(false);
    expect(canConnect(withUnion.def, "route", "time", withUnion.id)).toBe(false);
  });
});

describe("splits", () => {
  it("draws a split as its own kind of node, each branch an exit with its share", () => {
    const def: FunnelDefinitionV2 = {
      version: 2,
      start: "test",
      nodes: {
        test: {
          template: "split",
          content: {
            branches: [
              { id: "a", label: "Weekly", weight: 70 },
              { id: "b", label: "Monthly", weight: 30 },
            ],
          },
        },
        b: statement("B"),
      },
      edges: [{ from: "test", exit: "a", to: "b" }],
    };
    const node = toFlow(def).nodes.find((n) => n.id === "test");
    expect(node?.type).toBe("split");
    expect(node?.type === "split" && node.data.exits).toEqual([
      { id: "a", label: "Weekly · 70%" },
      { id: "b", label: "Monthly · 30%" },
    ]);
    expect(canConnect(def, "test", "b", "b")).toBe(true);
  });
});

describe("block screens", () => {
  const blockVariants = (def: FunnelDefinitionV2, id: string) => {
    const node = def.nodes[id];
    if (node?.template !== "blocks") throw new Error(id);
    return node.variants;
  };

  it("labels a multiple choice's rule exits by the options they name, and Else", () => {
    const node: FunnelNodeDef = {
      template: "blocks",
      content: {
        blocks: [
          {
            type: "options",
            id: "pick",
            mode: "multi",
            question: { key: "kinds" },
            options: [
              { id: "calls", value: "calls", label: "Calls" },
              { id: "talks", value: "talks", label: "Talks" },
            ],
            route: { rules: [{ exit: "team", when: ["calls", "talks"] }] },
          },
          { type: "button", id: "go", label: "Next", action: { type: "next" } },
        ],
      },
    };
    expect(exitsOf(node)).toEqual([
      { id: "team", label: "Calls or Talks" },
      { id: "else", label: "Else" },
    ]);
  });

  it("adds a variation that changes nothing yet, so it shows the screen as it is", () => {
    const added = addVariant(blockFunnel(), "bye");
    if (!added) throw new Error("not added");
    expect(blockVariants(added.def, "bye")).toEqual([
      { id: "default", default: true, content: {} },
      { id: "variation", content: {} },
    ]);
    const bye = added.def.nodes.bye;
    if (bye?.template !== "blocks") throw new Error("bye");
    expect(blockVariantContent(bye, "variation")).toEqual(bye.content);
  });

  it("makes a variation the default: its changes become the base, the old default keeps its look", () => {
    const def = setDefaultVariant(blockFunnel(), "hello", "warm");
    const hello = def.nodes.hello;
    if (hello?.template !== "blocks") throw new Error("hello");
    expect(blockVariants(def, "hello")).toEqual([
      { id: "default", content: { blocks: { title: { text: "Speak up *today*" } } } },
      { id: "warm", default: true, content: {} },
    ]);
    expect(blockVariantContent(hello, "warm").blocks[0]).toMatchObject({ text: "Welcome back" });
    expect(blockVariantContent(hello, "default").blocks[0]).toMatchObject({
      text: "Speak up *today*",
    });
    expect(publishable(def)).toEqual([]);
    // Removing the default promotes the next one the same way.
    const removed = removeVariant(def, "hello", "warm");
    expect(blockVariants(removed, "hello")).toEqual([
      { id: "default", default: true, content: {} },
    ]);
    expect(removed.nodes.hello?.content).toEqual(blockFunnel().nodes.hello?.content);
  });

  it("duplicates a block screen, asking its questions under new keys", () => {
    const copy = duplicateNode(blockFunnel(), "kind");
    if (!copy) throw new Error("not copied");
    const node = copy.def.nodes[copy.id];
    if (node?.template !== "blocks") throw new Error("copy");
    expect(node.content.blocks[1]).toMatchObject({ question: { key: "kind-2" } });
    expect(valid(copy.def)).toEqual([]);
  });

  it("keeps the funnel's theme through every edit", () => {
    let def = blockFunnel();
    def = withLayout(def);
    def = addNode(def, statement("Tip"), { after: "bye" }).def;
    def = connect(def, "bye", "next", "statement");
    def = updateNode(def, "bye", { ...def.nodes.bye, name: "Bye" } as FunnelNodeDef);
    def = setDefaultVariant(def, "hello", "warm");
    def = duplicateNode(def, "hello")?.def ?? def;
    def = removeNode(def, "statement");
    def = autoLayout(arrangeIfOverlapping(def));
    expect(def.theme).toEqual(TEST_THEME);
    // And through the JSON the API stores.
    expect(FunnelDraftDefinitionV2Schema.parse(JSON.parse(JSON.stringify(def))).theme).toEqual(
      TEST_THEME,
    );
  });
});
