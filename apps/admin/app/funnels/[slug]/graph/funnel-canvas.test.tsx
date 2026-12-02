// @vitest-environment jsdom
import type { FunnelDefinitionV2 } from "@speakup/shared";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render as renderDom, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState, type ReactElement } from "react";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { FunnelCanvas } from "./funnel-canvas";
import { stubFlowLayout } from "./flow-test-dom";
import { TEST_THEME, blockFunnel } from "./block-test-funnel";
import { withLayout } from "./model";

// Links on the board use the router.
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  usePathname: () => "/funnels/spring",
}));

stubFlowLayout();

// jsdom has no showModal()/close() (Add union is a native <dialog>): these only toggle `open`.
beforeAll(() => {
  const proto = HTMLDialogElement.prototype;
  proto.showModal ??= function (this: HTMLDialogElement) {
    this.setAttribute("open", "");
  };
  proto.close ??= function (this: HTMLDialogElement) {
    if (!this.hasAttribute("open")) return;
    this.removeAttribute("open");
    this.dispatchEvent(new Event("close"));
  };
});

/** Renders inside the query client the real screens' hooks need. */
function render(ui: ReactElement) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return renderDom(<QueryClientProvider client={client}>{ui}</QueryClientProvider>);
}

/**
 * `pain` routes by answer: "Investors" → `pitch`, "Interviews" → `interview`. `pitch` goes on to
 * the paywall; `interview`'s Continue isn't connected yet. No positions (a converted v1 chain).
 */
function funnel(): FunnelDefinitionV2 {
  return {
    version: 2,
    start: "pain",
    nodes: {
      pain: {
        template: "single_choice",
        content: {
          heading: "What's hard?",
          question: { key: "pain", savesTo: { field: "goal", map: { investors: "pitching" } } },
          routeByAnswer: true,
          options: [
            { id: "investors", value: "investors", label: "Investors" },
            { id: "interviews", value: "interviews", label: "Interviews" },
          ],
        },
      },
      pitch: {
        template: "statement",
        content: { heading: "Pitches", body: "We'll practise pitches." },
        variants: [
          { id: "calm", when: { answer: "goal", op: "answered" }, content: { body: "x" } },
          { id: "base", default: true, content: {} },
        ],
      },
      interview: { template: "statement", content: { heading: "Interviews", body: "Body" } },
      paywall: { template: "paywall", content: {} },
    },
    edges: [
      { from: "pain", exit: "investors", to: "pitch" },
      { from: "pain", exit: "interviews", to: "interview" },
      { from: "pitch", exit: "next", to: "paywall" },
    ],
  };
}

function setup(selectedId: string | null = null, definition = funnel()) {
  const onChange = vi.fn<(def: FunnelDefinitionV2) => void>();
  const onSelect = vi.fn<(id: string | null) => void>();
  render(
    <div style={{ width: 1000, height: 700 }}>
      <FunnelCanvas
        definition={definition}
        onChange={onChange}
        selectedId={selectedId}
        onSelect={onSelect}
      />
    </div>,
  );
  return { onChange, onSelect, user: userEvent.setup() };
}

/** A screen's card: its accessible name starts with its title (edges mention titles too). */
const card = (title: string) =>
  screen.findByRole("group", { name: (name) => name.startsWith(`${title}, `) });

describe("FunnelCanvas", () => {
  it("draws each screen as a small phone showing its template's placeholder", async () => {
    setup();
    expect(screen.getByRole("application", { name: "Funnel canvas" })).toBeInTheDocument();
    const pain = await card("What's hard?");
    // The placeholder, a picture hidden from screen readers: its heading and its answers.
    const thumb = within(pain).getByTestId("screen-thumb");
    expect(thumb).toHaveAttribute("aria-hidden", "true");
    expect(within(thumb).getByText("What's hard?")).toBeInTheDocument();
    expect(within(thumb).getByText("Investors")).toBeInTheDocument();
    // The caption: what kind of screen it is, the start, and the app field the answer fills.
    const outside = (el: HTMLElement) => !thumb.contains(el);
    expect(within(pain).getAllByText("Question, one answer").some(outside)).toBe(true);
    expect(within(pain).getByText("Start")).toBeInTheDocument();
    expect(within(pain).getByText("→ Goal")).toBeInTheDocument();
    const pitch = await card("Pitches");
    expect(within(within(pitch).getByTestId("screen-thumb")).getByText("Pitches")).toBeVisible();
    expect(within(pitch).getAllByText("Statement").length).toBeGreaterThan(0);
    expect(within(pitch).queryByText("Start")).not.toBeInTheDocument();
    expect(await card("Paywall")).toBeInTheDocument();
  });

  it("draws block screens in the funnel's theme, with their exits from the shared rules", async () => {
    setup(null, blockFunnel());
    // Called by its first heading, without the accent marks; by its name when it has one.
    const hello = await card("Speak up today");
    expect(within(hello).getAllByText("Block screen").length).toBeGreaterThan(0);
    const thumbs = within(hello).getAllByTestId("block-theme");
    expect(thumbs[0]?.style.getPropertyValue("--fb-color-accent")).toBe(TEST_THEME.colors.accent);
    // Continue, and the exit button by its label.
    expect(within(hello).getByRole("button", { name: "Connect exit “Continue”" })).toBeVisible();
    expect(within(hello).getByRole("button", { name: "Connect exit “Skip it”" })).toBeVisible();
    // A single choice that routes: one exit per option, named by the option.
    const kind = await card("Which one are you?");
    expect(within(kind).getByRole("button", { name: "Connect exit “Introvert”" })).toBeVisible();
    expect(within(kind).getByRole("button", { name: "Connect exit “Extrovert”" })).toBeVisible();
    expect(await card("Goodbye")).toBeInTheDocument();
  });

  it("has a wire handle per option and one for Continue, and one to connect into each screen", async () => {
    setup();
    const pain = await card("What's hard?");
    expect(within(pain).getByRole("button", { name: "Connect option “Investors”" })).toBeVisible();
    expect(within(pain).getByRole("button", { name: "Connect option “Interviews”" })).toBeVisible();
    const pitch = await card("Pitches");
    expect(within(pitch).getByRole("button", { name: "Connect exit “Continue”" })).toBeVisible();
    expect(within(pitch).getByRole("button", { name: "Connect to “Pitches”" })).toBeVisible();
    // Nobody gets past the paywall: nothing to connect from.
    const paywall = await card("Paywall");
    expect(within(paywall).queryByRole("button", { name: /Connect (exit|option)/ })).toBeNull();
  });

  it("wires an option of a choice that didn't route by answer, which then does", async () => {
    const def = funnel();
    const pain = def.nodes.pain;
    if (pain?.template !== "single_choice") throw new Error("pain");
    def.nodes.pain = { ...pain, content: { ...pain.content, routeByAnswer: undefined } };
    def.edges = [
      { from: "pain", exit: "next", to: "pitch" },
      ...def.edges.filter((e) => e.from !== "pain"),
    ];
    const { onChange, user } = setup(null, def);
    const card_ = await card("What's hard?");
    expect(within(card_).getByRole("button", { name: "Connect exit “Continue”" })).toBeVisible();
    await user.click(within(card_).getByRole("button", { name: "Connect option “Interviews”" }));
    await user.click(screen.getByRole("button", { name: "Connect to “Interviews”" }));
    const next = onChange.mock.lastCall?.[0];
    const routed = next?.nodes.pain;
    expect(routed?.template === "single_choice" && routed.content.routeByAnswer).toBe(true);
    expect(next?.edges.filter((e) => e.from === "pain")).toEqual([
      { from: "pain", exit: "investors", to: "pitch" },
      { from: "pain", exit: "interviews", to: "interview" },
    ]);
  });

  it("draws an edge per connected exit, named for where it goes", async () => {
    setup();
    await card("Pitches");
    expect(
      screen.getByRole("group", { name: "“Investors” on What's hard? leads to Pitches" }),
    ).toBeInTheDocument();
    expect(screen.getAllByRole("group", { name: /leads to/ })).toHaveLength(3);
  });

  it("connects an exit to a screen, by clicking or with the keyboard", async () => {
    const { onChange, user } = setup();
    const interview = await card("Interviews");
    await user.click(within(interview).getByRole("button", { name: "Connect exit “Continue”" }));
    await user.click(screen.getByRole("button", { name: "Connect to “Paywall”" }));
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange.mock.lastCall?.[0].edges).toContainEqual({
      from: "interview",
      exit: "next",
      to: "paywall",
    });

    onChange.mockClear();
    within(interview).getByRole("button", { name: "Connect exit “Continue”" }).focus();
    await user.keyboard("{Enter}");
    screen.getByRole("button", { name: "Connect to “Pitches”" }).focus();
    await user.keyboard("{Enter}");
    expect(onChange.mock.lastCall?.[0].edges).toContainEqual({
      from: "interview",
      exit: "next",
      to: "pitch",
    });
  });

  it("refuses a connection that would close a loop", async () => {
    const { onChange, user } = setup();
    const pitch = await card("Pitches");
    await user.click(within(pitch).getByRole("button", { name: "Connect exit “Continue”" }));
    await user.click(screen.getByRole("button", { name: "Connect to “What's hard?”" }));
    expect(onChange).not.toHaveBeenCalled();
  });

  // A mouse press on a card starts React Flow's drag (d3-drag), which needs a real window behind
  // the event; Enter is the same selection without it.
  it("selects a screen with Enter", async () => {
    const { onSelect, user } = setup();
    (await card("Pitches")).focus();
    await user.keyboard("{Enter}");
    expect(onSelect).toHaveBeenLastCalledWith("pitch");
  });

  it("opens a screen that's already selected, on Enter or a double-click", async () => {
    const onOpen = vi.fn<(id: string) => void>();
    const onSelect = vi.fn<(id: string | null) => void>();
    render(
      <div style={{ width: 1000, height: 700 }}>
        <FunnelCanvas
          definition={funnel()}
          onChange={() => {}}
          selectedId="pitch"
          onSelect={onSelect}
          onOpen={onOpen}
        />
      </div>,
    );
    const user = userEvent.setup();
    // Enter on a screen that isn't selected only selects it.
    (await card("Interviews")).focus();
    await user.keyboard("{Enter}");
    expect(onOpen).not.toHaveBeenCalled();
    (await card("Pitches")).focus();
    await user.keyboard("{Enter}");
    expect(onOpen).toHaveBeenLastCalledWith("pitch");
    fireEvent.doubleClick(await card("Interviews"));
    expect(onOpen).toHaveBeenLastCalledWith("interview");
  });

  it("removes the selected screen with Delete", async () => {
    const { onChange, onSelect, user } = setup("interview");
    (await card("Interviews")).focus();
    await user.keyboard("{Delete}");
    const next = onChange.mock.lastCall?.[0];
    expect(next && Object.keys(next.nodes)).toEqual(["pain", "pitch", "paywall"]);
    expect(next?.edges).not.toContainEqual(expect.objectContaining({ to: "interview" }));
    expect(onSelect).toHaveBeenLastCalledWith(null);
  });

  it("removes a selected edge with Delete", async () => {
    const { onChange, user } = setup();
    await card("Pitches");
    screen.getByRole("group", { name: "“Continue” on Pitches leads to Paywall" }).focus();
    await user.keyboard("{Enter}");
    await user.keyboard("{Delete}");
    const next = onChange.mock.lastCall?.[0];
    expect(next?.edges).toEqual([
      { from: "pain", exit: "investors", to: "pitch" },
      { from: "pain", exit: "interviews", to: "interview" },
    ]);
    expect(next && Object.keys(next.nodes)).toHaveLength(4);
  });

  it("saves positions when a screen is moved", async () => {
    // The parent keeps the definition, as the editor page will.
    function Host({ onChange }: { onChange: (def: FunnelDefinitionV2) => void }) {
      const [def, setDef] = useState(funnel);
      return (
        <FunnelCanvas
          definition={def}
          onChange={(next) => {
            setDef(next);
            onChange(next);
          }}
          selectedId="pitch"
          onSelect={() => {}}
        />
      );
    }
    const onChange = vi.fn<(def: FunnelDefinitionV2) => void>();
    render(<Host onChange={onChange} />);
    const user = userEvent.setup();
    (await card("Pitches")).focus();
    await user.keyboard("{ArrowDown}");
    const next = onChange.mock.lastCall?.[0];
    // Every screen now has a position (the layout is saved with the move), pitch a step lower.
    const laidOut = withLayout(funnel());
    expect(next?.nodes.interview?.position).toEqual(laidOut.nodes.interview?.position);
    expect(next?.nodes.paywall?.position).toEqual(laidOut.nodes.paywall?.position);
    const from = laidOut.nodes.pitch?.position ?? { x: 0, y: 0 };
    expect(next?.nodes.pitch?.position).toEqual({ x: from.x, y: from.y + 5 });
  });
});

/**
 * After the recording, "Investors" go on to sign-up and the paywall; "Interviews" end the funnel
 * without either. So the interview path can't be published, and the paywall node is fine.
 */
function withSignUp(): FunnelDefinitionV2 {
  const def = funnel();
  def.start = "record";
  def.nodes = {
    record: { template: "recording", content: {} },
    ...def.nodes,
    signup: { template: "auth_gate", content: {} },
  };
  def.edges = [
    { from: "record", exit: "next", to: "pain" },
    ...def.edges.filter((e) => e.from !== "pitch"),
    { from: "pitch", exit: "next", to: "signup" },
    { from: "signup", exit: "next", to: "paywall" },
  ];
  return def;
}

describe("FunnelCanvas validation", () => {
  it("marks a screen that breaks a rule, with the reason on hover or focus", async () => {
    setup();
    // No sign-up screen before the paywall.
    const paywall = await card("Paywall");
    expect(paywall).toHaveAccessibleName(
      "Paywall, Paywall. Fix to publish: Needs the sign-up screen before it on every path: checkout is tied to the account made at sign-up.",
    );
    expect(within(paywall).getByText("1 problem")).toBeInTheDocument();
    expect(within(paywall).getByRole("tooltip")).toHaveTextContent(
      "Needs the sign-up screen before it on every path",
    );
    expect(within(await card("Pitches")).queryByRole("tooltip")).toBeNull();
  });

  it("marks the edges and the end of a path that misses sign-up", async () => {
    setup(null, withSignUp());
    const interview = await card("Interviews");
    expect(within(interview).getByRole("tooltip")).toHaveTextContent(
      "A path ends here without a sign-up screen",
    );
    const edge = screen.getByRole("group", {
      name: (name) => name.startsWith("“Interviews” on What's hard? leads to Interviews"),
    });
    expect(edge).toHaveAccessibleName(
      "“Interviews” on What's hard? leads to Interviews. Fix to publish: On a path without a sign-up screen. Suggested: On a path without a paywall",
    );
    expect(edge).toHaveClass("has-problem");
    expect(
      screen.getByRole("group", { name: "“Investors” on What's hard? leads to Pitches" }),
    ).not.toHaveClass("has-problem");
  });

  it("lists the problems; picking one selects its screen and centres it", async () => {
    const { onSelect, user } = setup(null, withSignUp());
    await card("Interviews");
    const toggle = screen.getByRole("button", { name: "2 problems" });
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    await user.click(toggle);
    expect(toggle).toHaveAttribute("aria-expanded", "true");
    const list = screen.getByRole("list", { name: "Problems" });
    const items = within(list).getAllByRole("button");
    expect(items.map((item) => item.textContent)).toEqual([
      expect.stringContaining("Fix to publish"),
      expect.stringContaining("Suggested"),
    ]);

    const viewport = document.querySelector<HTMLElement>(".react-flow__viewport");
    const before = viewport?.style.transform;
    await user.click(items[0] as HTMLElement);
    expect(onSelect).toHaveBeenLastCalledWith("interview");
    expect(viewport?.style.transform).not.toBe(before);
  });

  it("says when there's nothing to fix", async () => {
    const def = withSignUp();
    def.edges.push({ from: "interview", exit: "next", to: "signup" });
    setup(null, def);
    await card("Interviews");
    expect(screen.getByText("No problems")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /problems?$/ })).toBeNull();
  });
});

/** The canvas with the page's part played: it keeps the definition and the selection. */
function host(initial: FunnelDefinitionV2, initialSelected: string | null = null) {
  const onChange = vi.fn<(def: FunnelDefinitionV2) => void>();
  const onSelect = vi.fn<(id: string | null) => void>();
  function Host() {
    const [def, setDef] = useState(initial);
    const [selected, setSelected] = useState(initialSelected);
    return (
      <FunnelCanvas
        definition={def}
        onChange={(next) => {
          setDef(next);
          onChange(next);
        }}
        selectedId={selected}
        onSelect={(id) => {
          setSelected(id);
          onSelect(id);
        }}
      />
    );
  }
  render(
    <div style={{ width: 1000, height: 700 }}>
      <Host />
    </div>,
  );
  return { onChange, onSelect, user: userEvent.setup() };
}

/** `funnel()` with the question and its two branches in one group. */
function grouped(): FunnelDefinitionV2 {
  const def = funnel();
  for (const id of ["pain", "pitch", "interview"]) {
    const node = def.nodes[id];
    if (node) def.nodes[id] = { ...node, group: "branch" };
  }
  return def;
}

const groupCard = () =>
  screen.findByRole("group", { name: (name) => name.startsWith("Conditional: ") });

describe("FunnelCanvas groups", () => {
  it("selects several screens with Control and groups them, collapsed", async () => {
    const { onChange, onSelect, user } = host(funnel());
    (await card("What's hard?")).focus();
    await user.keyboard("{Enter}");
    expect(onSelect).toHaveBeenLastCalledWith("pain");
    expect(screen.queryByRole("button", { name: /^Group / })).toBeNull();
    for (const title of ["Pitches", "Interviews"]) {
      (await card(title)).focus();
      await user.keyboard("{Control>}{Enter}{/Control}");
    }
    // Several screens: none of them is edited on its own.
    expect(onSelect).toHaveBeenLastCalledWith(null);
    await user.click(screen.getByRole("button", { name: "Group 3 screens" }));

    const next = onChange.mock.lastCall?.[0];
    expect(next && Object.entries(next.nodes).map(([id, n]) => [id, n.group])).toEqual([
      ["pain", "group"],
      ["pitch", "group"],
      ["interview", "group"],
      ["paywall", undefined],
    ]);
    const node = await groupCard();
    // Interviews' Continue isn't connected yet: a path without a paywall, now in the group.
    expect(node).toHaveAccessibleName(
      "Conditional: 2 paths, 3 screens: What's hard?, Pitches, Interviews, start. Suggested: Interviews: A path ends here without a paywall",
    );
    expect(screen.queryByRole("group", { name: /^Pitches, / })).toBeNull();
    // The edge out of the group starts at it, and is named for the screen it really leaves.
    expect(
      screen.getByRole("group", { name: "“Continue” on Pitches leads to Paywall" }),
    ).toBeInTheDocument();
    expect(node).toHaveFocus();
  });

  it("expands a group in place and collapses it again", async () => {
    const { user } = host(grouped());
    const node = await groupCard();
    expect(within(node).getByText("Conditional: 2 paths")).toBeInTheDocument();
    await user.click(within(node).getByRole("button", { name: "Expand" }));
    const pain = await card("What's hard?");
    expect(pain).toHaveFocus();
    expect(screen.queryByRole("group", { name: /^Conditional: / })).toBeNull();

    await user.click(within(await card("Pitches")).getByRole("button", { name: "Collapse" }));
    expect(await groupCard()).toHaveFocus();
    expect(screen.queryByRole("group", { name: /^Pitches, / })).toBeNull();
  });

  it("ungroups", async () => {
    const { onChange, user } = host(grouped());
    await user.click(within(await groupCard()).getByRole("button", { name: "Ungroup" }));
    const next = onChange.mock.lastCall?.[0];
    expect(next && Object.values(next.nodes).some((n) => n.group)).toBe(false);
    expect(await card("Pitches")).toBeInTheDocument();
  });

  it("opens the group of a screen selected from elsewhere", async () => {
    host(grouped(), "pitch");
    expect(await card("Pitches")).toBeInTheDocument();
    expect(screen.queryByRole("group", { name: /^Conditional: / })).toBeNull();
  });

  it("connects an exit of a collapsed group", async () => {
    const { onChange, user } = host(grouped());
    const node = await groupCard();
    await user.click(
      within(node).getByRole("button", { name: "Connect exit “Interviews: Continue”" }),
    );
    await user.click(screen.getByRole("button", { name: "Connect to “Paywall”" }));
    expect(onChange.mock.lastCall?.[0].edges).toContainEqual({
      from: "interview",
      exit: "next",
      to: "paywall",
    });
  });

  it("shows the problems of the screens inside a collapsed group", async () => {
    const def = grouped();
    def.nodes.pitch = { template: "statement", content: { heading: "", body: "Body" } };
    def.nodes.pitch.group = "branch";
    host(def);
    const node = await groupCard();
    expect(within(node).getByText("2 problems")).toBeInTheDocument();
    expect(within(node).getByRole("tooltip")).toHaveTextContent(
      "Fix to save: Statement: Heading: Can't be empty",
    );
  });
});

/** `funnel()` with the interview screen showing the `calm` variation of Pitches, and a union. */
function withUnion(inputs = 2): FunnelDefinitionV2 {
  const def = funnel();
  def.nodes.kinds = {
    template: "multi_choice",
    content: {
      heading: "Where?",
      question: { key: "kinds" },
      options: [
        { id: "calls", value: "calls", label: "Calls" },
        { id: "talks", value: "talks", label: "Talks" },
        { id: "chats", value: "chats", label: "Chats" },
      ],
    },
  };
  def.nodes.both = {
    template: "union",
    content: {
      allOf: [
        { node: "pain", option: "investors" },
        { node: "kinds", option: "calls" },
        ...(inputs > 2 ? [{ node: "kinds", option: "talks" }] : []),
      ],
    },
  };
  def.edges.push({ from: "both", exit: "out", to: "pitch", variant: "calm" });
  return def;
}

const unionCard = () =>
  screen.findByRole("group", { name: (name) => name.startsWith("Union: all of ") });

describe("FunnelCanvas variation stacks", () => {
  it("draws a screen with variations as a stack, collapsed, with a count and Expand", async () => {
    const { user } = host(funnel());
    const pitch = await card("Pitches");
    expect(within(pitch).getByText("2 variations")).toBeInTheDocument();
    const expand = within(pitch).getByRole("button", { name: "Expand" });
    expect(expand).toHaveAttribute("aria-expanded", "false");
    // Collapsed, the variations have no handles of their own: wires go to the stack.
    expect(within(pitch).queryByRole("button", { name: /Connect to variation/ })).toBeNull();

    await user.click(expand);
    const open = await card("Pitches");
    expect(within(open).getByRole("button", { name: "Collapse" })).toHaveAttribute(
      "aria-expanded",
      "true",
    );
    expect(within(open).getByText("Default")).toBeInTheDocument();
    expect(within(open).getByText("calm")).toBeInTheDocument();
    expect(within(open).getByRole("button", { name: "Connect to variation “calm”" })).toBeVisible();
    expect(within(open).getAllByTestId("screen-thumb")).toHaveLength(2);
  });

  it("wires an option to one variation", async () => {
    const { onChange, user } = host(funnel());
    const pitch = await card("Pitches");
    await user.click(within(pitch).getByRole("button", { name: "Expand" }));
    const pain = await card("What's hard?");
    await user.click(within(pain).getByRole("button", { name: "Connect option “Interviews”" }));
    await user.click(screen.getByRole("button", { name: "Connect to variation “calm”" }));
    expect(onChange.mock.lastCall?.[0].edges).toContainEqual({
      from: "pain",
      exit: "interviews",
      to: "pitch",
      variant: "calm",
    });
  });
});

describe("FunnelCanvas unions", () => {
  it("draws a union as a card listing its inputs, with dashed condition wires", async () => {
    host(withUnion());
    const union = await unionCard();
    expect(within(union).getByText("Union · all of")).toBeInTheDocument();
    expect(within(union).getByText("Investors")).toBeInTheDocument();
    expect(within(union).getByText("Calls")).toBeInTheDocument();
    expect(within(union).getByRole("button", { name: "Connect exit “Then show”" })).toBeVisible();
    const wire = screen.getByRole("group", {
      name: (name) => name.startsWith("“Investors” on What's hard? is input 1 of a union"),
    });
    expect(wire).toHaveClass("is-condition");
    // The legend tells the two kinds of wire apart.
    expect(screen.getByText("union input (all must be picked)")).toBeInTheDocument();
  });

  it("adds an input by wiring an option to the union", async () => {
    const { onChange, user } = host(withUnion());
    const kinds = await card("Where?");
    await user.click(within(kinds).getByRole("button", { name: "Connect option “Chats”" }));
    await user.click(
      within(await unionCard()).getByRole("button", { name: "Add an input to the union" }),
    );
    const union = onChange.mock.lastCall?.[0].nodes.both;
    expect(union?.template === "union" && union.content.allOf).toContainEqual({
      node: "kinds",
      option: "chats",
    });
  });

  it("removes an input when its wire is deleted, keeping two at least", async () => {
    const { onChange, user } = host(withUnion(3));
    await unionCard();
    screen.getByRole("group", { name: "“Talks” on Where? is input 3 of a union" }).focus();
    await user.keyboard("{Enter}{Delete}");
    const union = onChange.mock.lastCall?.[0].nodes.both;
    expect(union?.template === "union" && union.content.allOf).toEqual([
      { node: "pain", option: "investors" },
      { node: "kinds", option: "calls" },
    ]);

    onChange.mockClear();
    const last = screen.getByRole("group", {
      name: "“Calls” on Where? is input 2 of a union. A union needs two inputs: delete the union instead",
    });
    last.focus();
    await user.keyboard("{Enter}{Delete}");
    expect(onChange).not.toHaveBeenCalled();
  });

  it("adds a union of two options, wired to a variation, from Add union", async () => {
    const { onChange, onSelect, user } = host(withUnion());
    await card("Pitches");
    await user.click(screen.getByRole("button", { name: "Add union" }));
    const dialog = screen.getByRole("dialog", { name: "Add a union" });
    await user.selectOptions(
      within(dialog).getByRole("combobox", { name: "First option" }),
      "Where?: Talks",
    );
    await user.selectOptions(
      within(dialog).getByRole("combobox", { name: "Second option" }),
      "What's hard?: Interviews",
    );
    await user.selectOptions(
      within(dialog).getByRole("combobox", { name: "Then show" }),
      "Pitches: variation base",
    );
    await user.click(within(dialog).getByRole("button", { name: "Add union" }));
    const next = onChange.mock.lastCall?.[0];
    expect(next?.nodes["union"]).toMatchObject({
      template: "union",
      content: {
        allOf: [
          { node: "kinds", option: "talks" },
          { node: "pain", option: "interviews" },
        ],
      },
    });
    expect(next?.edges).toContainEqual({
      from: "union",
      exit: "out",
      to: "pitch",
      variant: "base",
    });
    expect(onSelect).toHaveBeenLastCalledWith("union");
  });
});

describe("FunnelCanvas routers", () => {
  it("adds a router after the selected screen, wired from its open exit, and opens it", async () => {
    const onChange = vi.fn<(def: FunnelDefinitionV2) => void>();
    const onOpen = vi.fn<(id: string) => void>();
    render(
      <div style={{ width: 1000, height: 700 }}>
        <FunnelCanvas
          definition={funnel()}
          onChange={onChange}
          selectedId="interview"
          onSelect={() => {}}
          onOpen={onOpen}
        />
      </div>,
    );
    await card("Interviews");
    await userEvent.click(screen.getByRole("button", { name: "Add router" }));
    const next = onChange.mock.lastCall?.[0];
    expect(next?.nodes.router).toMatchObject({ template: "router" });
    expect(next?.edges).toContainEqual({ from: "interview", exit: "next", to: "router" });
    expect(onOpen).toHaveBeenCalledWith("router");
  });

  it("draws a router as a card with a handle per rule and Else", async () => {
    const def = funnel();
    def.nodes.route = {
      template: "router",
      content: {
        rules: [{ id: "has-goal", when: { answer: "goal", op: "answered" }, label: "Has a goal" }],
      },
    };
    def.edges.push({ from: "interview", exit: "next", to: "route" });
    setup(null, def);
    const router = await screen.findByRole("group", {
      name: (name) => name.startsWith("Router: Has a goal, Else"),
    });
    expect(within(router).getByText("Router · first match")).toBeInTheDocument();
    expect(within(router).getByRole("button", { name: "Connect exit “Has a goal”" })).toBeVisible();
    expect(within(router).getByRole("button", { name: "Connect exit “Else”" })).toBeVisible();
  });
});

describe("FunnelCanvas A/B splits", () => {
  it("adds a 50/50 split and opens it; draws each branch with its share", async () => {
    const onChange = vi.fn<(def: FunnelDefinitionV2) => void>();
    const onOpen = vi.fn<(id: string) => void>();
    render(
      <div style={{ width: 1000, height: 700 }}>
        <FunnelCanvas
          definition={funnel()}
          onChange={onChange}
          selectedId="interview"
          onSelect={() => {}}
          onOpen={onOpen}
        />
      </div>,
    );
    await card("Interviews");
    await userEvent.click(screen.getByRole("button", { name: "Add A/B split" }));
    const next = onChange.mock.lastCall?.[0];
    expect(next?.nodes.split).toMatchObject({ template: "split" });
    expect(next?.edges).toContainEqual({ from: "interview", exit: "next", to: "split" });
    expect(onOpen).toHaveBeenCalledWith("split");
  });

  it("draws a split as a card with a handle per branch", async () => {
    const def = funnel();
    def.nodes.test = {
      template: "split",
      content: {
        branches: [
          { id: "a", label: "Weekly", weight: 70 },
          { id: "b", label: "Monthly", weight: 30 },
        ],
      },
    };
    setup(null, def);
    const split = await screen.findByRole("group", {
      name: (name) => name.startsWith("A/B split: Weekly · 70%, Monthly · 30%"),
    });
    expect(
      within(split).getByRole("button", { name: "Connect exit “Weekly · 70%”" }),
    ).toBeVisible();
  });
});

describe("FunnelCanvas insights overlay", () => {
  it("shows each split branch's visitors, sign-ups and purchases", async () => {
    const def = funnel();
    def.nodes.test = {
      template: "split",
      content: {
        branches: [
          { id: "a", label: "Weekly", weight: 50 },
          { id: "b", label: "Monthly", weight: 50 },
        ],
      },
    };
    render(
      <div style={{ width: 1000, height: 700 }}>
        <FunnelCanvas
          definition={def}
          onChange={() => {}}
          selectedId={null}
          onSelect={() => {}}
          insights={{
            days: 30,
            since: "2026-11-01T00:00:00.000Z",
            sessions: 10,
            nodes: { test: { sessions: 10 } },
            edges: [],
            splits: { test: { a: { visitors: 8, signups: 4, purchases: 2 } } },
          }}
        />
      </div>,
    );
    const split = await screen.findByRole("group", { name: (n) => n.startsWith("A/B split") });
    const table = within(split).getByRole("table", { name: "Results per branch" });
    const weekly = within(table).getByRole("row", { name: /Weekly/ });
    expect(weekly).toHaveTextContent("Weekly84 (50%)2 (25%)");
    expect(within(table).getByRole("row", { name: /Monthly/ })).toHaveTextContent(
      "Monthly00 (—)0 (—)",
    );
    expect(within(split).getByText("10 visitors")).toBeInTheDocument();
  });
});

describe("FunnelCanvas Add union", () => {
  it("offers only screens (and their variations) as what the union shows", async () => {
    const def = funnel();
    def.nodes.route = {
      template: "router",
      content: { rules: [{ id: "has-goal", when: { answer: "goal", op: "answered" } }] },
    };
    def.nodes.test = {
      template: "split",
      content: {
        branches: [
          { id: "a", label: "A", weight: 50 },
          { id: "b", label: "B", weight: 50 },
        ],
      },
    };
    const { user } = setup(null, def);
    await card("Pitches");
    await user.click(screen.getByRole("button", { name: "Add union" }));
    const dialog = screen.getByRole("dialog", { name: "Add a union" });
    const targets = within(within(dialog).getByRole("combobox", { name: "Then show" }))
      .getAllByRole("option")
      .map((o) => o.textContent);
    expect(targets).toContain("Pitches");
    expect(targets).not.toContain("Router");
    expect(targets).not.toContain("A/B split");
  });
});
