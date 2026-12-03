import {
  BLOCKS_MAX,
  BlockScreenNodeSchema,
  BlockVariantContentSchema,
  FunnelNodeSchema,
  SCREEN_QUESTIONS_MAX,
  STACK_MAX_ITEMS,
  ROW_MAX_ITEMS,
  type BlockScreenContent,
  type BlockScreenNode,
  type FunnelBlock,
  type FunnelBlockType,
} from "@speakup/shared";
import { describe, expect, it } from "vitest";
import { blockFunnel } from "../block-test-funnel";
import {
  ADDABLE_TYPES,
  OVERRIDABLE,
  addBlock,
  addOption,
  addRefusal,
  blockAt,
  blockErrorPath,
  countBlocks,
  followExits,
  moveBlock,
  newBlock,
  removeBlock,
  removeOption,
  removeRefusal,
  setBlockOverride,
  setOptionOverride,
  setRouting,
  setScreenBackgroundOverride,
  takenQuestionKeys,
  updateBlock,
} from "./blocks-model";

const heading = (id: string, text = id): FunnelBlock => ({ type: "heading", id, text });
const content = (...blocks: FunnelBlock[]): BlockScreenContent => ({ blocks });
const node = (c: BlockScreenContent, variants?: BlockScreenNode["variants"]): BlockScreenNode =>
  variants ? { template: "blocks", content: c, variants } : { template: "blocks", content: c };
const noKeys = new Set<string>();

function helloNode(): BlockScreenNode {
  const hello = blockFunnel().nodes.hello;
  if (hello?.template !== "blocks") throw new Error("hello");
  return hello;
}

describe("blocks-model: adding", () => {
  it("adds a block at the end of the screen, with a fresh id, and returns its path", () => {
    const start = content(heading("heading"));
    const added = addBlock(start, [], "heading", noKeys);
    if ("refused" in added) throw new Error(added.refused);
    expect(added.path).toEqual([1]);
    expect(added.content.blocks[1]).toMatchObject({ type: "heading", id: "heading-2" });
  });

  it("every new block makes a valid screen on its own (but image and video, which need a file)", () => {
    for (const type of ADDABLE_TYPES) {
      const block = newBlock(type, { blockIds: new Set(), optionIds: new Set(), keys: noKeys });
      const screen = node(
        content(block, { type: "button", id: "go", label: "Go", action: { type: "next" } }),
      );
      const result = BlockScreenNodeSchema.safeParse(screen);
      if (type === "image" || type === "video") expect(result.success).toBe(false);
      else expect(result.error?.issues ?? [], type).toEqual([]);
    }
  });

  it("adds inside a row and a stack inside a row, never three deep", () => {
    let c = content(heading("a"));
    let added = addBlock(c, [], "row", noKeys);
    if ("refused" in added) throw new Error(added.refused);
    c = added.content;
    // A new row holds one text block, so it's valid at once.
    expect(blockAt(c.blocks, [1])).toMatchObject({ type: "row", blocks: [{ type: "text" }] });
    added = addBlock(c, [1], "stack", noKeys);
    if ("refused" in added) throw new Error(added.refused);
    expect(added.path).toEqual([1, 1]);
    c = added.content;
    expect(addRefusal(c, [1, 1], "row")).toBe("Rows and stacks nest at most 2 deep");
    expect(addRefusal(c, [1, 1], "heading")).toBeNull();
    expect(BlockScreenNodeSchema.safeParse(node(c)).success).toBe(true);
  });

  it("refuses with a reason at the screen's, a row's and a stack's limit", () => {
    const full = content(...Array.from({ length: BLOCKS_MAX }, (_, i) => heading(`h${i}`)));
    expect(addRefusal(full, [], "heading")).toBe(`A screen has at most ${BLOCKS_MAX} blocks`);
    expect(addBlock(full, [], "heading", noKeys)).toEqual({
      refused: `A screen has at most ${BLOCKS_MAX} blocks`,
    });
    // A row is added with a block inside: two more.
    const almost = content(...Array.from({ length: BLOCKS_MAX - 1 }, (_, i) => heading(`h${i}`)));
    expect(addRefusal(almost, [], "row")).toBe(`A screen has at most ${BLOCKS_MAX} blocks`);

    const row: FunnelBlock = {
      type: "row",
      id: "r",
      blocks: Array.from({ length: ROW_MAX_ITEMS }, (_, i) => heading(`r${i}`)),
    };
    const stack: FunnelBlock = {
      type: "stack",
      id: "s",
      blocks: Array.from({ length: STACK_MAX_ITEMS }, (_, i) => heading(`s${i}`)),
    };
    const c = content(row, stack);
    expect(addRefusal(c, [0], "text")).toBe(`A row holds at most ${ROW_MAX_ITEMS} blocks`);
    expect(addRefusal(c, [1], "text")).toBe(`A stack holds at most ${STACK_MAX_ITEMS} blocks`);
    expect(addRefusal(c, [0, 0], "text")).toBe("Only rows and stacks hold blocks");
  });

  it("refuses a question past the screen's limit", () => {
    let c = content(heading("a"));
    for (let i = 0; i < SCREEN_QUESTIONS_MAX; i++) {
      const added = addBlock(c, [], "options", takenQuestionKeys(blockFunnel(), c));
      if ("refused" in added) throw new Error(added.refused);
      c = added.content;
    }
    expect(addRefusal(c, [], "options")).toBe(
      `A screen asks at most ${SCREEN_QUESTIONS_MAX} questions`,
    );
    expect(addRefusal(c, [], "input")).toBe(
      `A screen asks at most ${SCREEN_QUESTIONS_MAX} questions`,
    );
    expect(addRefusal(c, [], "heading")).toBeNull();
  });

  it("gives new options ids unique on the screen and questions keys unique in the funnel", () => {
    const def = blockFunnel();
    // "kind" is asked on another screen; "question" on this one.
    const c = content({
      type: "options",
      id: "pick",
      mode: "single",
      autoAdvance: true,
      question: { key: "question" },
      options: [
        { id: "option", value: "option", label: "A" },
        { id: "option-2", value: "x", label: "B" },
      ],
    });
    const keys = takenQuestionKeys(def, c);
    expect(keys).toContain("kind");
    expect(keys).toContain("question");
    const added = addBlock(c, [], "options", keys);
    if ("refused" in added) throw new Error(added.refused);
    const block = blockAt(added.content.blocks, added.path);
    if (block?.type !== "options") throw new Error("options");
    expect(block.question.key).toBe("question-2");
    expect(block.options.map((o) => o.id)).toEqual(["option-3", "option-4"]);

    const more = addOption(added.content, added.path);
    const grown = blockAt(more.blocks, added.path);
    if (grown?.type !== "options") throw new Error("options");
    expect(grown.options.at(-1)).toMatchObject({ id: "option-5", value: "option-5" });
  });
});

describe("blocks-model: removing and moving", () => {
  it("removes a block, but never the last one of a screen or a row", () => {
    const c = content(heading("a"), { type: "row", id: "r", blocks: [heading("in")] });
    expect(removeRefusal(c, [1, 0])).toBe("A row needs at least one block: remove the row instead");
    expect(removeRefusal(content(heading("a")), [0])).toBe("A screen needs at least one block");
    expect(removeRefusal(c, [0])).toBeNull();
    expect(removeBlock(node(c), [0]).content.blocks.map((b) => b.id)).toEqual(["r"]);
  });

  it("drops a removed block's variation changes, and those of the blocks inside it", () => {
    const n = node(content(heading("a"), { type: "stack", id: "s", blocks: [heading("in")] }), [
      { id: "default", default: true, content: {} },
      { id: "v", content: { blocks: { a: { text: "A" }, in: { text: "In" } } } },
    ]);
    const removed = removeBlock(n, [1]);
    expect(removed.variants?.[1]?.content).toEqual({ blocks: { a: { text: "A" } } });
    // The last block stays: nothing changes.
    expect(removeBlock(removed, [0])).toBe(removed);
  });

  it("moves a block up and down among its siblings, inside a row too", () => {
    const c = content(heading("a"), heading("b"), {
      type: "row",
      id: "r",
      blocks: [heading("x"), heading("y")],
    });
    expect(moveBlock(c, [1], -1).blocks.map((b) => b.id)).toEqual(["b", "a", "r"]);
    expect(moveBlock(c, [0], -1).blocks.map((b) => b.id)).toEqual(["a", "b", "r"]);
    const inRow = blockAt(moveBlock(c, [2, 0], 1).blocks, [2]);
    expect(inRow?.type === "row" && inRow.blocks.map((b) => b.id)).toEqual(["y", "x"]);
  });

  it("updates one block in place and counts blocks inside containers", () => {
    const c = content(heading("a"), { type: "stack", id: "s", blocks: [heading("in")] });
    expect(countBlocks(c.blocks)).toBe(3);
    const next = updateBlock(c, [1, 0], (b) => ({ ...b, text: "changed" }) as FunnelBlock);
    expect(blockAt(next.blocks, [1, 0])).toMatchObject({ text: "changed" });
    expect(c.blocks[1]).toMatchObject({ blocks: [{ text: "in" }] });
  });

  it("names a block's errors by its place in the content", () => {
    expect(blockErrorPath([2])).toBe("content.blocks.2");
    expect(blockErrorPath([2, 0])).toBe("content.blocks.2.blocks.0");
  });
});

describe("blocks-model: options", () => {
  const multi = (): BlockScreenContent =>
    content(
      {
        type: "options",
        id: "pick",
        mode: "multi",
        question: { key: "k" },
        options: [
          { id: "a", value: "a", label: "A" },
          { id: "b", value: "b", label: "B" },
        ],
        route: { rules: [{ exit: "to-a", when: ["a"] }] },
      },
      { type: "button", id: "go", label: "Go", action: { type: "next" } },
    );

  it("removing an option drops it from route rules and the variations", () => {
    const n = node(multi(), [
      { id: "default", default: true, content: {} },
      { id: "v", content: { blocks: { pick: { options: { a: { label: "Aa" } } } } } },
    ]);
    const next = removeOption(n, [0], "a");
    const block = next.content.blocks[0];
    expect(block?.type === "options" && block.route).toBeUndefined();
    expect(next.variants?.[1]?.content).toEqual({});
    expect(FunnelNodeSchema.safeParse(next).success).toBe(true);
  });

  it("routing on a single choice is routeByAnswer; on a multiple choice a rule per option", () => {
    const single = newBlock("options", { blockIds: new Set(), optionIds: new Set(), keys: noKeys });
    if (single.type !== "options") throw new Error("options");
    expect(setRouting(single, true)).toMatchObject({ routeByAnswer: true });
    expect(setRouting(setRouting(single, true), false)).not.toHaveProperty("routeByAnswer");

    const m = multi().blocks[0];
    if (m?.type !== "options") throw new Error("options");
    const off = setRouting(m, false);
    expect(off).not.toHaveProperty("route");
    expect(setRouting(off, true).route).toEqual({
      rules: [
        { exit: "a", when: ["a"] },
        { exit: "b", when: ["b"] },
      ],
    });
  });

  it("new exits lead where the screen's Continue led; Continue again where the first did", () => {
    const def = blockFunnel();
    const kind = def.nodes.kind;
    if (kind?.template !== "blocks") throw new Error("kind");
    // kind routes by answer: in → bye, out → bye. Off: Continue leads to bye.
    const pick = kind.content.blocks[1];
    if (pick?.type !== "options") throw new Error("pick");
    const off: BlockScreenNode = {
      ...kind,
      content: {
        blocks: [kind.content.blocks[0] as FunnelBlock, setRouting(pick, false)],
      },
    };
    const dropped = {
      ...def,
      nodes: { ...def.nodes, kind: off },
      edges: def.edges.filter((e) => e.from !== "kind"),
    };
    const after = followExits(def, "kind")(dropped);
    expect(after.edges.filter((e) => e.from === "kind")).toEqual([
      { from: "kind", exit: "next", to: "bye" },
    ]);
    // And back on: every option where Continue led.
    const again = followExits(
      after,
      "kind",
    )({ ...after, nodes: def.nodes, edges: after.edges.filter((e) => e.from !== "kind") });
    expect(again.edges.filter((e) => e.from === "kind")).toEqual([
      { from: "kind", exit: "in", to: "bye" },
      { from: "kind", exit: "out", to: "bye" },
    ]);
  });
});

describe("blocks-model: variations", () => {
  it("says which fields each block type's variation may change, as the schema does", () => {
    const base = helloNode();
    // A valid value for each field a variation's block change may hold.
    const samples: Record<string, unknown> = {
      text: "New",
      color: "accent",
      image: { src: "/a.png", alt: "" },
      video: { src: "/a.mp4", alt: "" },
      label: "New",
      options: {},
    };
    // Every field the schema's block change has is tried: a new one fails here until it has a
    // sample (and OVERRIDABLE says which types may change it).
    const fields = Object.keys(BlockVariantContentSchema.shape.blocks.unwrap().valueType.shape);
    expect(Object.keys(samples).sort()).toEqual([...fields].sort());
    // Every block of every type, each field tried alone in a variation.
    const blocks: Record<FunnelBlockType, FunnelBlock> = Object.fromEntries(
      ADDABLE_TYPES.map((type) => [
        type,
        { ...newBlock(type, { blockIds: new Set(), optionIds: new Set(), keys: noKeys }), id: "b" },
      ]),
    ) as Record<FunnelBlockType, FunnelBlock>;
    for (const type of ADDABLE_TYPES) {
      for (const field of fields) {
        const n: BlockScreenNode = {
          ...base,
          content: { blocks: [blocks[type], ...base.content.blocks] },
          variants: [
            { id: "default", default: true, content: {} },
            { id: "v", content: { blocks: { b: { [field]: samples[field] } } } },
          ],
        };
        const refused = BlockScreenNodeSchema.safeParse(n).error?.issues.some(
          (issue) => issue.message === `A ${type} block can't change "${field}"`,
        );
        expect(!refused, `${type}.${field}`).toBe(OVERRIDABLE[type].includes(field as never));
      }
    }
  });

  it("sets and clears a block's change in one variation; nothing left leaves no record", () => {
    const n = helloNode();
    const set = setBlockOverride(n, "default", "go", "label", "Start");
    expect(set.variants?.[0]?.content).toEqual({ blocks: { go: { label: "Start" } } });
    const cleared = setBlockOverride(set, "default", "go", "label", undefined);
    expect(cleared.variants?.[0]?.content).toEqual({});
    // "warm" keeps its heading.
    expect(cleared.variants?.[1]?.content).toEqual({ blocks: { title: { text: "Welcome back" } } });
    expect(setBlockOverride(n, "warm", "title", "text", undefined).variants?.[1]?.content).toEqual(
      {},
    );
  });

  it("sets an option's label in a variation and the screen's background", () => {
    const def = blockFunnel();
    const kind = def.nodes.kind;
    if (kind?.template !== "blocks") throw new Error("kind");
    const n: BlockScreenNode = {
      ...kind,
      variants: [
        { id: "default", default: true, content: {} },
        { id: "v", content: {} },
      ],
    };
    const withLabel = setOptionOverride(n, "v", "pick", "in", "label", "Quiet type");
    expect(withLabel.variants?.[1]?.content).toEqual({
      blocks: { pick: { options: { in: { label: "Quiet type" } } } },
    });
    expect(
      setOptionOverride(withLabel, "v", "pick", "in", "label", undefined).variants?.[1]?.content,
    ).toEqual({});
    const dark = setScreenBackgroundOverride(n, "v", "dark");
    expect(dark.variants?.[1]?.content).toEqual({ screen: { background: "dark" } });
    expect(setScreenBackgroundOverride(dark, "v", undefined).variants?.[1]?.content).toEqual({});
  });
});
