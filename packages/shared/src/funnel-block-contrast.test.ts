import { describe, expect, it } from "vitest";
import { blockContrastIssues } from "./funnel-block-contrast.js";
import type { FunnelBlock } from "./funnel-blocks.js";
import type { FunnelDefinitionV2 } from "./funnel-graph.js";
import { DEFAULT_FUNNEL_THEME, type FunnelTheme } from "./funnel-theme.js";

const next = { type: "button", id: "go", label: "Continue", action: { type: "next" } } as const;

/** A one-screen funnel ("intro") with these blocks, on `background`, plus any variants. */
function funnel(
  blocks: FunnelBlock[],
  extra: { background?: string; variants?: unknown[]; theme?: FunnelTheme } = {},
): FunnelDefinitionV2 {
  return {
    version: 2,
    start: "intro",
    nodes: {
      intro: {
        template: "blocks",
        content: {
          blocks: [...blocks, next],
          ...(extra.background ? { background: extra.background } : {}),
        },
        ...(extra.variants ? { variants: extra.variants } : {}),
      },
    },
    edges: [],
    ...(extra.theme ? { theme: extra.theme } : {}),
  } as unknown as FunnelDefinitionV2;
}

describe("blockContrastIssues", () => {
  it("passes readable text on the default theme", () => {
    const def = funnel([
      { type: "heading", id: "title", text: "Speak *up*" },
      { type: "text", id: "note", text: "Small print", style: "small", color: "mutedText" },
    ]);
    expect(blockContrastIssues(def)).toEqual([]);
  });

  it("refuses a heading colour that doesn't read on a dark screen, at the colour's path", () => {
    const def = funnel([{ type: "heading", id: "title", text: "Hi", color: "text" }], {
      background: "dark",
    });
    const issues = blockContrastIssues(def);
    expect(issues).toHaveLength(1);
    expect(issues[0]?.path).toEqual(["nodes", "intro", "content", "blocks", 0, "color"]);
    expect(issues[0]?.message).toMatch(/"text" on "dark"/);
    expect(issues[0]?.message).toMatch(/\d+\.\d\d:1/);
  });

  it("reads text inside a stack against the stack's background, not the screen's", () => {
    const onCard = funnel(
      [
        {
          type: "stack",
          id: "card",
          background: "surface",
          blocks: [{ type: "text", id: "line", text: "Readable", color: "text" }],
        },
      ],
      { background: "dark" },
    );
    expect(blockContrastIssues(onCard)).toEqual([]);

    const darkCard = funnel([
      {
        type: "stack",
        id: "card",
        background: "dark",
        blocks: [{ type: "text", id: "line", text: "Unreadable", color: "text" }],
      },
    ]);
    expect(blockContrastIssues(darkCard).map((issue) => issue.path)).toEqual([
      ["nodes", "intro", "content", "blocks", 0, "blocks", 0, "color"],
    ]);
  });

  it("checks the tone a block takes when it sets no colour", () => {
    // Default text tone on a dark card is darkText, so it reads; *accent* words are darkAccent.
    const def = funnel([
      {
        type: "stack",
        id: "card",
        background: "dark",
        blocks: [{ type: "heading", id: "title", text: "Speak *up*" }],
      },
    ]);
    expect(blockContrastIssues(def)).toEqual([]);

    // On an accent card text takes primaryText; with a pale primary that colour is dark, and
    // dark on the (dark) accent doesn't read. The theme's own pairs still pass.
    const pale: FunnelTheme = {
      ...DEFAULT_FUNNEL_THEME,
      colors: { ...DEFAULT_FUNNEL_THEME.colors, primary: "#C7D2FE", primaryText: "#18181B" },
    };
    const onAccent = funnel(
      [
        {
          type: "stack",
          id: "card",
          background: "accent",
          blocks: [{ type: "text", id: "line", text: "Small", style: "small" }],
        },
      ],
      { theme: pale },
    );
    const issues = blockContrastIssues(onAccent);
    expect(issues.map((issue) => issue.path)).toEqual([
      ["nodes", "intro", "content", "blocks", 0, "blocks", 0, "color"],
    ]);
    expect(issues[0]?.message).toMatch(/"primaryText" on "accent"/);
  });

  it("catches a variant whose colour override drops the contrast, at the variant's path", () => {
    const def = funnel([{ type: "heading", id: "title", text: "Hi", color: "text" }], {
      variants: [
        { id: "a", default: true, content: {} },
        { id: "b", content: { blocks: { title: { color: "border" } } } },
      ],
    });
    const issues = blockContrastIssues(def);
    expect(issues.map((issue) => issue.path)).toEqual([
      ["nodes", "intro", "variants", 1, "content", "blocks", "title", "color"],
    ]);
    expect(issues[0]?.message).toMatch(/"border" on "background"/);
  });

  it("catches a variant whose screen background drops the contrast", () => {
    const def = funnel([{ type: "heading", id: "title", text: "Hi", color: "text" }], {
      variants: [{ id: "b", default: true, content: { screen: { background: "dark" } } }],
    });
    expect(blockContrastIssues(def).map((issue) => issue.path)).toEqual([
      ["nodes", "intro", "variants", 0, "content", "screen", "background"],
    ]);
  });

  it("doesn't repeat a base problem for each variant", () => {
    const def = funnel([{ type: "heading", id: "title", text: "Hi", color: "border" }], {
      variants: [{ id: "b", default: true, content: { blocks: { title: { text: "Hello" } } } }],
    });
    expect(blockContrastIssues(def).map((issue) => issue.path)).toEqual([
      ["nodes", "intro", "content", "blocks", 0, "color"],
    ]);
  });

  it("uses the definition's theme", () => {
    const blocks: FunnelBlock[] = [{ type: "heading", id: "title", text: "Hi", color: "primary" }];
    expect(blockContrastIssues(funnel(blocks))).toEqual([]);
    // A pale primary still passes the theme's own pairs (primaryText is dark here), but a
    // heading in that colour on the light background doesn't read.
    const pale: FunnelTheme = {
      ...DEFAULT_FUNNEL_THEME,
      colors: { ...DEFAULT_FUNNEL_THEME.colors, primary: "#C7D2FE", primaryText: "#18181B" },
    };
    expect(blockContrastIssues(funnel(blocks, { theme: pale })).map((i) => i.path)).toEqual([
      ["nodes", "intro", "content", "blocks", 0, "color"],
    ]);
  });

  it("checks a ghost button's label against what it sits on", () => {
    const pale: FunnelTheme = {
      ...DEFAULT_FUNNEL_THEME,
      colors: { ...DEFAULT_FUNNEL_THEME.colors, primary: "#C7D2FE", primaryText: "#18181B" },
    };
    const def = funnel(
      [
        {
          type: "stack",
          id: "card",
          background: "primary",
          blocks: [
            {
              type: "button",
              id: "skip",
              label: "Skip",
              variant: "ghost",
              action: { type: "next" },
            },
          ],
        },
      ],
      { theme: pale },
    );
    // The ghost label takes the card's accent tone (primaryText on a primary card): it reads.
    expect(blockContrastIssues(def)).toEqual([]);
  });

  describe("text that takes its colour from what it sits on", () => {
    // A pale primary makes primaryText dark, and dark on the (dark) accent card doesn't read,
    // while the theme's own pairs still pass: any tone-coloured text on that card is an issue.
    const pale: FunnelTheme = {
      ...DEFAULT_FUNNEL_THEME,
      colors: { ...DEFAULT_FUNNEL_THEME.colors, primary: "#C7D2FE", primaryText: "#18181B" },
    };
    const onAccentCard = (block: FunnelBlock) =>
      blockContrastIssues(
        funnel([{ type: "stack", id: "card", background: "accent", blocks: [block] }], {
          theme: pale,
        }),
      );
    const at = (...rest: (string | number)[]) => [
      "nodes",
      "intro",
      "content",
      "blocks",
      0,
      "blocks",
      0,
      ...rest,
    ];

    it("checks an input's label", () => {
      const issues = onAccentCard({ type: "input", id: "mail", kind: "email", label: "Email" });
      expect(issues.map((issue) => issue.path)).toContainEqual(at("label"));
      expect(issues.find((i) => i.path.at(-1) === "label")?.message).toMatch(/^Input label/);
    });

    it("checks the date pick's label on an options block", () => {
      const issues = onAccentCard({
        type: "options",
        id: "when",
        mode: "single",
        question: { key: "when" },
        options: [
          { id: "now", label: "Now", value: "now" },
          { id: "later", label: "Pick a date", value: "later", pickDate: true },
        ],
      } as FunnelBlock);
      expect(issues.map((issue) => issue.path)).toEqual([at("options", 1, "label")]);
    });

    it("checks an email input's error text in the error colour of what it sits on", () => {
      // The error colour is danger on light backgrounds; a pale danger doesn't read there.
      const paleDanger: FunnelTheme = {
        ...DEFAULT_FUNNEL_THEME,
        colors: { ...DEFAULT_FUNNEL_THEME.colors, danger: "#FCA5A5" },
      };
      const email = { type: "input", id: "mail", kind: "email" } as const;
      const issues = blockContrastIssues(funnel([email], { theme: paleDanger }));
      expect(issues.map((issue) => issue.path)).toEqual([
        ["nodes", "intro", "content", "blocks", 0, "kind"],
      ]);
      expect(issues[0]?.message).toMatch(/^Error text "danger" on "background"/);
      // A text input shows no error, so there is nothing to read.
      const text = {
        type: "input",
        id: "name",
        kind: "text",
        question: { key: "name" },
        maxLength: 40,
      } as const;
      expect(blockContrastIssues(funnel([text], { theme: paleDanger }))).toEqual([]);
    });

    it("reads an email error on a dark screen in the dark tone, so the default theme passes", () => {
      const email = { type: "input", id: "mail", kind: "email", label: "Email" } as const;
      expect(blockContrastIssues(funnel([email], { background: "dark" }))).toEqual([]);
    });

    it("checks a chart's axis labels and caption", () => {
      const issues = onAccentCard({
        type: "chart",
        id: "growth",
        kind: "growth",
        startLabel: "Now",
        endLabel: "Later",
        axisLabels: ["Week 1", "Week 4"],
        caption: "Most people improve",
      });
      expect(issues.map((issue) => issue.path)).toEqual([at("axisLabels"), at("caption")]);
    });

    it("checks a progress block's items, done and to come, and the ring's percentage", () => {
      const items = { id: "load", items: ["Reading"], durationMs: 3000 } as const;
      expect(
        onAccentCard({ type: "progress", style: "bar", ...items }).map((i) => i.message),
      ).toEqual([
        expect.stringMatching(/^Progress items to come "primaryText"/),
        expect.stringMatching(/^Progress items done "primaryText"/),
      ]);
      expect(
        onAccentCard({ type: "progress", style: "ring", ...items }).map((i) => i.path),
      ).toContainEqual(at("style"));
    });
  });

  it("ignores template screens", () => {
    const def = {
      version: 2,
      start: "a",
      nodes: { a: { template: "statement", content: { title: "Hi" } } },
      edges: [],
    } as unknown as FunnelDefinitionV2;
    expect(blockContrastIssues(def)).toEqual([]);
  });
});
