import { describe, expect, it } from "vitest";
import {
  BlockScreenNodeSchema,
  blockScreenExits,
  blockScreenExitTaken,
  blockScreenQuestions,
  blockVariantContent,
  type BlockScreenNode,
} from "./funnel-block-screen.js";
import type { FunnelBlock } from "./funnel-blocks.js";

/**
 * Four Unmuted v1 screens written as block screens, to show the block model covers them. Copy is
 * taken verbatim from apps/funnel/src/funnels/v1/content.ts (which stays as it is: these are
 * fixtures, not the live funnel). Image paths drop v1's `?v=` cache-buster, which site paths
 * don't take.
 */

// v1 stores it as `q_write_vs_talk`; funnel question keys are `[a-z0-9-]`, so this uses the key the
// v2 Unmuted definition (funnel-unmuted.ts) already gives the same question.
const Q_WRITE_KEY = "write-vs-talk";

/** Screen "q_write": an "Is this you?" quote and yes/no rows; "That’s me" opens a drawer. */
const Q_WRITE = {
  template: "blocks",
  section: "How you sound",
  content: {
    blocks: [
      { type: "text", id: "is-you", text: "Is this you?", style: "label", color: "mutedText" },
      {
        type: "text",
        id: "statement",
        text: "I sound smarter when I write than when I talk.",
        style: "quote",
      },
      {
        type: "options",
        id: "answer",
        mode: "single",
        layout: "yesno",
        autoAdvance: true,
        question: { key: Q_WRITE_KEY },
        margin: { top: "auto" },
        options: [
          {
            id: "me",
            value: "me",
            label: "That’s me",
            icon: "check",
            reaction: {
              heading: "You’re not alone.",
              body: "7 in 10 people say this. It’s a speaking skill, and it can be trained.",
            },
          },
          { id: "sometimes", value: "sometimes", label: "Sometimes", icon: "minus" },
          { id: "no", value: "no", label: "Not really", icon: "close" },
        ],
      },
    ],
  },
};

/** Screen "personality": three art cards; the pick routes to its own message. */
const PERSONALITY = {
  template: "blocks",
  section: "Profile",
  content: {
    blocks: [
      { type: "heading", id: "title", text: "How would you describe yourself?", level: 1 },
      {
        type: "options",
        id: "kind",
        mode: "single",
        layout: "list",
        imageStyle: "art",
        autoAdvance: true,
        routeByAnswer: true,
        question: { key: "personality" },
        options: [
          {
            id: "extrovert",
            value: "extrovert",
            label: "Extrovert",
            image: { src: "/img/options/kind/extrovert.webp", alt: "" },
          },
          {
            id: "introvert",
            value: "introvert",
            label: "Introvert",
            image: { src: "/img/options/kind/introvert.webp", alt: "" },
          },
          {
            id: "both",
            value: "both",
            label: "A bit of both",
            image: { src: "/img/options/kind/ambivert.webp", alt: "" },
          },
        ],
      },
    ],
  },
};

const FIT_COPY = {
  extrovert: {
    title: "People give you energy. Let’s aim it.",
    body: "Extroverts think out loud. We’ll train your pace, pauses and how you land a point, so that energy comes across as confidence.",
  },
  introvert: {
    title: "Many great speakers are introverts.",
    body: "You think before you speak, and that’s a strength. We’ll build a calm, prepared delivery that doesn’t drain you.",
  },
  both: {
    title: "Welcome to the ambivert team!",
    body: "Outgoing in some rooms, reserved in others. We’ll shape your training around both sides of you.",
  },
};
const fitVariant = (id: keyof typeof FIT_COPY) => ({
  id,
  content: {
    blocks: { title: { text: FIT_COPY[id].title }, body: { text: FIT_COPY[id].body } },
  },
});

/**
 * Screen "personality_fit": navy, a silent looping video, then a title and line for the answer.
 * The base shows "A bit of both" (v1's fallback), so the default variation changes nothing.
 */
const PERSONALITY_FIT = {
  template: "blocks",
  section: "Profile",
  content: {
    background: "dark",
    blocks: [
      { type: "video", id: "clip", src: "/video/personality.mp4", alt: "" },
      {
        type: "heading",
        id: "title",
        text: FIT_COPY.both.title,
        color: "darkText",
        margin: { top: 24 },
      },
      { type: "text", id: "body", text: FIT_COPY.both.body, color: "darkMutedText" },
      {
        type: "button",
        id: "continue",
        label: "Continue",
        action: { type: "next" },
        margin: { top: "auto" },
      },
    ],
  },
  variants: [
    fitVariant("extrovert"),
    fitVariant("introvert"),
    fitVariant("both"),
    { id: "default", default: true, content: {} },
  ],
};

/** Screen "email": the lead email, a privacy line with a lock, the button pinned to the bottom. */
const EMAIL = {
  template: "blocks",
  section: "Your plan",
  content: {
    blocks: [
      {
        type: "heading",
        id: "title",
        text: "Enter your email to receive your personal *Unmuted plan*",
        level: 1,
      },
      {
        type: "input",
        id: "email",
        kind: "email",
        label: "Email",
        placeholder: "you@example.com",
        required: true,
      },
      {
        type: "text",
        id: "privacy",
        text: "We respect your privacy and protect your data",
        style: "small",
        color: "mutedText",
        icon: "lock",
      },
      {
        type: "text",
        id: "bonus",
        text: "Make sure your email is valid – don’t miss your *BONUS!*",
        style: "small",
      },
      {
        type: "button",
        id: "submit",
        label: "Show my plan",
        variant: "primary",
        action: { type: "next" },
        margin: { top: "auto" },
      },
      {
        type: "text",
        id: "no-spam",
        text: "We’ll only use it to save your plan. No spam.",
        style: "small",
        color: "mutedText",
        align: "center",
      },
    ],
  },
};

const parse = (raw: unknown): BlockScreenNode => {
  const result = BlockScreenNodeSchema.safeParse(raw);
  if (!result.success) {
    throw new Error(result.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("\n"));
  }
  return result.data;
};

describe("Unmuted v1 screens as block screens", () => {
  it.each([
    ["q_write", Q_WRITE],
    ["personality", PERSONALITY],
    ["personality_fit", PERSONALITY_FIT],
    ["email", EMAIL],
  ])("%s parses", (_, raw) => {
    expect(() => parse(raw)).not.toThrow();
  });

  it("q_write asks write-vs-talk with me / sometimes / no and leaves by next", () => {
    const node = parse(Q_WRITE);
    expect(blockScreenQuestions("q_write", node)).toEqual([
      expect.objectContaining({
        question: { key: Q_WRITE_KEY },
        kind: "single",
        values: ["me", "sometimes", "no"],
      }),
    ]);
    expect(blockScreenExits(node.content)).toEqual(["next"]);
  });

  it("personality routes each answer to the matching personality_fit variation", () => {
    const personality = parse(PERSONALITY);
    const fit = parse(PERSONALITY_FIT);
    // The graph wires each exit to personality_fit with the variation of the same name.
    const edges = blockScreenExits(personality.content).map((exit) => ({
      from: "personality",
      exit,
      to: "personality_fit",
      variant: exit,
    }));
    const variantIds = new Set(fit.variants?.map((variant) => variant.id));
    expect(edges.map((edge) => edge.variant).every((id) => variantIds.has(id))).toBe(true);

    for (const answer of ["extrovert", "introvert", "both"] as const) {
      const exit = blockScreenExitTaken(personality.content, { personality: answer });
      const edge = edges.find((e) => e.exit === exit);
      const shown = blockVariantContent(fit, edge?.variant);
      expect(shown.blocks[1]).toMatchObject({ type: "heading", text: FIT_COPY[answer].title });
      expect(shown.blocks[2]).toMatchObject({ type: "text", text: FIT_COPY[answer].body });
    }
  });

  it("personality_fit's variations change only copy", () => {
    const fit = parse(PERSONALITY_FIT);
    const exits = blockScreenExits(fit.content);
    for (const variant of fit.variants ?? []) {
      const content = blockVariantContent(fit, variant.id);
      expect(blockScreenExits(content)).toEqual(exits);
      expect(blockScreenQuestions("personality_fit", { content })).toEqual([]);
      expect(content.blocks.map((block) => [block.type, block.id])).toEqual(
        fit.content.blocks.map((block) => [block.type, block.id]),
      );
      expect(content.background).toBe("dark");
    }
  });

  it("email asks no question and pins its button with an auto top margin", () => {
    const node = parse(EMAIL);
    expect(blockScreenQuestions("email", node)).toEqual([]);
    const submit = node.content.blocks.find(
      (block): block is Extract<FunnelBlock, { type: "button" }> => block.type === "button",
    );
    expect(submit?.margin?.top).toBe("auto");
    expect(node.content.blocks.find((block) => block.id === "privacy")).toMatchObject({
      icon: "lock",
    });
  });
});
