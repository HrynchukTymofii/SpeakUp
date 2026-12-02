import { readFile } from "node:fs/promises";
import { describe, expect, it, vi } from "vitest";
import { DEFAULT_FUNNEL_DEFINITION } from "./funnel-default.js";
import {
  FunnelDefinitionV2Schema,
  FunnelDraftDefinitionV2Schema,
  pickVariant,
  ReadableFunnelDefinitionV2Schema,
  sessionAnswersSchema,
  toAppAnswers,
  toV2,
  type FunnelDefinitionV2,
} from "./funnel-graph.js";
import { missingScreens, PublishableFunnelDefinitionSchema } from "./funnel-screens.js";
import {
  exitTaken,
  FunnelNodeSchema,
  nodeExits,
  nodeKinds,
  skippedExit,
  variantContent,
  type FunnelNodeDef,
} from "./funnel-templates.js";
import { DEFAULT_FUNNEL_THEME } from "./funnel-theme.js";
import { UNMUTED_DEFINITION } from "./funnel-unmuted.js";
import { UNMUTED_QUIZ_DEFINITION } from "./funnel-unmuted-quiz.js";

/** Block screens registered in the v2 graph (issue #145, phase 3b). */

const next = { type: "button", id: "go", label: "Continue", action: { type: "next" } } as const;

/** A block screen asking `key` as a single choice; routes by the pick when `route`. */
const choice = (key: string, ids: string[], route = false) => ({
  template: "blocks" as const,
  content: {
    blocks: [
      {
        type: "options" as const,
        id: `${key}-pick`,
        mode: "single" as const,
        autoAdvance: true,
        ...(route ? { routeByAnswer: true } : {}),
        question: { key },
        options: ids.map((id) => ({ id, value: `${id}-value`, label: id.toUpperCase() })),
      },
    ],
  },
});

/** A block screen with a heading, an optional text input, and a Continue button. */
const textScreen = (question?: object) => ({
  template: "blocks" as const,
  content: {
    blocks: [
      { type: "heading" as const, id: "title", text: "Your name?" },
      ...(question
        ? [{ type: "input" as const, id: "name", kind: "text", question, maxLength: 64 }]
        : []),
      next,
    ],
  },
});

const emailScreen = {
  template: "blocks" as const,
  content: {
    blocks: [{ type: "input", id: "email", kind: "email", label: "Email", required: true }, next],
  },
};

const graph = (nodes: Record<string, unknown>, edges: unknown[], extra: object = {}) => ({
  version: 2,
  start: Object.keys(nodes)[0] ?? "",
  nodes,
  edges,
  ...extra,
});

describe("load order", () => {
  it.each([
    ["funnel-blocks first", ["./funnel-blocks.js", "./funnel-templates.js"]],
    ["funnel-block-screen first", ["./funnel-block-screen.js", "./funnel-templates.js"]],
    ["funnel-templates first", ["./funnel-templates.js", "./funnel-blocks.js"]],
    ["funnel-graph first", ["./funnel-graph.js", "./funnel-block-screen.js"]],
  ])(
    "works with %s (no import cycle)",
    async (_, order) => {
      vi.resetModules();
      for (const path of order) await import(/* @vite-ignore */ path);
      const { FunnelNodeSchema: Fresh } = await import("./funnel-templates.js");
      expect(Fresh.safeParse(textScreen()).success).toBe(true);
      // After resetModules the first case transforms the modules from cold: ~15 ms alone, but past
      // the 5 s default once when the whole repo's suites ran in parallel.
    },
    20_000,
  );
});

describe("a block screen in the graph", () => {
  it("is a node of FunnelNodeSchema, and its exits come from its blocks", () => {
    const node = FunnelNodeSchema.parse(choice("pick", ["a", "b"], true));
    expect(node.template).toBe("blocks");
    expect(nodeExits(node)).toEqual(["a", "b"]);
    expect(exitTaken(node, { pick: "b-value" })).toBe("b");
    expect(skippedExit(node)).toBe("a");
  });

  it("a skipped multiple choice that routes leaves through else", () => {
    const node = FunnelNodeSchema.parse({
      template: "blocks",
      content: {
        blocks: [
          {
            type: "options",
            id: "kinds",
            mode: "multi",
            question: { key: "kinds" },
            options: [
              { id: "in", value: "in", label: "In" },
              { id: "out", value: "out", label: "Out" },
            ],
            route: { rules: [{ exit: "quiet", when: ["in"] }] },
          },
          next,
        ],
      },
    });
    expect(nodeExits(node)).toEqual(["quiet", "else"]);
    expect(skippedExit(node)).toBe("else");
  });

  it("variantContent merges a variation by block id", () => {
    const node = FunnelNodeSchema.parse({
      ...textScreen(),
      variants: [
        { id: "warm", content: { blocks: { title: { text: "Hi there" } } } },
        { id: "base", default: true, content: {} },
      ],
    });
    const content = variantContent(node, "warm") as { blocks: { id: string; text?: string }[] };
    expect(content.blocks[0]).toEqual({ type: "heading", id: "title", text: "Hi there" });
    expect(content.blocks[1]).toEqual(next);
    expect(variantContent(node, "base")).toEqual(node.content);
  });

  it("a screen with a required email input counts as the email gate", () => {
    const email = FunnelNodeSchema.parse(emailScreen);
    expect(nodeKinds(email)).toEqual(["blocks", "email_gate"]);
    expect(nodeKinds(FunnelNodeSchema.parse(textScreen()))).toEqual(["blocks"]);
  });
});

describe("text answers", () => {
  const def = FunnelDraftDefinitionV2Schema.parse(
    graph({ name: textScreen({ key: "first-name" }) }, []),
  );

  it("a typed answer of 1 to 64 characters is an answer", () => {
    const answers = sessionAnswersSchema(def);
    expect(answers.safeParse({ "first-name": "x".repeat(64) }).success).toBe(true);
    expect(answers.safeParse({ "first-name": "x".repeat(65) }).success).toBe(false);
    expect(answers.safeParse({ "first-name": "" }).success).toBe(false);
    expect(answers.safeParse({ "first-name": ["Ana"] }).success).toBe(false);
  });

  it("a text question can't save to an app field", () => {
    const parsed = FunnelDraftDefinitionV2Schema.safeParse(
      graph({ name: textScreen({ key: "goal-text", savesTo: { field: "goal" } }) }, []),
    );
    expect(parsed.error?.issues).toEqual([
      expect.objectContaining({
        path: ["nodes", "name", "content", "blocks", 1, "question", "savesTo"],
        message: "A typed answer can't save to an app field",
      }),
    ]);
  });
});

describe("unions and variations across block screens", () => {
  const def = (): FunnelDefinitionV2 =>
    FunnelDefinitionV2Schema.parse(
      graph(
        {
          one: choice("first", ["a", "b"]),
          two: choice("second", ["c", "d"]),
          both: {
            template: "union",
            content: {
              allOf: [
                { node: "one", option: "a" },
                { node: "two", option: "d" },
              ],
            },
          },
          end: {
            ...textScreen(),
            variants: [
              { id: "joined", content: { blocks: { title: { text: "Both" } } } },
              { id: "base", default: true, content: {} },
            ],
          },
        },
        [
          { from: "one", exit: "next", to: "two" },
          { from: "two", exit: "next", to: "end" },
          { from: "both", exit: "out", to: "end", variant: "joined" },
        ],
      ),
    );

  it("a union may name a block screen's option ids", () => {
    expect(FunnelDefinitionV2Schema.safeParse(def()).error?.issues).toBeUndefined();
    const parsed = FunnelDefinitionV2Schema.safeParse({
      ...def(),
      nodes: {
        ...def().nodes,
        both: {
          template: "union",
          content: {
            allOf: [
              { node: "one", option: "a" },
              { node: "two", option: "zzz" },
            ],
          },
        },
      },
    });
    expect(parsed.error?.issues.map((issue) => issue.message)).toEqual([
      '"two" has no option "zzz"',
    ]);
  });

  it("pickVariant picks the union's variation when its block options were picked", () => {
    const path = ["one", "two", "end"];
    const picked = { first: "a-value", second: "d-value" };
    expect(pickVariant(def(), "end", { answers: picked, path })?.id).toBe("joined");
    expect(pickVariant(def(), "end", { answers: { ...picked, second: "c-value" }, path })?.id).toBe(
      "base",
    );
  });

  it("a block question that saves to an app field reaches the app's answers", () => {
    const withGoal = FunnelDefinitionV2Schema.parse(
      graph(
        {
          goal: {
            template: "blocks",
            content: {
              blocks: [
                {
                  type: "options",
                  id: "goal-pick",
                  mode: "single",
                  autoAdvance: true,
                  question: { key: "my-goal", savesTo: { field: "goal" } },
                  options: [{ id: "pitch", value: "pitching", label: "Pitching" }],
                },
              ],
            },
          },
        },
        [],
      ),
    );
    expect(toAppAnswers(withGoal, { "my-goal": "pitching" })).toEqual({ goal: "pitching" });
  });
});

describe("the theme", () => {
  const nodes = { one: textScreen() };

  it("is kept on parse, by the served and the draft schemas", () => {
    const def = graph(nodes, [], { theme: DEFAULT_FUNNEL_THEME });
    expect(FunnelDefinitionV2Schema.parse(def).theme).toEqual(DEFAULT_FUNNEL_THEME);
    expect(FunnelDraftDefinitionV2Schema.parse(def).theme).toEqual(DEFAULT_FUNNEL_THEME);
  });

  it("an unknown theme key is refused", () => {
    const parsed = FunnelDraftDefinitionV2Schema.safeParse(
      graph(nodes, [], { theme: { ...DEFAULT_FUNNEL_THEME, shadow: "big" } }),
    );
    expect(parsed.error?.issues[0]?.path).toEqual(["theme"]);
  });
});

describe("sign-up and publishing", () => {
  const paywall = { template: "paywall", content: {} };

  it("a block screen with a required email input counts as sign-up before the paywall", () => {
    const def = graph({ email: emailScreen, paywall }, [
      { from: "email", exit: "next", to: "paywall" },
    ]);
    expect(missingScreens(FunnelDraftDefinitionV2Schema.parse(def))).toEqual([]);
    expect(PublishableFunnelDefinitionSchema.safeParse(def).error?.issues).toBeUndefined();
  });

  it("without one, the paywall still needs sign-up", () => {
    const def = graph({ name: textScreen(), paywall }, [
      { from: "name", exit: "next", to: "paywall" },
    ]);
    expect(PublishableFunnelDefinitionSchema.safeParse(def).success).toBe(false);
  });
});

describe("a block variation that changes nothing yet", () => {
  const paywall = { template: "paywall", content: {} };
  const withEmpty = () =>
    graph(
      {
        email: {
          ...emailScreen,
          variants: [
            { id: "default", default: true, content: {} },
            { id: "fresh", content: {} },
          ],
        },
        paywall,
      },
      [{ from: "email", exit: "next", to: "paywall" }],
    );

  it("is fine in a draft: an admin adds it, then edits it", () => {
    expect(FunnelDraftDefinitionV2Schema.safeParse(withEmpty()).error?.issues).toBeUndefined();
  });

  it("can't be published, with the path to that variation", () => {
    const issues = PublishableFunnelDefinitionSchema.safeParse(withEmpty()).error?.issues ?? [];
    expect(issues.map(({ path, message }) => ({ path, message }))).toEqual([
      {
        path: ["nodes", "email", "variants", 1, "content"],
        message: 'Variation "fresh" of screen "email" changes nothing yet',
      },
    ]);
    // A default that changes nothing is the screen as it is: fine.
    const def = withEmpty();
    def.nodes = {
      ...def.nodes,
      email: { ...emailScreen, variants: [{ id: "default", default: true, content: {} }] },
    };
    expect(PublishableFunnelDefinitionSchema.safeParse(def).success).toBe(true);
  });
});

describe("existing definitions parse identically", () => {
  const json = async (name: string): Promise<unknown> =>
    JSON.parse(
      await readFile(new URL(`../../../docs/funnels/${name}`, import.meta.url), "utf8"),
    ) as unknown;

  it.each([
    ["the default funnel", async () => toV2(DEFAULT_FUNNEL_DEFINITION)],
    ["Unmuted v1", async () => UNMUTED_DEFINITION],
    ["the Unmuted quiz", async () => UNMUTED_QUIZ_DEFINITION],
    ["docs/funnels/unmuted-v1.json", () => json("unmuted-v1.json")],
    ["docs/funnels/unmuted-quiz.json", () => json("unmuted-quiz.json")],
  ])("%s", async (_, load) => {
    const raw = await load();
    expect(ReadableFunnelDefinitionV2Schema.parse(raw)).toEqual(raw);
    expect(FunnelDraftDefinitionV2Schema.parse(raw)).toEqual(raw);
    const nodes = Object.values(FunnelDefinitionV2Schema.parse(raw).nodes) as FunnelNodeDef[];
    expect(nodes.some((node) => node.template === "blocks")).toBe(false);
  });
});
