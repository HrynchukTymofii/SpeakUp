// @vitest-environment jsdom
import { BLOCKS_MAX, type FunnelBlock, type FunnelDefinitionV2 } from "@speakup/shared";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { blockFunnel } from "../block-test-funnel";
import { useNodeDraft } from "../node-form";
import { ScreenInspector } from "../screen-inspector";
import { BlockInspector } from "./block-inspector";

// Image fields list the uploaded media (media.test.tsx covers uploading and picking).
vi.mock("@/lib/use-admin-api", () => ({
  useApi: () => ({ getAdminAssets: async () => ({ assets: [] }) }),
}));

/** The inspector inside a page that keeps the definition, as the editor does. */
function setup(selectedId: string, definition: FunnelDefinitionV2 = blockFunnel()) {
  const onChange = vi.fn<(def: FunnelDefinitionV2) => void>();
  function Host() {
    const [def, setDef] = useState(definition);
    return (
      <ScreenInspector
        definition={def}
        onChange={(next) => {
          setDef(next);
          onChange(next);
        }}
        selectedId={selectedId}
        onSelect={() => {}}
      />
    );
  }
  render(
    <QueryClientProvider client={new QueryClient()}>
      <Host />
    </QueryClientProvider>,
  );
  const last = () => onChange.mock.lastCall?.[0];
  const blocksOf = (id: string) => {
    const node = last()?.nodes[id];
    if (node?.template !== "blocks") throw new Error(`${id} isn't a block screen`);
    return node.content.blocks;
  };
  return { last, blocksOf, user: userEvent.setup() };
}

/** One variation of `hello` in the inspector, as the screen pop-up's variation tab shows it. */
function setupVariation(variantId: string, definition: FunnelDefinitionV2 = blockFunnel()) {
  const onChange = vi.fn<(def: FunnelDefinitionV2) => void>();
  function Host() {
    const [def, setDef] = useState(definition);
    const change = (next: FunnelDefinitionV2) => {
      setDef(next);
      onChange(next);
    };
    const draft = useNodeDraft({ definition: def, selectedId: "hello", onChange: change });
    if (!draft) return null;
    return (
      <BlockInspector draft={draft} definition={def} onChange={change} variantId={variantId} />
    );
  }
  render(
    <QueryClientProvider client={new QueryClient()}>
      <Host />
    </QueryClientProvider>,
  );
  return { last: () => onChange.mock.lastCall?.[0], user: userEvent.setup() };
}

const tree = () => screen.getByRole("list", { name: "Blocks" });
const blockButton = (name: RegExp) => within(tree()).getByRole("button", { name });

describe("BlockInspector", () => {
  it("adds a heading and edits its text: the saved draft has it", async () => {
    const { blocksOf, user } = setup("hello");
    await user.selectOptions(screen.getByRole("combobox", { name: "New block" }), "heading");
    await user.click(screen.getByRole("button", { name: "Add block" }));
    // The new block is selected: its fields are open.
    const fields = screen.getByRole("region", { name: "Heading block" });
    const text = within(fields).getByRole("textbox", { name: "Text" });
    expect(text).toHaveValue("New heading");
    await user.clear(text);
    await user.type(text, "Ready?");
    expect(blocksOf("hello").at(-1)).toEqual({ type: "heading", id: "heading", text: "Ready?" });
  });

  it("moves a block down and up among its siblings", async () => {
    const { blocksOf, user } = setup("hello");
    await user.click(screen.getByRole("button", { name: "Move Heading 1 down" }));
    expect(blocksOf("hello").map((b) => b.id)).toEqual(["skip", "title", "go"]);
    // The first one can't go up, and says why.
    const up = screen.getByRole("button", { name: "Move Button 1 up" });
    expect(up).toBeDisabled();
    expect(up).toHaveAccessibleDescription("Already first");
  });

  it("adds a row, then a heading inside it", async () => {
    const { blocksOf, user } = setup("hello");
    await user.selectOptions(screen.getByRole("combobox", { name: "New block" }), "row");
    await user.click(screen.getByRole("button", { name: "Add block" }));
    const row = screen.getByRole("region", { name: "Row block" });
    await user.selectOptions(
      within(row).getByRole("combobox", { name: "New block in this row" }),
      "heading",
    );
    await user.click(within(row).getByRole("button", { name: "Add to this row" }));
    expect(blocksOf("hello").at(-1)).toMatchObject({
      type: "row",
      blocks: [{ type: "text" }, { type: "heading", text: "New heading" }],
    });
    expect(screen.getByRole("list", { name: "Inside row" })).toBeInTheDocument();
    // The screen's own picker and the row's are told apart by name.
    expect(screen.getAllByRole("combobox", { name: "New block" })).toHaveLength(1);
  });

  it("turns Add block off, with the reason, at the screen's limit", async () => {
    const def = blockFunnel();
    const full: FunnelBlock[] = Array.from({ length: BLOCKS_MAX - 1 }, (_, i) => ({
      type: "heading",
      id: `h${i}`,
      text: `Line ${i}`,
    }));
    def.nodes.bye = {
      template: "blocks",
      content: {
        blocks: [...full, { type: "button", id: "go", label: "Go", action: { type: "next" } }],
      },
    };
    setup("bye", def);
    const add = screen.getByRole("button", { name: "Add block" });
    expect(add).toBeDisabled();
    expect(add).toHaveAccessibleDescription(`A screen has at most ${BLOCKS_MAX} blocks`);
    expect(screen.getByText(`A screen has at most ${BLOCKS_MAX} blocks`)).toBeVisible();
  });

  it("offers auto on margin sides only, and stores it", async () => {
    const { blocksOf, user } = setup("hello");
    const fields = screen.getByRole("region", { name: "Heading block" });
    expect(within(fields).getByRole("checkbox", { name: "Margin top: auto" })).toBeInTheDocument();
    expect(within(fields).queryByRole("checkbox", { name: /^Padding/ })).toBeNull();
    expect(within(fields).getByRole("spinbutton", { name: "Padding top (px)" })).toHaveAttribute(
      "max",
      "120",
    );
    await user.click(within(fields).getByRole("checkbox", { name: "Margin bottom: auto" }));
    expect(blocksOf("hello")[0]).toMatchObject({ margin: { bottom: "auto" } });
    await user.type(within(fields).getByRole("spinbutton", { name: "Padding left (px)" }), "16");
    expect(blocksOf("hello")[0]).toMatchObject({ padding: { left: 16 } });
  });

  it("shows the schema's error on the field and marks the block in the tree", async () => {
    const { last, user } = setup("hello");
    const text = within(screen.getByRole("region", { name: "Heading block" })).getByRole(
      "textbox",
      { name: "Text" },
    );
    await user.clear(text);
    expect(text).toHaveAttribute("aria-invalid", "true");
    expect(text).toHaveAccessibleDescription("Can't be empty");
    expect(blockButton(/^Heading/)).toHaveTextContent("Has a problem");
    // An invalid screen never reaches the funnel.
    expect(last()?.nodes.hello).toBeUndefined();
  });

  it("switches routing off and on, and nobody's path is cut", async () => {
    const def = blockFunnel();
    const { last, user } = setup("kind", def);
    await user.click(blockButton(/^Options/));
    const fields = screen.getByRole("region", { name: "Options block" });
    await user.click(within(fields).getByRole("checkbox", { name: "Route by answer" }));
    // Off: one Continue exit, to where the first option led.
    expect(last()?.edges.filter((e) => e.from === "kind")).toEqual([
      { from: "kind", exit: "next", to: "bye" },
    ]);
    // On: each option is an exit, wired where Continue led.
    await user.click(within(fields).getByRole("checkbox", { name: "Route by answer" }));
    expect(last()?.edges.filter((e) => e.from === "kind")).toEqual([
      { from: "kind", exit: "in", to: "bye" },
      { from: "kind", exit: "out", to: "bye" },
    ]);
    await user.click(within(fields).getByRole("button", { name: "Add option" }));
    const options = last()?.nodes.kind;
    expect(options?.template === "blocks" && options.content.blocks[1]).toMatchObject({
      options: [{ id: "in" }, { id: "out" }, { id: "option", value: "option" }],
    });
  });
  it("removing a routing choice leaves Continue leading where its first answer led", async () => {
    const def = blockFunnel();
    def.edges = def.edges.map((e) =>
      e.from === "kind" && e.exit === "out" ? { ...e, to: "hello" } : e,
    );
    const { last, user } = setup("kind", def);
    await user.click(screen.getByRole("button", { name: /^Remove Options/ }));
    expect(last()?.edges.filter((e) => e.from === "kind")).toEqual([
      { from: "kind", exit: "next", to: "bye" },
    ]);
  });

  it("keeps a routing switch made while the screen is invalid, until it's valid again", async () => {
    const { last, user } = setup("kind");
    const heading = within(screen.getByRole("region", { name: "Heading block" })).getByRole(
      "textbox",
      { name: "Text" },
    );
    await user.clear(heading);
    await user.click(blockButton(/^Options/));
    await user.click(
      within(screen.getByRole("region", { name: "Options block" })).getByRole("checkbox", {
        name: "Route by answer",
      }),
    );
    // Still invalid: nothing reached the funnel yet.
    expect(last()).toBeUndefined();
    await user.click(blockButton(/^Heading/));
    await user.type(
      within(screen.getByRole("region", { name: "Heading block" })).getByRole("textbox", {
        name: "Text",
      }),
      "Which one?",
    );
    // The first valid edit carries the switch's rewiring: Continue leads where the answers did.
    expect(last()?.edges.filter((e) => e.from === "kind")).toEqual([
      { from: "kind", exit: "next", to: "bye" },
    ]);
  });

  it("routes a multiple choice with a rule per option, shown as on", async () => {
    const def = blockFunnel();
    const kind = def.nodes.kind;
    if (kind?.template !== "blocks") throw new Error("kind");
    const [ask, pick] = kind.content.blocks;
    if (pick?.type !== "options" || !ask) throw new Error("pick");
    kind.content.blocks = [
      ask,
      {
        type: "options",
        id: "pick",
        mode: "multi",
        question: pick.question,
        options: pick.options,
      },
      { type: "button", id: "go", label: "Go", action: { type: "next" } },
    ];
    def.edges = def.edges.filter((e) => e.from !== "kind");
    def.edges.push({ from: "kind", exit: "next", to: "bye" });
    const { blocksOf, user } = setup("kind", def);
    await user.click(blockButton(/^Options/));
    const routing = within(screen.getByRole("region", { name: "Options block" })).getByRole(
      "checkbox",
      { name: "Route by answer" },
    );
    expect(routing).not.toBeChecked();
    await user.click(routing);
    expect(routing).toBeChecked();
    expect(blocksOf("kind")[1]).toMatchObject({
      route: {
        rules: [
          { exit: "in", when: ["in"] },
          { exit: "out", when: ["out"] },
        ],
      },
    });
  });
});

describe("BlockInspector: a variation", () => {
  it("edits only what a variation may change, into the variation", async () => {
    const { last, user } = setupVariation("warm");
    const fields = screen.getByRole("region", { name: "Heading block" });
    const text = within(fields).getByRole("textbox", { name: "Text" });
    // The variation's own copy, else the screen's.
    expect(text).toHaveValue("Welcome back");
    expect(within(fields).getByRole("combobox", { name: "Level" })).toBeDisabled();
    expect(within(fields).getByRole("combobox", { name: "Colour" })).toBeEnabled();
    expect(within(fields).getByRole("spinbutton", { name: "Margin top (px)" })).toBeDisabled();
    // No adding, moving or removing in a variation.
    expect(screen.queryByRole("button", { name: "Add block" })).toBeNull();
    expect(screen.queryByRole("button", { name: /^Remove/ })).toBeNull();

    await user.clear(text);
    await user.type(text, "Hi again");
    await user.selectOptions(within(fields).getByRole("combobox", { name: "Colour" }), "accent");
    const hello = last()?.nodes.hello;
    if (hello?.template !== "blocks") throw new Error("hello");
    expect(hello.variants?.[1]?.content).toEqual({
      blocks: { title: { text: "Hi again", color: "accent" } },
    });
    // The screen itself is unchanged.
    expect(hello.content).toEqual(blockFunnel().nodes.hello?.content);

    // A button's label may change; its action may not.
    await user.click(blockButton(/^Button.*Continue/));
    const button = screen.getByRole("region", { name: "Button block" });
    expect(within(button).getByRole("combobox", { name: "When pressed" })).toBeDisabled();
    const label = within(button).getByRole("textbox", { name: "Label" });
    await user.clear(label);
    await user.type(label, "Start");
    const after = last()?.nodes.hello;
    expect(after?.template === "blocks" && after.variants?.[1]?.content.blocks).toEqual({
      title: { text: "Hi again", color: "accent" },
      go: { label: "Start" },
    });
  });

  it("emptying a variation's copy goes back to the screen's", async () => {
    const { last, user } = setupVariation("warm");
    const text = within(screen.getByRole("region", { name: "Heading block" })).getByRole(
      "textbox",
      { name: "Text" },
    );
    await user.clear(text);
    const hello = last()?.nodes.hello;
    if (hello?.template !== "blocks") throw new Error("hello");
    // No empty override is stored: the variation shows the screen's heading again.
    expect(hello.variants?.[1]?.content.blocks?.title).toBeUndefined();
    // The box stays empty while typing, with the screen's copy as its placeholder.
    expect(text).toHaveValue("");
    expect(text).toHaveAttribute("placeholder", "Speak up *today*");
    expect(text).not.toHaveAttribute("aria-invalid");
  });

  it("marks a row or stack whose blocks have a problem in the variation", () => {
    const def = blockFunnel();
    const hello = def.nodes.hello;
    if (hello?.template !== "blocks") throw new Error("hello");
    const [title, ...rest] = hello.content.blocks;
    if (!title) throw new Error("title");
    hello.content.blocks = [{ type: "stack", id: "card", blocks: [title] }, ...rest];
    // The variation's heading is too long: a problem inside the card.
    hello.variants = [
      { id: "default", default: true, content: {} },
      { id: "warm", content: { blocks: { title: { text: "x".repeat(400) } } } },
    ];
    setupVariation("warm", def);
    expect(blockButton(/^Stack/)).toHaveTextContent("Has a problem");
  });

  it("offers the screen's own background as the empty choice", () => {
    setupVariation("warm");
    const background = screen.getByRole("combobox", { name: "Background" });
    expect(within(background).getByRole("option", { name: "Same as the screen" })).toHaveValue("");
  });

  it("changes the screen's background in the variation only", async () => {
    const { last, user } = setupVariation("warm");
    await user.selectOptions(screen.getByRole("combobox", { name: "Background" }), "dark");
    const hello = last()?.nodes.hello;
    expect(hello?.template === "blocks" && hello.variants?.[1]?.content.screen).toEqual({
      background: "dark",
    });
    expect(hello?.template === "blocks" && hello.content.background).toBeUndefined();
    expect(screen.queryByRole("combobox", { name: "Width" })).toBeNull();
  });
});
