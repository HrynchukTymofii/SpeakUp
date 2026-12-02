import { describe, expect, it } from "vitest";
import {
  BLOCKS_TEMPLATE,
  BlockScreenNodeSchema,
  blockScreenAsksEmail,
  blockScreenExits,
  blockScreenExitTaken,
  blockScreenQuestions,
  blockScreenTitle,
  blockVariantContent,
  isBlockScreen,
  type BlockScreenNode,
} from "./funnel-block-screen.js";
import { FUNNEL_TEMPLATE_IDS, FunnelNodeSchema } from "./funnel-templates.js";

const single = {
  type: "options",
  id: "pick",
  mode: "single",
  question: { key: "kind" },
  options: [
    { id: "in", value: "introvert", label: "Introvert" },
    { id: "out", value: "extrovert", label: "Extrovert" },
  ],
};

const node = (content: object, extra: object = {}) =>
  BlockScreenNodeSchema.parse({ template: "blocks", content, ...extra });

const COPY_SCREEN = {
  blocks: [
    { type: "heading", id: "title", text: "Hello" },
    { type: "text", id: "body", text: "Body", color: "mutedText" },
    { type: "image", id: "pic", image: { src: "/img/a.webp", alt: "" } },
    { type: "video", id: "clip", src: "/video/a.mp4", alt: "" },
    { ...single, options: single.options.map((o) => ({ ...o, hint: "old" })) },
    { type: "button", id: "skip", label: "Skip", action: { type: "exit", exit: "skip" } },
    { type: "button", id: "go", label: "Continue", action: { type: "next" } },
  ],
};

describe("BlockScreenNodeSchema", () => {
  it("is a node kind of its own, registered in FunnelNodeSchema but not a template", () => {
    expect(BLOCKS_TEMPLATE).toBe("blocks");
    expect(FUNNEL_TEMPLATE_IDS as readonly string[]).not.toContain("blocks");
    const kinds = FunnelNodeSchema.options.map((option) => option.shape.template.value);
    expect(kinds).toContain("blocks");
  });

  it("takes the screen fields of a template node", () => {
    const parsed = node(COPY_SCREEN, {
      name: "Intro",
      section: "You",
      showIf: { answer: "goal", op: "answered" },
      position: { x: 1, y: 2 },
      group: "intro",
      variants: [{ id: "base", default: true, content: {} }],
    });
    expect(isBlockScreen(parsed)).toBe(true);
    expect(BlockScreenNodeSchema.safeParse({ ...parsed, css: "x" }).success).toBe(false);
  });

  it("follows the variant rules: one rule-less default", () => {
    const parse = (variants: unknown[]) =>
      BlockScreenNodeSchema.safeParse({ template: "blocks", content: COPY_SCREEN, variants })
        .success;
    // One that changes nothing yet is a draft's (the editor adds it empty); publishing refuses it.
    expect(parse([{ id: "a", content: {} }])).toBe(true);
    expect(
      parse([{ id: "a", default: true, when: { answer: "goal", op: "answered" }, content: {} }]),
    ).toBe(false);
    expect(parse([{ id: "a", content: { blocks: { title: { text: "Hi" } } } }])).toBe(true);
    expect(
      parse(Array.from({ length: 11 }, (_, i) => ({ id: `v${i}`, default: true, content: {} }))),
    ).toBe(false);
  });

  it.each([
    [
      "an unknown block",
      { blocks: { nope: { text: "Hi" } } },
      ["variants", 0, "content", "blocks", "nope"],
    ],
    [
      "a field the block doesn't have",
      { blocks: { title: { label: "Hi" } } },
      ["variants", 0, "content", "blocks", "title", "label"],
    ],
    [
      "copy on an image",
      { blocks: { pic: { text: "Hi" } } },
      ["variants", 0, "content", "blocks", "pic", "text"],
    ],
    [
      "an unknown option",
      { blocks: { pick: { options: { zz: { label: "Z" } } } } },
      ["variants", 0, "content", "blocks", "pick", "options", "zz"],
    ],
    [
      "a heading over its limit",
      { blocks: { title: { text: "a".repeat(301) } } },
      ["variants", 0, "content", "blocks", "title", "text"],
    ],
  ])("refuses a variant naming %s", (_, content, path) => {
    const result = BlockScreenNodeSchema.safeParse({
      template: "blocks",
      content: COPY_SCREEN,
      variants: [{ id: "v", content }],
    });
    expect(result.success).toBe(false);
    expect(result.error?.issues.map((i) => i.path)).toContainEqual(path);
  });

  it("refuses a variant text that adds a link off the site", () => {
    const result = BlockScreenNodeSchema.safeParse({
      template: "blocks",
      content: COPY_SCREEN,
      variants: [{ id: "v", content: { blocks: { body: { text: "See [x](//evil.example)" } } } }],
    });
    expect(result.success).toBe(false);
    expect(result.error?.issues.map((i) => i.path)).toContainEqual([
      "variants",
      0,
      "content",
      "blocks",
      "body",
      "text",
    ]);
  });

  it("refuses variant fields that aren't copy or looks", () => {
    const result = BlockScreenNodeSchema.safeParse({
      template: "blocks",
      content: COPY_SCREEN,
      variants: [{ id: "v", content: { blocks: { pick: { options: { in: { value: "x" } } } } } }],
    });
    expect(result.success).toBe(false);
  });
});

describe("blockVariantContent", () => {
  const screen = node(COPY_SCREEN, {
    variants: [
      {
        id: "v",
        content: {
          screen: { background: "dark" },
          blocks: {
            title: { text: "Changed", color: "darkText" },
            pic: { image: { src: "/img/b.webp", alt: "B" } },
            clip: { video: { src: "/video/b.mp4", alt: "" } },
            skip: { label: "Not now" },
            pick: { options: { out: { label: "Outgoing", hint: "new" } } },
          },
        },
      },
    ],
  });

  it("merges a variant by block and option id", () => {
    const merged = blockVariantContent(screen, "v");
    expect(merged.background).toBe("dark");
    expect(merged.blocks[0]).toMatchObject({ text: "Changed", color: "darkText" });
    expect(merged.blocks[2]).toMatchObject({ image: { src: "/img/b.webp", alt: "B" } });
    expect(merged.blocks[3]).toMatchObject({ src: "/video/b.mp4" });
    expect(merged.blocks[4]).toMatchObject({
      options: [
        { id: "in", label: "Introvert", hint: "old" },
        { id: "out", label: "Outgoing", hint: "new" },
      ],
    });
    expect(merged.blocks[5]).toMatchObject({ label: "Not now" });
  });

  it("returns the base for no or an unknown variant", () => {
    expect(blockVariantContent(screen, undefined)).toEqual(screen.content);
    expect(blockVariantContent(screen, "nope")).toEqual(screen.content);
  });

  it("changes only copy: questions and exits stay the same", () => {
    const merged = { ...screen, content: blockVariantContent(screen, "v") };
    expect(blockScreenQuestions("s", merged)).toEqual(blockScreenQuestions("s", screen));
    expect(blockScreenExits(merged.content)).toEqual(blockScreenExits(screen.content));
  });
});

describe("questions and exits", () => {
  it("lists every question with its kind, values and path", () => {
    const screen = node({
      blocks: [
        {
          type: "stack",
          id: "card",
          blocks: [
            { ...single },
            { type: "input", id: "nm", kind: "text", question: { key: "nick" }, maxLength: 20 },
          ],
        },
        { type: "input", id: "mail", kind: "email" },
        {
          type: "custom",
          id: "dials",
          component: "minutes_dials",
          props: { question: { key: "minutes" }, minutes: [5, 10, 15] },
        },
        { type: "button", id: "go", label: "Continue", action: { type: "next" } },
      ],
    });
    expect(blockScreenQuestions("s", screen)).toEqual([
      {
        nodeId: "s",
        question: { key: "kind" },
        kind: "single",
        values: ["introvert", "extrovert"],
        path: ["nodes", "s", "content", "blocks", 0, "blocks", 0, "question"],
      },
      {
        nodeId: "s",
        question: { key: "nick" },
        kind: "text",
        values: null,
        path: ["nodes", "s", "content", "blocks", 0, "blocks", 1, "question"],
      },
      {
        nodeId: "s",
        question: { key: "minutes" },
        kind: "single",
        values: ["5", "10", "15"],
        path: ["nodes", "s", "content", "blocks", 2, "props", "question"],
      },
    ]);
  });

  it("is the email gate only with a required email input, which a visitor can't leave empty", () => {
    const withEmail = (input: object) =>
      node({
        blocks: [
          {
            type: "stack",
            id: "card",
            blocks: [{ type: "input", id: "mail", kind: "email", ...input }],
          },
          { type: "button", id: "go", label: "Continue", action: { type: "next" } },
        ],
      }).content;
    expect(blockScreenAsksEmail(withEmail({ required: true }))).toBe(true);
    expect(blockScreenAsksEmail(withEmail({}))).toBe(false);
    expect(blockScreenAsksEmail(withEmail({ required: false }))).toBe(false);
  });

  it("a plain screen leaves by next, plus its exit buttons", () => {
    const content = node(COPY_SCREEN).content;
    expect(blockScreenExits(content)).toEqual(["next", "skip"]);
    expect(blockScreenExitTaken(content, {})).toBe("next");
    expect(blockScreenExitTaken(content, {}, "skip")).toBe("skip");
    expect(blockScreenExitTaken(content, {}, "other")).toBeUndefined();
  });

  it("a single choice that routes has one exit per option", () => {
    const content = node({
      blocks: [{ ...single, routeByAnswer: true, autoAdvance: true }],
    }).content;
    expect(blockScreenExits(content)).toEqual(["in", "out"]);
    expect(blockScreenExitTaken(content, { kind: "extrovert" })).toBe("out");
    expect(blockScreenExitTaken(content, {})).toBeUndefined();
  });

  it("a multiple choice that routes has its rules' exits and else", () => {
    const content = node({
      blocks: [
        {
          ...single,
          mode: "multi",
          route: { rules: [{ exit: "quiet", when: ["in"] }] },
        },
        { type: "button", id: "skip", label: "Skip", action: { type: "exit", exit: "skip" } },
        { type: "button", id: "go", label: "Continue", action: { type: "next" } },
      ],
    }).content;
    // The Continue submits the picks: it adds no exit of its own.
    expect(blockScreenExits(content)).toEqual(["quiet", "else", "skip"]);
    expect(blockScreenExitTaken(content, { kind: ["introvert"] })).toBe("quiet");
    expect(blockScreenExitTaken(content, { kind: ["extrovert"] })).toBe("else");
    expect(blockScreenExitTaken(content, { kind: [] })).toBeUndefined();
  });
});

// Keep the exported type in use so a rename shows up here.
const typed: BlockScreenNode | undefined = undefined;
void typed;

describe("variant checks on a broken base", () => {
  it("report the base's problems once, not again per variant", () => {
    const broken = {
      blocks: [
        { type: "heading", id: "same", text: "One" },
        { type: "heading", id: "same", text: "Two" },
      ],
    };
    const issues = (variants?: unknown[]) => {
      const result = BlockScreenNodeSchema.safeParse({
        template: "blocks",
        content: broken,
        ...(variants ? { variants } : {}),
      });
      return result.success ? [] : result.error.issues;
    };
    const withVariants = issues([
      { id: "a", content: { screen: { background: "dark" } } },
      { id: "b", content: { screen: { background: "surface" } } },
    ]);
    expect(withVariants.length).toBeGreaterThan(0);
    expect(withVariants).toEqual(issues());
  });
});

describe("variant checks on a broken base, still", () => {
  const broken = {
    blocks: [
      { type: "heading", id: "same", text: "One" },
      { type: "heading", id: "same", text: "Two" },
    ],
  };
  const paths = (variants: unknown[]) => {
    const result = BlockScreenNodeSchema.safeParse({
      template: "blocks",
      content: broken,
      variants,
    });
    return result.success ? [] : result.error.issues.map((i) => i.path);
  };

  it("still names unknown blocks and fields the block can't change", () => {
    expect(paths([{ id: "v", content: { blocks: { nope: { text: "Hi" } } } }])).toContainEqual([
      "variants",
      0,
      "content",
      "blocks",
      "nope",
    ]);
    expect(paths([{ id: "v", content: { blocks: { same: { label: "Hi" } } } }])).toContainEqual([
      "variants",
      0,
      "content",
      "blocks",
      "same",
      "label",
    ]);
  });

  it("doesn't throw on a base that isn't a screen at all", () => {
    const run = () =>
      BlockScreenNodeSchema.safeParse({
        template: "blocks",
        content: { blocks: [{ type: "row", id: "r", blocks: "not a list" }] },
        variants: [{ id: "v", content: { blocks: { r: { text: "Hi" } } } }],
      });
    expect(run).not.toThrow();
    expect(run().success).toBe(false);
  });
});

describe("blockScreenTitle", () => {
  it("is the first heading's text, nested ones too, without its bold and accent marks", () => {
    expect(blockScreenTitle(node(COPY_SCREEN).content)).toBe("Hello");
    const nested = {
      blocks: [
        { type: "text", id: "chip", text: "3-minute quiz" },
        {
          type: "stack",
          id: "top",
          blocks: [{ type: "heading", id: "t", text: "You’re **smarter** *than you sound.*" }],
        },
      ],
    };
    expect(blockScreenTitle(node(nested).content)).toBe("You’re smarter than you sound.");
  });

  it("is nothing for a screen without a heading", () => {
    const plain = node({ blocks: [{ type: "text", id: "a", text: "Hi" }] });
    expect(blockScreenTitle(plain.content)).toBeUndefined();
  });
});
