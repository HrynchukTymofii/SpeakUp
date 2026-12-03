// @vitest-environment jsdom
import {
  blockContrastIssues,
  FUNNEL_SCREEN_LIBRARY,
  FunnelDraftDefinitionV2Schema,
  missingScreens,
  PublishableFunnelDefinitionSchema,
  toV2,
  type FunnelDefinitionV2,
} from "@speakup/shared";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { unmutedV1 } from "./graph/fixtures/unmuted-v1-blocks";
import { MissingScreens, usePublishGate } from "./publish-check";

// jsdom has no showModal()/close(): the same stand-ins as components/dialog.test.tsx.
beforeAll(() => {
  const proto = HTMLDialogElement.prototype;
  if (typeof proto.showModal !== "function") {
    proto.showModal = function (this: HTMLDialogElement) {
      this.setAttribute("open", "");
    };
  }
  if (typeof proto.close !== "function") {
    proto.close = function (this: HTMLDialogElement) {
      if (!this.hasAttribute("open")) return;
      this.removeAttribute("open");
      this.dispatchEvent(new Event("close"));
    };
  }
});

afterEach(() => vi.clearAllMocks());

/** The library's screens as a chain, the graph a list plays as. */
const order = (...ids: string[]): FunnelDefinitionV2 =>
  toV2({
    version: 1,
    steps: ids.map((id) => {
      const found = FUNNEL_SCREEN_LIBRARY.find((s) => s.id === id);
      if (!found) throw new Error(`no screen ${id}`);
      return found;
    }),
  });

/** COMPLETE, but "Calls" on the first question skips everything after it. */
function oneBranchMissesSignUp(): FunnelDefinitionV2 {
  const def = order("goal", "mic", "exercise", "auth", "paywall");
  const goal = def.nodes.goal;
  if (goal?.template !== "single_choice" || !Array.isArray(goal.content.options)) {
    throw new Error("goal is a single choice");
  }
  def.nodes.goal = { ...goal, content: { ...goal.content, routeByAnswer: true } };
  def.nodes.bye = { template: "statement", content: { heading: "Bye", body: "Later" } };
  const [first, ...rest] = goal.content.options;
  def.edges = def.edges.filter((e) => e.from !== "goal");
  if (first) def.edges.push({ from: "goal", exit: first.id, to: "bye" });
  for (const option of rest) def.edges.push({ from: "goal", exit: option.id, to: "mic" });
  return def;
}

const NO_SIGN_UP = order("goal", "mic", "exercise");
const NO_PAYWALL = order("goal", "mic", "exercise", "auth");
const COMPLETE = order("goal", "mic", "exercise", "auth", "paywall");

/** The editor's Publish button, going through the gate. */
function Harness({
  definition,
  onPublish,
  onAddPaywall = () => {},
  slug = "spring",
}: {
  definition: FunnelDefinitionV2;
  onPublish: () => void;
  onAddPaywall?: () => void;
  slug?: string;
}) {
  const { requestPublish, dialog } = usePublishGate({
    slug,
    definition,
    onPublish,
    onAddPaywall,
  });
  return (
    <>
      <button type="button" onClick={requestPublish}>
        Publish
      </button>
      {dialog}
    </>
  );
}

describe("usePublishGate", () => {
  it("blocks publishing without a sign-up screen", async () => {
    const onPublish = vi.fn();
    render(<Harness definition={NO_SIGN_UP} onPublish={onPublish} />);
    await userEvent.click(screen.getByRole("button", { name: "Publish" }));

    const dialog = screen.getByRole("dialog");
    expect(dialog).toHaveTextContent(
      "You forgot to add a sign-up screen. You can't publish without it.",
    );
    expect(screen.getAllByRole("button", { hidden: true })).toHaveLength(2); // Publish + Got it
    const gotIt = screen.getByRole("button", { name: "Got it" });
    expect(gotIt).toHaveClass("btn", "btn-primary");
    expect(gotIt).toHaveFocus();

    await userEvent.click(gotIt);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(onPublish).not.toHaveBeenCalled();
  });

  it("blocks publishing while some path misses sign-up, and says so", async () => {
    const onPublish = vi.fn();
    render(<Harness definition={oneBranchMissesSignUp()} onPublish={onPublish} />);
    await userEvent.click(screen.getByRole("button", { name: "Publish" }));
    const dialog = screen.getByRole("dialog", { name: "A path misses the sign-up screen" });
    expect(dialog).toHaveTextContent(/Some paths don't reach a sign-up screen/);
    await userEvent.click(screen.getByRole("button", { name: "Got it" }));
    expect(onPublish).not.toHaveBeenCalled();
  });

  it("warns about a missing paywall: Publish anyway publishes", async () => {
    const onPublish = vi.fn();
    const onAddPaywall = vi.fn();
    render(<Harness definition={NO_PAYWALL} onPublish={onPublish} onAddPaywall={onAddPaywall} />);
    await userEvent.click(screen.getByRole("button", { name: "Publish" }));

    expect(screen.getByRole("dialog")).toHaveTextContent("There's no paywall. Add one?");
    const add = screen.getByRole("button", { name: "Add paywall" });
    expect(add).toHaveClass("btn", "btn-primary");
    expect(add).toHaveFocus();
    const anyway = screen.getByRole("button", { name: "Publish anyway" });
    expect(anyway).toHaveClass("btn", "btn-secondary");

    await userEvent.click(anyway);
    expect(onPublish).toHaveBeenCalledTimes(1);
    expect(onAddPaywall).not.toHaveBeenCalled();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("warns about a missing paywall: Add paywall adds it and doesn't publish", async () => {
    const onPublish = vi.fn();
    const onAddPaywall = vi.fn();
    render(<Harness definition={NO_PAYWALL} onPublish={onPublish} onAddPaywall={onAddPaywall} />);
    await userEvent.click(screen.getByRole("button", { name: "Publish" }));
    await userEvent.click(screen.getByRole("button", { name: "Add paywall" }));

    expect(onAddPaywall).toHaveBeenCalledTimes(1);
    expect(onPublish).not.toHaveBeenCalled();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("publishes straight away when sign-up and paywall are there", async () => {
    const onPublish = vi.fn();
    render(<Harness definition={COMPLETE} onPublish={onPublish} />);
    await userEvent.click(screen.getByRole("button", { name: "Publish" }));

    expect(onPublish).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
});

describe("usePublishGate: block funnels", () => {
  const BLOCKS_WARNING = "Block funnels don't play at /f yet.";

  it("the pasted Unmuted v1 block funnel is a valid draft that passes the publish checks", () => {
    const def = unmutedV1();
    expect(FunnelDraftDefinitionV2Schema.parse(def)).toEqual(def);
    expect(PublishableFunnelDefinitionSchema.safeParse(def).error?.issues).toBeUndefined();
    expect(missingScreens(def)).toEqual([]);
    expect(blockContrastIssues(def)).toEqual([]);
  });

  it("won't publish text that is hard to read, and says where", async () => {
    const def = unmutedV1();
    const [id, node] = Object.entries(def.nodes).find(([, n]) => n.template === "blocks") ?? [];
    if (!id || node?.template !== "blocks") throw new Error("Unmuted v1 has block screens");
    def.nodes[id] = {
      ...node,
      content: {
        ...node.content,
        background: "dark",
        blocks: [
          { type: "heading", id: "unreadable", text: "Hi", color: "text" },
          ...node.content.blocks,
        ],
      },
    };
    const onPublish = vi.fn();
    render(<Harness definition={def} onPublish={onPublish} />);
    await userEvent.click(screen.getByRole("button", { name: "Publish" }));

    const dialog = screen.getByRole("dialog", { name: "Some text is hard to read" });
    expect(dialog).toHaveTextContent(`Screen “${id}”`);
    expect(dialog).toHaveTextContent(/Heading "text" on "dark" has contrast 1\.\d\d:1/);
    const gotIt = screen.getByRole("button", { name: "Got it" });
    expect(gotIt).toHaveFocus();
    await userEvent.click(gotIt);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(onPublish).not.toHaveBeenCalled();
  });

  it("warns that a block funnel doesn't play at /f yet; Publish anyway publishes", async () => {
    const onPublish = vi.fn();
    render(<Harness definition={unmutedV1()} onPublish={onPublish} />);
    await userEvent.click(screen.getByRole("button", { name: "Publish" }));
    const dialog = screen.getByRole("dialog", { name: BLOCKS_WARNING });
    // It says what visitors get meanwhile, at this funnel's own address.
    expect(dialog).toHaveTextContent("/f/spring will show a 404 until block funnels are served.");
    // The safe choice has the focus.
    expect(screen.getByRole("button", { name: "Cancel" })).toHaveFocus();
    expect(onPublish).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole("button", { name: "Publish anyway" }));
    expect(onPublish).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("says /f/main keeps the bundled funnel, not a 404, for main", async () => {
    render(<Harness definition={unmutedV1()} onPublish={vi.fn()} slug="main" />);
    await userEvent.click(screen.getByRole("button", { name: "Publish" }));
    const dialog = screen.getByRole("dialog", { name: BLOCKS_WARNING });
    expect(dialog).toHaveTextContent(
      "/f/main keeps showing the bundled funnel until block funnels are served.",
    );
    expect(dialog).not.toHaveTextContent("404");
  });

  it("Cancel doesn't publish", async () => {
    const onPublish = vi.fn();
    render(<Harness definition={unmutedV1()} onPublish={onPublish} />);
    await userEvent.click(screen.getByRole("button", { name: "Publish" }));
    await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(onPublish).not.toHaveBeenCalled();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("warns after the paywall question too, when publishing anyway", async () => {
    const def = unmutedV1();
    delete def.nodes.paywall;
    def.edges = def.edges.filter((edge) => edge.to !== "paywall");
    const onPublish = vi.fn();
    render(<Harness definition={def} onPublish={onPublish} />);
    await userEvent.click(screen.getByRole("button", { name: "Publish" }));
    await userEvent.click(screen.getByRole("button", { name: "Publish anyway" }));
    expect(screen.getByRole("dialog", { name: BLOCKS_WARNING })).toBeInTheDocument();
    expect(onPublish).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole("button", { name: "Publish anyway" }));
    expect(onPublish).toHaveBeenCalledTimes(1);
  });

  it("doesn't warn for a funnel of template screens", async () => {
    const onPublish = vi.fn();
    render(<Harness definition={COMPLETE} onPublish={onPublish} />);
    await userEvent.click(screen.getByRole("button", { name: "Publish" }));
    expect(screen.queryByRole("dialog", { name: BLOCKS_WARNING })).toBeNull();
    expect(onPublish).toHaveBeenCalledTimes(1);
  });
});

describe("MissingScreens", () => {
  it("lists what's missing: sign-up needed to publish, the paywall suggested", () => {
    render(<MissingScreens definition={NO_SIGN_UP} />);
    const items = screen.getAllByRole("listitem");
    expect(items).toHaveLength(2);
    expect(items[0]).toHaveTextContent(/sign-up/i);
    expect(items[0]).toHaveTextContent(/needed to publish/i);
    expect(items[1]).toHaveTextContent(/paywall/i);
    expect(items[1]).toHaveTextContent(/suggested/i);
    expect(items[1]).not.toHaveTextContent(/needed to publish/i);
  });

  it("only suggests the paywall when sign-up is there", () => {
    render(<MissingScreens definition={NO_PAYWALL} />);
    const items = screen.getAllByRole("listitem");
    expect(items).toHaveLength(1);
    expect(items[0]).toHaveTextContent(/paywall/i);
  });

  it("says when the screen is there but some paths miss it", () => {
    render(<MissingScreens definition={oneBranchMissesSignUp()} />);
    const items = screen.getAllByRole("listitem");
    expect(items[0]).toHaveTextContent(/Some paths don't reach a sign-up screen/);
  });

  it("renders nothing for a complete funnel", () => {
    const { container } = render(<MissingScreens definition={COMPLETE} />);
    expect(container).toBeEmptyDOMElement();
  });
});
