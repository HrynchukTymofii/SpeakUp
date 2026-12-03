import {
  DEFAULT_FUNNEL_DEFINITION,
  DEFAULT_FUNNEL_THEME,
  FunnelNodeSchema,
  toV2,
  UNMUTED_DEFINITION,
  UNMUTED_QUIZ_DEFINITION,
} from "@speakup/shared";
import { describe, expect, it } from "vitest";
import {
  BlockFunnelDefinitionSchema,
  BlockFunnelNodeSchema,
  blockNodeExits,
  pickBlockVariant,
  type BlockFunnelDefinition,
} from "./graph";

/** A block screen asking `key` with two routing options (exits "a" and "b"). */
const routingScreen = (key: string) => ({
  template: "blocks" as const,
  content: {
    blocks: [
      {
        type: "options" as const,
        id: `${key}-pick`,
        mode: "single" as const,
        autoAdvance: true,
        routeByAnswer: true,
        question: { key },
        options: [
          { id: "a", value: "a", label: "A" },
          { id: "b", value: "b", label: "B" },
        ],
      },
    ],
  },
});

/** A block screen with a heading and a Continue button, and variants "x" and a default. */
const variedScreen = () => ({
  template: "blocks" as const,
  content: {
    blocks: [
      { type: "heading" as const, id: "title", text: "Base" },
      {
        type: "button" as const,
        id: "go",
        label: "Continue",
        action: { type: "next" as const },
      },
    ],
  },
  variants: [
    {
      id: "x",
      when: { answer: "goal" as const, op: "equals" as const, value: "pitching" },
      content: { blocks: { title: { text: "Rule" } } },
    },
    { id: "wired", content: { blocks: { title: { text: "Wired" } } } },
    { id: "joined", content: { blocks: { title: { text: "Joined" } } } },
    { id: "base", default: true as const, content: {} },
  ],
});

const blockGraph = (): BlockFunnelDefinition =>
  BlockFunnelDefinitionSchema.parse({
    version: 2,
    start: "one",
    theme: DEFAULT_FUNNEL_THEME,
    nodes: {
      one: routingScreen("first"),
      two: routingScreen("second"),
      both: {
        template: "union",
        content: {
          allOf: [
            { node: "one", option: "a" },
            { node: "two", option: "b" },
          ],
        },
      },
      end: variedScreen(),
    },
    edges: [
      { from: "one", exit: "a", to: "two" },
      { from: "one", exit: "b", to: "end", variant: "wired" },
      { from: "two", exit: "a", to: "end" },
      { from: "two", exit: "b", to: "end" },
      { from: "both", exit: "out", to: "end", variant: "joined" },
    ],
  });

describe("BlockFunnelDefinitionSchema", () => {
  it("reads nodes with the shared FunnelNodeSchema, as the API and the editor do", () => {
    expect(BlockFunnelNodeSchema).toBe(FunnelNodeSchema);
  });

  it("existing v2 definitions still parse", () => {
    for (const def of [
      UNMUTED_DEFINITION,
      UNMUTED_QUIZ_DEFINITION,
      toV2(DEFAULT_FUNNEL_DEFINITION),
    ]) {
      const parsed = BlockFunnelDefinitionSchema.safeParse(def);
      expect(parsed.error?.issues).toBeUndefined();
    }
  });

  it("a block node parses, with a theme on the definition", () => {
    const def = blockGraph();
    expect(def.nodes.one?.template).toBe("blocks");
    expect(def.theme).toEqual(DEFAULT_FUNNEL_THEME);
  });

  it("a block node with a broken screen is refused", () => {
    const parsed = BlockFunnelDefinitionSchema.safeParse({
      version: 2,
      start: "one",
      nodes: { one: { template: "blocks", content: { blocks: [] } } },
      edges: [],
    });
    expect(parsed.success).toBe(false);
  });

  it("edges to missing nodes refused", () => {
    const parsed = BlockFunnelDefinitionSchema.safeParse({
      version: 2,
      start: "one",
      nodes: { one: routingScreen("first") },
      edges: [{ from: "one", exit: "a", to: "nowhere" }],
    });
    expect(parsed.error?.issues).toEqual([
      expect.objectContaining({ path: ["edges", 0, "to"], message: 'Screen "nowhere" not found' }),
    ]);
  });

  it("refuses a missing start, an unknown exit, a second edge per exit and an unknown variant", () => {
    const parsed = BlockFunnelDefinitionSchema.safeParse({
      version: 2,
      start: "zero",
      nodes: { one: routingScreen("first"), end: variedScreen() },
      edges: [
        { from: "one", exit: "next", to: "end" },
        { from: "one", exit: "a", to: "end" },
        { from: "one", exit: "a", to: "end" },
        { from: "one", exit: "b", to: "end", variant: "nope" },
        { from: "ghost", exit: "a", to: "end" },
      ],
    });
    // The shared structure checks first, then the wires into variations.
    expect(parsed.error?.issues.map((issue) => issue.path)).toEqual([
      ["start"],
      ["edges", 0, "exit"],
      ["edges", 2],
      ["edges", 4, "from"],
      ["edges", 3, "variant"],
    ]);
  });

  it("refuses a theme that fails its contrast checks", () => {
    const parsed = BlockFunnelDefinitionSchema.safeParse({
      version: 2,
      start: "one",
      theme: {
        ...DEFAULT_FUNNEL_THEME,
        colors: { ...DEFAULT_FUNNEL_THEME.colors, mutedText: "#EEEEEE" },
      },
      nodes: { one: routingScreen("first") },
      edges: [],
    });
    expect(parsed.error?.issues[0]?.path).toEqual(["theme", "colors", "mutedText"]);
  });
});

describe("blockNodeExits", () => {
  it("reads a block screen's exits from its blocks and a template node's from its template", () => {
    const { one, end, both } = blockGraph().nodes;
    if (!one || !end || !both) throw new Error("fixture");
    expect(blockNodeExits(one)).toEqual(["a", "b"]);
    expect(blockNodeExits(end)).toEqual(["next"]);
    expect(blockNodeExits(both)).toEqual(["out"]);
  });
});

describe("pickBlockVariant", () => {
  const def = blockGraph();
  const wire = (from: string, exit: string) =>
    def.edges.find((edge) => edge.from === from && edge.exit === exit);

  it("takes the variant of the wire the visitor came through first", () => {
    const picked = pickBlockVariant(def, "end", {
      arrivedVia: wire("one", "b"),
      answers: { first: "b" },
      path: ["one", "end"],
    });
    expect(picked?.id).toBe("wired");
  });

  it("then a union whose options the visitor all picked on their path", () => {
    const visit = { answers: { first: "a", second: "b" }, path: ["one", "two", "end"] };
    expect(pickBlockVariant(def, "end", { ...visit, arrivedVia: wire("two", "b") })?.id).toBe(
      "joined",
    );
    // The same answers off the path don't count.
    expect(
      pickBlockVariant(def, "end", { ...visit, path: ["two", "end"], arrivedVia: wire("two", "b") })
        ?.id,
    ).toBe("base");
  });

  it("then a rule, then the default", () => {
    const withGoal: BlockFunnelDefinition = {
      ...def,
      nodes: {
        ...def.nodes,
        goal: {
          template: "single_choice",
          content: {
            heading: "Goal?",
            question: { key: "goal", savesTo: { field: "goal" } },
            options: [{ id: "pitching", value: "pitching", label: "Pitching" }],
          },
        },
      },
    };
    const visit = { answers: { goal: "pitching" }, path: ["goal", "end"] };
    expect(pickBlockVariant(withGoal, "end", visit)?.id).toBe("x");
    expect(pickBlockVariant(withGoal, "end", { ...visit, answers: {} })?.id).toBe("base");
  });

  it("is undefined for a node without variants or an unknown node", () => {
    expect(pickBlockVariant(def, "one", { answers: {}, path: [] })).toBeUndefined();
    expect(pickBlockVariant(def, "ghost", { answers: {}, path: [] })).toBeUndefined();
  });
});
