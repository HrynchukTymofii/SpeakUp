import { describe, expect, it } from "vitest";
import {
  BLOCKS_MAX,
  BlockScreenContentSchema,
  FunnelBlockSchema,
  GAP_PX_MAX,
  MARGIN_PX_MAX,
  PADDING_PX_MAX,
  ROW_MAX_DEPTH,
  ROW_MAX_ITEMS,
  SCREEN_QUESTIONS_MAX,
  STACK_MAX_ITEMS,
  TEXT_INPUT_MAX_LENGTH,
  type FunnelBlock,
} from "./funnel-blocks.js";

const heading = (id: string, extra: object = {}): FunnelBlock =>
  ({ type: "heading", id, text: "Hello", ...extra }) as FunnelBlock;
const nextButton = (id = "go"): FunnelBlock => ({
  type: "button",
  id,
  label: "Continue",
  action: { type: "next" },
});
const choice = (id: string, extra: object = {}): FunnelBlock =>
  ({
    type: "options",
    id,
    mode: "single",
    question: { key: `q-${id}` },
    options: [
      { id: `${id}-a`, value: "a", label: "A" },
      { id: `${id}-b`, value: "b", label: "B" },
    ],
    ...extra,
  }) as FunnelBlock;

const screen = (blocks: unknown[], extra: object = {}) =>
  BlockScreenContentSchema.safeParse({ blocks, ...extra });
const issuesOf = (result: ReturnType<typeof screen>) =>
  result.success ? [] : result.error.issues.map((i) => ({ path: i.path, message: i.message }));
const paths = (result: ReturnType<typeof screen>) => issuesOf(result).map((i) => i.path);

/** One of every block type, as a column screen. */
const EVERY_BLOCK: unknown[] = [
  { type: "heading", id: "h", text: "Find your *voice*", level: 1, size: "2xl", weight: "bold" },
  {
    type: "text",
    id: "t",
    text: "Read the [terms](/legal/terms) **first**",
    style: "small",
    color: "mutedText",
    align: "center",
    icon: "lock",
  },
  {
    type: "image",
    id: "img",
    image: { src: "/img/hero.webp", alt: "" },
    shape: "round",
    fit: "cover",
    maxWidth: "lg",
  },
  { type: "video", id: "vid", src: "/video/clip.mp4", poster: "/img/clip.webp", alt: "" },
  {
    type: "options",
    id: "opts",
    mode: "multi",
    question: { key: "pains" },
    options: [
      { id: "fast", value: "fast", label: "Too fast", icon: "clock" },
      { id: "quiet", value: "quiet", label: "Too quiet" },
    ],
    layout: "chips",
    max: 2,
  },
  {
    type: "input",
    id: "name",
    kind: "text",
    question: { key: "first-name" },
    maxLength: 32,
    label: "Your name",
  },
  { type: "input", id: "mail", kind: "email", label: "Email", placeholder: "you@example.com" },
  {
    type: "chart",
    id: "chart",
    kind: "growth",
    startLabel: "Now",
    endLabel: "Goal",
    axisLabels: ["Today", "{{date}}"],
    caption: "Based on 10 minutes a day.",
  },
  {
    type: "progress",
    id: "prog",
    style: "ring",
    items: ["Reading answers", "Building plan"],
    durationMs: 4000,
    advanceWhenDone: true,
  },
  { type: "spacer", id: "sp", height: "auto" },
  {
    type: "row",
    id: "row",
    gap: 8,
    align: "center",
    justify: "between",
    blocks: [
      {
        type: "stack",
        id: "card",
        background: "surface",
        border: true,
        radius: "lg",
        padding: { top: 16, right: 16, bottom: 16, left: 16 },
        blocks: [{ type: "text", id: "card-t", text: "In a card" }],
      },
    ],
  },
  { type: "custom", id: "cb", component: "consent_banner", props: { termsHref: "/terms" } },
  {
    type: "button",
    id: "submit",
    label: "Show my plan",
    variant: "primary",
    icon: "arrow-right",
    action: { type: "next" },
    margin: { top: "auto" },
  },
];

describe("block screens", () => {
  it("accept every block type in a column screen", () => {
    const result = screen(EVERY_BLOCK, { width: "column", background: "background" });
    expect(issuesOf(result)).toEqual([]);
  });

  it("accept a full-width screen with a background image and chrome", () => {
    const result = screen([heading("h")], {
      width: "full",
      background: "dark",
      backgroundImage: { src: "/img/bg.webp", alt: "" },
      chrome: { header: false, back: true },
    });
    expect(issuesOf(result)).toEqual([]);
  });

  it("refuse an empty screen and unknown screen keys", () => {
    expect(screen([]).success).toBe(false);
    expect(screen([heading("h")], { style: "color: red" }).success).toBe(false);
  });
});

describe("spacing", () => {
  it("takes margins in px or auto, padding and gap in px only", () => {
    expect(
      FunnelBlockSchema.safeParse(
        heading("h", { margin: { top: "auto", bottom: MARGIN_PX_MAX, left: 0 } }),
      ).success,
    ).toBe(true);
    expect(FunnelBlockSchema.safeParse(heading("h", { padding: { top: "auto" } })).success).toBe(
      false,
    );
    expect(
      FunnelBlockSchema.safeParse({ type: "row", id: "r", gap: "auto", blocks: [heading("a")] })
        .success,
    ).toBe(false);
  });

  it.each([
    ["margin", { margin: { top: MARGIN_PX_MAX } }, { margin: { top: MARGIN_PX_MAX + 1 } }],
    ["padding", { padding: { left: PADDING_PX_MAX } }, { padding: { left: PADDING_PX_MAX + 1 } }],
  ])("checks %s at its max and one over", (_, ok, over) => {
    expect(FunnelBlockSchema.safeParse(heading("h", ok)).success).toBe(true);
    expect(FunnelBlockSchema.safeParse(heading("h", over)).success).toBe(false);
  });

  it("checks gap at its max and one over", () => {
    const row = (gap: number) => ({ type: "row", id: "r", gap, blocks: [heading("a")] });
    expect(FunnelBlockSchema.safeParse(row(GAP_PX_MAX)).success).toBe(true);
    expect(FunnelBlockSchema.safeParse(row(GAP_PX_MAX + 1)).success).toBe(false);
  });

  it.each([[-1], [1.5], ["12px"], ["1rem"]])("refuses the length %s", (value) => {
    expect(FunnelBlockSchema.safeParse(heading("h", { margin: { top: value } })).success).toBe(
      false,
    );
  });

  it("checks spacer height in px or auto", () => {
    const spacer = (height: unknown) =>
      FunnelBlockSchema.safeParse({ type: "spacer", id: "s", height });
    expect(spacer(MARGIN_PX_MAX).success).toBe(true);
    expect(spacer(MARGIN_PX_MAX + 1).success).toBe(false);
    expect(spacer("auto").success).toBe(true);
  });
});

describe("looks are tokens", () => {
  it.each([
    ["style", { style: { color: "red" } }],
    ["className", { className: "text-red-500" }],
    ["a hex colour", { color: "#FF0000" }],
    ["a CSS size", { size: "18px" }],
    ["a font", { font: "Comic Sans" }],
  ])("refuse %s", (_, extra) => {
    expect(FunnelBlockSchema.safeParse(heading("h", extra)).success).toBe(false);
  });

  it("refuse an icon outside the list", () => {
    expect(
      FunnelBlockSchema.safeParse({ type: "text", id: "t", text: "Hi", icon: "rocket" }).success,
    ).toBe(false);
  });

  it("refuse a heading over 300 characters and links in a heading", () => {
    expect(FunnelBlockSchema.safeParse(heading("h", { text: "a".repeat(300) })).success).toBe(true);
    expect(FunnelBlockSchema.safeParse(heading("h", { text: "a".repeat(301) })).success).toBe(
      false,
    );
    expect(FunnelBlockSchema.safeParse(heading("h", { text: "[x](/a)" })).success).toBe(false);
  });
});

describe("links", () => {
  it.each([
    "https://evil.example",
    "//evil.example",
    // Browsers read a backslash as a slash: this is //evil.example.
    "/\\evil.example",
    "javascript:alert(1)",
    "mailto:a@b.c",
    "terms",
  ])("refuse %s", (href) => {
    expect(
      FunnelBlockSchema.safeParse({
        type: "button",
        id: "b",
        label: "Go",
        action: { type: "link", href },
      }).success,
    ).toBe(false);
    expect(
      FunnelBlockSchema.safeParse({ type: "text", id: "t", text: `See [this](${href})` }).success,
    ).toBe(false);
  });

  it("accept a path on this site", () => {
    expect(
      FunnelBlockSchema.safeParse({
        type: "button",
        id: "b",
        label: "Terms",
        action: { type: "link", href: "/legal/terms#refunds" },
      }).success,
    ).toBe(true);
    expect(
      FunnelBlockSchema.safeParse({ type: "text", id: "t", text: "Read the [Terms](/legal/terms)" })
        .success,
    ).toBe(true);
  });
});

describe("limits", () => {
  const leaves = (n: number, prefix = "b") =>
    Array.from({ length: n }, (_, i) => heading(`${prefix}${i}`));

  it(`allows ${BLOCKS_MAX} blocks counted with nested ones, refuses one more`, () => {
    // A row of 5 counts as 6 blocks (the row and its items).
    const row = (id: string) => ({ type: "row", id, blocks: leaves(5, `${id}-`) });
    const atMax = [row("r1"), row("r2"), row("r3"), row("r4"), row("r5"), row("r6"), ...leaves(4)];
    expect(issuesOf(screen(atMax))).toEqual([]);
    const over = screen([...atMax, heading("extra")]);
    expect(over.success).toBe(false);
    expect(issuesOf(over)[0]?.message).toContain(String(BLOCKS_MAX));
  });

  it(`allows ${ROW_MAX_ITEMS} items in a row and ${STACK_MAX_ITEMS} in a stack`, () => {
    const parse = (type: string, n: number) =>
      FunnelBlockSchema.safeParse({ type, id: "c", blocks: leaves(n) }).success;
    expect(parse("row", ROW_MAX_ITEMS)).toBe(true);
    expect(parse("row", ROW_MAX_ITEMS + 1)).toBe(false);
    expect(parse("stack", STACK_MAX_ITEMS)).toBe(true);
    expect(parse("stack", STACK_MAX_ITEMS + 1)).toBe(false);
  });

  it(`nests containers ${ROW_MAX_DEPTH} deep, not deeper`, () => {
    const nest = (depth: number): unknown =>
      depth === 0
        ? heading("leaf")
        : { type: depth % 2 ? "row" : "stack", id: `c${depth}`, blocks: [nest(depth - 1)] };
    expect(issuesOf(screen([nest(ROW_MAX_DEPTH)]))).toEqual([]);
    const tooDeep = screen([nest(ROW_MAX_DEPTH + 1)]);
    expect(tooDeep.success).toBe(false);
    expect(issuesOf(tooDeep)).toContainEqual({
      path: ["blocks", 0, "blocks", 0, "blocks", 0, "type"],
      message: `Rows and cards nest at most ${ROW_MAX_DEPTH} deep`,
    });
  });

  it("refuses very deep nesting without overflowing the stack", () => {
    let nested: unknown = heading("leaf");
    for (let depth = 1; depth <= 5000; depth += 1) {
      nested = { type: "row", id: `r${depth}`, blocks: [nested] };
    }
    const run = () => screen([nested]);
    expect(run).not.toThrow();
    expect(run().success).toBe(false);
  });

  it(`allows ${SCREEN_QUESTIONS_MAX} questions on a screen, not more`, () => {
    const questions = (n: number) => Array.from({ length: n }, (_, i) => choice(`c${i}`));
    expect(issuesOf(screen([...questions(SCREEN_QUESTIONS_MAX), nextButton()]))).toEqual([]);
    expect(screen([...questions(SCREEN_QUESTIONS_MAX + 1), nextButton()]).success).toBe(false);
  });

  it(`takes text answers up to ${TEXT_INPUT_MAX_LENGTH} characters`, () => {
    const input = (maxLength: number) =>
      FunnelBlockSchema.safeParse({
        type: "input",
        id: "i",
        kind: "text",
        question: { key: "k" },
        maxLength,
      }).success;
    expect(input(TEXT_INPUT_MAX_LENGTH)).toBe(true);
    expect(input(TEXT_INPUT_MAX_LENGTH + 1)).toBe(false);
  });

  it("checks progress duration and items", () => {
    const progress = (durationMs: number, n: number) =>
      FunnelBlockSchema.safeParse({
        type: "progress",
        id: "p",
        style: "bar",
        durationMs,
        items: Array.from({ length: n }, (_, i) => `Step ${i}`),
      }).success;
    expect(progress(1000, 1)).toBe(true);
    expect(progress(20_000, 5)).toBe(true);
    expect(progress(999, 1)).toBe(false);
    expect(progress(20_001, 1)).toBe(false);
    expect(progress(1000, 6)).toBe(false);
    expect(progress(1000, 0)).toBe(false);
  });
});

describe("inputs", () => {
  it("a text input needs a question and a max length; an email input has no question", () => {
    const parse = (input: object) =>
      FunnelBlockSchema.safeParse({ type: "input", id: "i", ...input }).success;
    expect(parse({ kind: "text", maxLength: 10 })).toBe(false);
    expect(parse({ kind: "text", question: { key: "k" } })).toBe(false);
    expect(parse({ kind: "email", question: { key: "k" } })).toBe(false);
    expect(parse({ kind: "email", maxLength: 10 })).toBe(false);
    expect(parse({ kind: "email" })).toBe(true);
  });
});

describe("options", () => {
  it("keep single-only and multi-only settings on their mode", () => {
    const parse = (block: FunnelBlock) => FunnelBlockSchema.safeParse(block);
    expect(parse(choice("c", { autoAdvance: true, routeByAnswer: true })).success).toBe(true);
    expect(parse(choice("c", { max: 1 })).success).toBe(false);
    expect(parse(choice("c", { route: { rules: [{ exit: "x", when: ["c-a"] }] } })).success).toBe(
      false,
    );
    const multi = { mode: "multi" };
    expect(parse(choice("c", { ...multi, max: 2 })).success).toBe(true);
    expect(parse(choice("c", { ...multi, max: 3 })).success).toBe(false);
    expect(parse(choice("c", { ...multi, autoAdvance: true })).success).toBe(false);
    expect(parse(choice("c", { ...multi, routeByAnswer: true })).success).toBe(false);
    expect(parse(choice("c", { ...multi, layout: "yesno" })).success).toBe(false);
    expect(
      parse(choice("c", { ...multi, route: { rules: [{ exit: "x", when: ["c-a"] }] } })).success,
    ).toBe(true);
    expect(
      parse(choice("c", { ...multi, route: { rules: [{ exit: "x", when: ["nope"] }] } })).success,
    ).toBe(false);
    expect(
      parse(choice("c", { ...multi, route: { rules: [{ exit: "else", when: ["c-a"] }] } })).success,
    ).toBe(false);
  });

  it("take columns only on a grid, 1 to 3", () => {
    const parse = (extra: object) => FunnelBlockSchema.safeParse(choice("c", extra)).success;
    expect(parse({ layout: "grid", columns: 3 })).toBe(true);
    expect(parse({ layout: "grid", columns: 4 })).toBe(false);
    expect(parse({ layout: "list", columns: 2 })).toBe(false);
  });

  it("refuse duplicate option ids and values within a block", () => {
    const options = [
      { id: "a", value: "a", label: "A" },
      { id: "a", value: "b", label: "B" },
    ];
    expect(FunnelBlockSchema.safeParse(choice("c", { options })).success).toBe(false);
  });
});

describe("screen rules", () => {
  it("refuse duplicate block ids, also nested", () => {
    const result = screen([heading("x"), { type: "stack", id: "s", blocks: [heading("x")] }]);
    expect(paths(result)).toContainEqual(["blocks", 1, "blocks", 0, "id"]);
  });

  it("refuse an option id used by two blocks", () => {
    const result = screen([
      choice("a"),
      choice("b", { options: [{ id: "a-a", value: "z", label: "Z" }] }),
    ]);
    expect(paths(result)).toContainEqual(["blocks", 1, "options", 0, "id"]);
  });

  it("refuse a question key asked twice", () => {
    const result = screen([choice("a"), choice("b", { question: { key: "q-a" } })]);
    expect(paths(result)).toContainEqual(["blocks", 1, "question", "key"]);
  });

  it("refuse two routing options blocks", () => {
    const result = screen([
      choice("a", { routeByAnswer: true }),
      choice("b", { routeByAnswer: true }),
    ]);
    expect(paths(result)).toContainEqual(["blocks", 1]);
  });

  it("let a next button submit a routing options block", () => {
    expect(issuesOf(screen([choice("a", { routeByAnswer: true }), nextButton()]))).toEqual([]);
    expect(issuesOf(screen([choice("a"), nextButton()]))).toEqual([]);
  });

  it("refuse a routing screen the visitor can't leave", () => {
    // A single choice that routes needs autoAdvance or a submit (next) button.
    expect(paths(screen([choice("a", { routeByAnswer: true })]))).toContainEqual(["blocks", 0]);
    expect(issuesOf(screen([choice("a", { routeByAnswer: true, autoAdvance: true })]))).toEqual([]);
    // A multiple choice that routes always needs a submit button.
    const multi = choice("m", {
      mode: "multi",
      route: { rules: [{ exit: "x", when: ["m-a"] }] },
    });
    expect(paths(screen([multi]))).toContainEqual(["blocks", 0]);
    expect(issuesOf(screen([multi, nextButton()]))).toEqual([]);
  });

  it("refuse a progress that advances by itself on a routing screen", () => {
    const progress = {
      type: "progress",
      id: "p",
      style: "bar",
      items: ["Loading"],
      durationMs: 2000,
      advanceWhenDone: true,
    };
    const result = screen([choice("a", { routeByAnswer: true, autoAdvance: true }), progress]);
    expect(paths(result)).toContainEqual(["blocks", 1, "advanceWhenDone"]);
    expect(issuesOf(screen([choice("a"), progress, nextButton()]))).toEqual([]);
  });

  it("refuse an exit button whose exit is reserved or an option's", () => {
    const exitButton = (exit: string) => ({
      type: "button",
      id: "skip",
      label: "Skip",
      action: { type: "exit", exit },
    });
    expect(
      issuesOf(
        screen([choice("a", { routeByAnswer: true, autoAdvance: true }), exitButton("skip")]),
      ),
    ).toEqual([]);
    expect(
      paths(screen([choice("a", { routeByAnswer: true, autoAdvance: true }), exitButton("a-a")])),
    ).toContainEqual(["blocks", 1, "action", "exit"]);
    expect(screen([exitButton("next")]).success).toBe(false);
    expect(screen([exitButton("else")]).success).toBe(false);
  });
});

describe("custom blocks", () => {
  it("check props against the component's own schema", () => {
    const custom = (component: string, props: unknown) =>
      FunnelBlockSchema.safeParse({ type: "custom", id: "c", component, props });
    expect(custom("science_quote", { from: "situation", fallback: "difficulties" }).success).toBe(
      true,
    );
    expect(custom("science_quote", { from: "situation", colour: "red" }).success).toBe(false);
    const bad = custom("consent_banner", { termsHref: "https://evil.example" });
    expect(bad.success).toBe(false);
    expect(bad.error?.issues[0]?.path).toEqual(["props", "termsHref"]);
  });

  it("refuse an unknown component", () => {
    expect(
      FunnelBlockSchema.safeParse({ type: "custom", id: "c", component: "iframe", props: {} })
        .success,
    ).toBe(false);
  });
});

describe("minutes_dials on a screen", () => {
  const dials = (props: unknown) => ({
    type: "custom",
    id: "dials",
    component: "minutes_dials",
    props,
  });

  it("broken props make the screen fail, not throw", () => {
    const run = () => screen([dials({ question: { key: "minutes" }, minutes: [5] })]);
    expect(run).not.toThrow();
    const result = run();
    expect(result.success).toBe(false);
    expect(paths(result)).toContainEqual(["blocks", 0, "props", "minutes"]);
  });

  it("its key can't clash with an options block's", () => {
    const result = screen([choice("a"), dials({ question: { key: "q-a" }, minutes: [5, 10] })]);
    expect(paths(result)).toContainEqual(["blocks", 1, "props", "question", "key"]);
  });
});

describe("every question can be answered and left", () => {
  const input = (kind: "text" | "email") =>
    kind === "text"
      ? { type: "input", id: "nick", kind, question: { key: "nick" }, maxLength: 20 }
      : { type: "input", id: "mail", kind };
  const dials = {
    type: "custom",
    id: "dials",
    component: "minutes_dials",
    props: { question: { key: "minutes" }, minutes: [5, 10] },
  };

  it.each([
    ["a single choice", choice("a")],
    ["a multiple choice", choice("a", { mode: "multi" })],
    ["a text input", input("text")],
    ["an email input", input("email")],
    ["minutes dials", dials],
  ])("refuses %s with no Continue button", (_, block) => {
    expect(paths(screen([block]))).toContainEqual(["blocks", 0]);
    expect(issuesOf(screen([block, nextButton()]))).toEqual([]);
  });

  it("lets a single choice leave on the pick instead", () => {
    expect(issuesOf(screen([choice("a", { autoAdvance: true })]))).toEqual([]);
  });

  it("an exit button alone doesn't submit the answer", () => {
    const skip = {
      type: "button",
      id: "skip",
      label: "Skip",
      action: { type: "exit", exit: "skip" },
    };
    expect(paths(screen([choice("a", { mode: "multi" }), skip]))).toContainEqual(["blocks", 0]);
  });

  it("refuses leaving on the pick when the screen asks something else too", () => {
    const result = screen([choice("a", { autoAdvance: true }), input("email"), nextButton()]);
    expect(paths(result)).toContainEqual(["blocks", 0, "autoAdvance"]);
    expect(
      paths(screen([choice("a", { autoAdvance: true }), choice("b"), nextButton()])),
    ).toContainEqual(["blocks", 0, "autoAdvance"]);
  });

  it("keeps end screens (no questions, no buttons) valid", () => {
    expect(issuesOf(screen([heading("bye"), { type: "text", id: "t", text: "See you" }]))).toEqual(
      [],
    );
  });
});

describe("a required email can't be skipped", () => {
  // A screen with a required email input is the funnel's email gate: every way off it must
  // leave the email behind, so nothing on it may leave without submitting.
  const email = { type: "input", id: "mail", kind: "email", required: true };
  const optionalEmail = { type: "input", id: "mail", kind: "email" };
  const skip = {
    type: "button",
    id: "skip",
    label: "Skip",
    action: { type: "exit", exit: "skip" },
  };
  const progress = {
    type: "progress",
    id: "p",
    style: "bar",
    items: ["Saving"],
    durationMs: 2000,
    advanceWhenDone: true,
  };
  const custom = (component: string, props: unknown) => ({
    type: "custom",
    id: "c",
    component,
    props,
  });
  const slides = custom("commit_slides", {
    slides: ["I speak up", "I keep going"],
  });
  const consent = custom("consent_banner", { termsHref: "/legal/terms" });

  it("refuses an exit button", () => {
    expect(paths(screen([email, skip, nextButton()]))).toContainEqual(["blocks", 1, "action"]);
    expect(
      paths(screen([{ type: "stack", id: "s", blocks: [email, skip] }, nextButton()])),
    ).toContainEqual(["blocks", 0, "blocks", 1, "action"]);
  });

  it("refuses a progress that moves on by itself", () => {
    expect(paths(screen([email, progress, nextButton()]))).toContainEqual([
      "blocks",
      1,
      "advanceWhenDone",
    ]);
    expect(
      issuesOf(screen([email, { ...progress, advanceWhenDone: false }, nextButton()])),
    ).toEqual([]);
  });

  it("refuses a custom block that can move on, keeps one that can't", () => {
    expect(paths(screen([email, slides, nextButton()]))).toContainEqual(["blocks", 1]);
    expect(issuesOf(screen([email, consent, nextButton()]))).toEqual([]);
  });

  it("leaves an optional email screen alone", () => {
    expect(issuesOf(screen([optionalEmail, skip, progress, slides, nextButton()]))).toEqual([]);
  });
});
