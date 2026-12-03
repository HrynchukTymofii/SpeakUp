import { describe, expect, it } from "vitest";
import { BlockFunnelDefinitionSchema, type BlockFunnelDefinition } from "./graph";
import {
  chapterOf,
  isLoaderScreen,
  nextScreen,
  pathAt,
  previousScreen,
  progressOf,
  shownVariant,
  startScreen,
  type WalkState,
} from "./walk";

const heading = (id: string, text: string) => ({ type: "heading", id, text });
const continueButton = { type: "button", id: "go", label: "Continue", action: { type: "next" } };

/** A screen with a heading and Continue. */
const plain = (text: string, extra: object = {}) => ({
  template: "blocks",
  content: { blocks: [heading("title", text), continueButton] },
  ...extra,
});

/** A single choice that leaves on the pick. */
const choice = (key: string, values: string[], savesTo?: object) => ({
  template: "blocks",
  content: {
    blocks: [
      {
        type: "options",
        id: `${key}-pick`,
        mode: "single",
        autoAdvance: true,
        question: savesTo ? { key, savesTo } : { key },
        options: values.map((value) => ({ id: value, value, label: value })),
      },
    ],
  },
});

/**
 * kind → goal → route ─ pitch ──────────────→ loader → end
 *                      └ else → ab ─ a (70%) → tip-a → u ─────→ end (variant "joined")
 *                                  └ b (30%) → tip-b (never shown) → loader
 */
const def: BlockFunnelDefinition = BlockFunnelDefinitionSchema.parse({
  version: 2,
  start: "kind",
  nodes: {
    kind: choice("kind", ["intro", "extro"]),
    goal: choice("main-goal", ["pitching", "meetings"], { field: "goal" }),
    route: {
      template: "router",
      content: {
        rules: [{ id: "pitch", when: { answer: "goal", op: "equals", value: "pitching" } }],
      },
    },
    pitch: {
      template: "blocks",
      content: {
        blocks: [
          heading("title", "Pitches"),
          continueButton,
          {
            type: "button",
            id: "skip",
            label: "Skip",
            variant: "ghost",
            action: { type: "exit", exit: "skip" },
          },
        ],
      },
    },
    ab: {
      template: "split",
      content: {
        branches: [
          { id: "a", label: "A", weight: 70 },
          { id: "b", label: "B", weight: 30 },
        ],
      },
    },
    "tip-a": plain("Tip A"),
    "tip-b": plain("Tip B", { showIf: { answer: "goal", op: "equals", value: "clarity" } }),
    u: {
      template: "union",
      content: {
        allOf: [
          { node: "kind", option: "intro" },
          { node: "goal", option: "meetings" },
        ],
      },
    },
    loader: {
      template: "loader_ring",
      content: { heading: "Building…", checklist: ["One"], durationMs: 3000, questions: [] },
    },
    end: {
      ...plain("End"),
      variants: [
        { id: "joined", content: { blocks: { title: { text: "Joined" } } } },
        { id: "base", default: true, content: {} },
      ],
    },
  },
  edges: [
    { from: "kind", exit: "next", to: "goal" },
    { from: "goal", exit: "next", to: "route" },
    { from: "route", exit: "pitch", to: "pitch" },
    { from: "route", exit: "else", to: "ab" },
    { from: "pitch", exit: "next", to: "loader" },
    { from: "pitch", exit: "skip", to: "end" },
    { from: "ab", exit: "a", to: "tip-a" },
    { from: "ab", exit: "b", to: "tip-b" },
    { from: "tip-a", exit: "next", to: "u" },
    { from: "tip-b", exit: "next", to: "loader" },
    { from: "u", exit: "out", to: "end", variant: "joined" },
    { from: "loader", exit: "next", to: "end" },
  ],
});

const state = (over: Partial<WalkState> = {}): WalkState => ({
  answers: {},
  path: [],
  splits: {},
  ...over,
});

describe("walk", () => {
  it("starts at the start screen", () => {
    expect(startScreen(def, state())?.id).toBe("kind");
  });

  it("router picks its exit from earlier answers", () => {
    const path = ["kind", "goal"];
    const pitching = nextScreen(def, "goal", state({ path, answers: { "main-goal": "pitching" } }));
    expect(pitching?.id).toBe("pitch");
    expect(pitching?.walked.map((edge) => `${edge.from}:${edge.exit}`)).toEqual([
      "goal:next",
      "route:pitch",
    ]);
    const other = nextScreen(
      def,
      "goal",
      state({ path, answers: { "main-goal": "meetings" }, splits: { ab: "a" } }),
    );
    expect(other?.id).toBe("tip-a");
  });

  it("union passes through and its wired variant is chosen", () => {
    const answers = { kind: "intro", "main-goal": "meetings" };
    const walk = state({ answers, splits: { ab: "a" }, path: ["kind", "goal", "tip-a"] });
    expect(nextScreen(def, "tip-a", walk)?.id).toBe("end");
    const atEnd = { ...walk, path: pathAt(walk.path, "end") };
    expect(shownVariant(def, atEnd)).toBe("joined");
    // The union doesn't hold for an extrovert: the default shows.
    expect(shownVariant(def, { ...atEnd, answers: { ...answers, kind: "extro" } })).toBe("base");
  });

  it("a screen whose showIf is false is skipped", () => {
    const walk = state({
      answers: { "main-goal": "meetings" },
      splits: { ab: "b" },
      path: ["kind", "goal"],
    });
    expect(nextScreen(def, "goal", walk)?.id).toBe("loader");
  });

  it("an exit button leads through its own exit", () => {
    const walk = state({ answers: { "main-goal": "pitching" }, path: ["kind", "goal", "pitch"] });
    expect(nextScreen(def, "pitch", walk)?.id).toBe("loader");
    expect(nextScreen(def, "pitch", { ...walk, pressed: { pitch: "skip" } })?.id).toBe("end");
  });

  it("a template screen leaves through the exit its system screen passes, if it has it", () => {
    const templated = BlockFunnelDefinitionSchema.parse({
      version: 2,
      start: "pick",
      nodes: {
        pick: {
          template: "single_choice",
          content: {
            heading: "Pick one",
            question: { key: "pick" },
            routeByAnswer: true,
            options: [
              { id: "a", value: "a", label: "A" },
              { id: "b", value: "b", label: "B" },
            ],
          },
        },
        two: plain("Two"),
        three: plain("Three"),
      },
      edges: [
        { from: "pick", exit: "a", to: "two" },
        { from: "pick", exit: "b", to: "three" },
      ],
    });
    const at = state({ path: ["pick"] });
    expect(nextScreen(templated, "pick", { ...at, pressed: { pick: "b" } })?.id).toBe("three");
    // An exit the screen doesn't have is ignored: the answers decide, as before.
    expect(nextScreen(templated, "pick", { ...at, pressed: { pick: "zzz" } })).toBeUndefined();
    expect(nextScreen(templated, "pick", state({ answers: { pick: "a" } }))?.id).toBe("two");
  });

  it("waits on a screen whose answer is missing", () => {
    const routing = BlockFunnelDefinitionSchema.parse({
      version: 2,
      start: "one",
      nodes: {
        one: {
          ...choice("one", ["a", "b"]),
          content: {
            blocks: [{ ...choice("one", ["a", "b"]).content.blocks[0], routeByAnswer: true }],
          },
        },
        two: plain("Two"),
      },
      edges: [{ from: "one", exit: "a", to: "two" }],
    });
    expect(nextScreen(routing, "one", state())).toBeUndefined();
    expect(nextScreen(routing, "one", state({ answers: { one: "a" } }))?.id).toBe("two");
  });

  it("the walk is bounded by the node count, so a loop can't hang", () => {
    const skipped = { showIf: { answer: "goal", op: "answered" } };
    const loop = BlockFunnelDefinitionSchema.parse({
      version: 2,
      start: "a",
      nodes: { a: plain("A", skipped), b: plain("B", skipped) },
      edges: [
        { from: "a", exit: "next", to: "b" },
        { from: "b", exit: "next", to: "a" },
      ],
    });
    expect(startScreen(loop, state())).toBeUndefined();
  });

  it("Back skips loaders", () => {
    const path = ["kind", "goal", "pitch", "loader", "end"];
    expect(previousScreen(def, path, "end")).toBe("pitch");
    expect(previousScreen(def, path, "goal")).toBe("kind");
    expect(previousScreen(def, path, "kind")).toBeUndefined();
  });

  it("a block screen that moves on by itself is a loader too", () => {
    const progress = {
      type: "progress",
      id: "bar",
      style: "ring",
      items: ["Building"],
      durationMs: 3000,
    };
    const screen = (advanceWhenDone: boolean) =>
      BlockFunnelDefinitionSchema.parse({
        version: 2,
        start: "x",
        nodes: {
          x: { template: "blocks", content: { blocks: [{ ...progress, advanceWhenDone }] } },
        },
        edges: [],
      }).nodes.x;
    const advancing = screen(true);
    const waiting = screen(false);
    expect(advancing && isLoaderScreen(advancing)).toBe(true);
    expect(waiting && isLoaderScreen(waiting)).toBe(false);
  });

  it("progress never counts logic nodes", () => {
    // From kind the longest way on is goal, pitch, loader, end: 1 done of 5.
    expect(progressOf(def, ["kind"], "kind", state())).toBeCloseTo(1 / 5);
    // On tip-a only end is left (the union u isn't a screen): 3 done of 4.
    const walk = state({ answers: { "main-goal": "meetings" }, splits: { ab: "a" } });
    expect(progressOf(def, ["kind", "goal", "tip-a"], "tip-a", walk)).toBeCloseTo(3 / 4);
    expect(progressOf(def, ["kind", "goal", "pitch", "loader", "end"], "end", walk)).toBe(1);
  });
});

describe("chapterOf", () => {
  // a, b in "One"; c in "Two"; d outside any chapter.
  const def = BlockFunnelDefinitionSchema.parse({
    version: 2,
    start: "a",
    nodes: {
      a: plain("A", { section: "One" }),
      b: plain("B", { section: "One" }),
      c: plain("C", { section: "Two" }),
      d: plain("D"),
    },
    edges: [
      { from: "a", exit: "next", to: "b" },
      { from: "b", exit: "next", to: "c" },
      { from: "c", exit: "next", to: "d" },
    ],
  });
  const at = (path: string[]) =>
    chapterOf(def, path, path.at(-1) ?? "", { answers: {}, path, splits: {} });

  it("names the chapter, where it is among the funnel's chapters and how far into it", () => {
    expect(at(["a"])).toEqual({ label: "One", index: 0, count: 2, fill: 0 });
    expect(at(["a", "b"])).toEqual({ label: "One", index: 0, count: 2, fill: 1 });
    expect(at(["a", "b", "c"])).toEqual({ label: "Two", index: 1, count: 2, fill: 0 });
  });

  it("has none on a screen outside every chapter", () => {
    expect(at(["a", "b", "c", "d"])).toBeUndefined();
  });
});
