// @vitest-environment jsdom
import type { FunnelDefinitionV2 } from "@speakup/shared";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { blockFunnel } from "./block-test-funnel";
import { testFunnel } from "./graph-test-funnel";
import { ScreenInspector } from "./screen-inspector";

// The image slot lists the uploaded media (media.test.tsx covers uploading and picking).
vi.mock("@/lib/use-admin-api", () => ({
  useApi: () => ({ getAdminAssets: async () => ({ assets: [] }) }),
}));

// jsdom has no showModal()/close() ("Edit as JSON" is a native <dialog>): these toggle `open`.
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

/** The inspector inside a page that keeps the definition, as the editor will. */
function setup(selectedId: string | null, definition: FunnelDefinitionV2 = testFunnel()) {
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
  return { onChange, last, user: userEvent.setup() };
}

describe("ScreenInspector", () => {
  it("asks for a screen when none is selected", () => {
    setup(null);
    expect(screen.getByText("Select a screen on the canvas to edit it.")).toBeInTheDocument();
  });

  it("names the screen for the library; left empty, it's called by its heading", async () => {
    const { last, user } = setup("goal");
    const name = screen.getByRole("textbox", { name: "Name in the library" });
    expect(name).toHaveValue("");
    expect(name).toHaveAttribute("placeholder", "What's your goal?");
    await user.type(name, "Goal question");
    expect(last()?.nodes.goal?.name).toBe("Goal question");
    await user.clear(name);
    expect(last()?.nodes.goal).not.toHaveProperty("name");
  });

  it("edits the heading and subtitle", async () => {
    const { last, user } = setup("goal");
    const heading = screen.getByRole("textbox", { name: "Heading" });
    await user.clear(heading);
    await user.type(heading, "Why now?");
    expect(last()?.nodes.goal?.content).toMatchObject({ heading: "Why now?" });

    await user.type(screen.getByRole("textbox", { name: "Subtitle (optional)" }), "Pick one");
    expect(last()?.nodes.goal?.content).toMatchObject({ subtitle: "Pick one" });
    await user.clear(screen.getByRole("textbox", { name: "Subtitle (optional)" }));
    expect(last()?.nodes.goal?.content).not.toHaveProperty("subtitle");
  });

  it("shows a slot's error inline and keeps the funnel as it was", async () => {
    const { onChange, last, user } = setup("goal");
    const heading = screen.getByRole("textbox", { name: "Heading" });
    await user.clear(heading);
    expect(heading).toHaveAttribute("aria-invalid", "true");
    expect(heading).toHaveAccessibleDescription("Can't be empty");
    // Nothing invalid reaches the page: it still has the heading as it was.
    expect(onChange).not.toHaveBeenCalled();

    // `{{` types one brace. Only the first brace on the way is valid text.
    await user.type(heading, "{{{{name}}");
    expect(heading).toHaveAccessibleDescription("Unknown placeholder {{name}}");
    expect(last()?.nodes.goal?.content).toMatchObject({ heading: "{" });
  });

  it("shows errors that aren't about one field under the form", async () => {
    const { user } = setup("intro");
    await user.clear(screen.getByRole("textbox", { name: "Body" }));
    expect(screen.getByRole("alert")).toHaveTextContent(
      "A statement needs a heading and body, or a personalizer",
    );
  });

  it("picks the mascot's mood", async () => {
    const { last, user } = setup("goal");
    const mood = screen.getByRole("combobox", { name: "Mascot" });
    await user.selectOptions(mood, "Happy");
    expect(last()?.nodes.goal?.content).toMatchObject({ mascot: "happy" });
    await user.selectOptions(mood, "No mascot");
    expect(last()?.nodes.goal?.content).not.toHaveProperty("mascot");
  });

  it("sets an image with its alt text, and checks the path", async () => {
    const { last, user } = setup("goal");
    const src = screen.getByRole("textbox", { name: "Or an image on this site" });
    await user.type(src, "photo.png");
    expect(src).toHaveAccessibleDescription(/Use an image path on this site/);
    await user.clear(src);
    await user.type(src, "/funnel/coach.png");
    await user.type(screen.getByRole("textbox", { name: "Alt text" }), "A coach");
    expect(last()?.nodes.goal?.content).toMatchObject({
      image: { src: "/funnel/coach.png", alt: "A coach" },
    });
    await user.clear(src);
    expect(last()?.nodes.goal?.content).not.toHaveProperty("image");
  });

  it("edits the button label", async () => {
    const { last, user } = setup("where");
    await user.type(screen.getByRole("textbox", { name: "Button label (optional)" }), "Next");
    expect(last()?.nodes.where?.content).toMatchObject({ buttonLabel: "Next" });
  });

  it("adds, renames, reorders and removes options", async () => {
    const { last, user } = setup("goal");
    const options = () => last()?.nodes.goal?.content;

    await user.click(screen.getByRole("button", { name: "Add option" }));
    expect(options()).toMatchObject({
      options: [
        { id: "pitching" },
        { id: "meetings" },
        { id: "option", value: "option", label: "Option 3" },
      ],
    });

    const list = screen.getByRole("list", { name: "Options" });
    const third = within(list).getByRole("textbox", { name: "Option 3" });
    await user.clear(third);
    await user.type(third, "Calls");
    await user.click(within(list).getByRole("button", { name: "Move “Calls” up" }));
    expect(options()).toMatchObject({
      options: [{ id: "pitching" }, { id: "option", label: "Calls" }, { id: "meetings" }],
    });

    await user.click(within(list).getByRole("button", { name: "Remove “Pitching”" }));
    expect(options()).toMatchObject({ options: [{ id: "option" }, { id: "meetings" }] });
  });

  it("drops a removed option from the routing rules that name it", async () => {
    const { last, user } = setup("where");
    await user.click(screen.getByRole("button", { name: "Remove “Calls”" }));
    expect(last()?.nodes.where?.content).toMatchObject({
      route: { rules: [{ exit: "route", when: ["talks"] }] },
    });
    await user.click(screen.getByRole("button", { name: "Remove “Talks”" }));
    // A rule naming no option left can't route anything: it goes, and so does routing.
    expect(last()?.nodes.where?.content).not.toHaveProperty("route");
  });

  it("edits a list of lines", async () => {
    const { last, user } = setup("lesson");
    await user.click(screen.getByRole("button", { name: "Add takeaway" }));
    const list = screen.getByRole("list", { name: "Takeaways" });
    await user.type(within(list).getByRole("textbox", { name: "Takeaway 2" }), "Pause");
    expect(last()?.nodes.lesson?.content).toMatchObject({ takeaways: ["Breathe", "Pause"] });
    await user.clear(screen.getByRole("spinbutton", { name: "Continue unlocks after (seconds)" }));
    await user.type(
      screen.getByRole("spinbutton", { name: "Continue unlocks after (seconds)" }),
      "45",
    );
    expect(last()?.nodes.lesson?.content).toMatchObject({ unlockAfterSec: 45 });
  });

  it("says when a screen's copy is built in", () => {
    setup("signup", {
      version: 2,
      start: "signup",
      nodes: { signup: { template: "auth_gate", content: {} } },
      edges: [],
    });
    expect(screen.getByRole("heading", { name: "Sign-up" })).toBeInTheDocument();
    expect(screen.getByText(/built in/)).toBeInTheDocument();
    // Only its name in the library can be changed.
    expect(screen.getAllByRole("textbox")).toHaveLength(1);
    expect(screen.getByRole("textbox", { name: "Name in the library" })).toBeInTheDocument();
  });
});

describe("ScreenInspector: a block screen", () => {
  it("lists its blocks to edit, and still names it for the library", async () => {
    const { last, user } = setup("hello", blockFunnel());
    expect(screen.getByRole("heading", { name: "Block screen" })).toBeInTheDocument();
    const blocks = screen.getByRole("list", { name: "Blocks" });
    const items = within(blocks).getAllByRole("button", { pressed: false });
    expect(items.map((item) => item.textContent)).toEqual([
      "ButtonSkip it → exit “skip”",
      "ButtonLet's go → Continue",
    ]);
    // The first block is open in the block inspector (block-inspector.test.tsx).
    expect(within(blocks).getByRole("button", { pressed: true })).toHaveTextContent(
      "HeadingSpeak up *today*",
    );
    expect(screen.getByRole("region", { name: "Heading block" })).toBeInTheDocument();
    await user.type(screen.getByRole("textbox", { name: "Name in the library" }), "Hello");
    expect(last()?.nodes.hello?.name).toBe("Hello");
  });

  it("names each question's key and its options", () => {
    setup("kind", blockFunnel());
    const blocks = screen.getByRole("list", { name: "Blocks" });
    expect(blocks).toHaveTextContent("One answer, “kind”, routes by answer: Introvert, Extrovert");
  });

  it("edits the funnel as JSON, checked by the shared schema with each error's path", async () => {
    const { last, user } = setup("kind", blockFunnel());
    await user.click(screen.getByRole("button", { name: "Edit as JSON" }));
    const dialog = screen.getByRole("dialog", { name: "Funnel JSON" });
    const text = within(dialog).getByRole("textbox", { name: "The draft, as JSON" });
    const json = JSON.parse((text as HTMLTextAreaElement).value) as FunnelDefinitionV2;
    expect(json.theme).toEqual(blockFunnel().theme);

    // A heading can't be empty: refused, with where it is.
    const broken = structuredClone(json);
    const kind = broken.nodes.kind;
    if (kind?.template !== "blocks") throw new Error("kind");
    const [heading] = kind.content.blocks;
    if (heading?.type !== "heading") throw new Error("heading");
    heading.text = "";
    fireEvent.change(text, { target: { value: JSON.stringify(broken) } });
    await user.click(within(dialog).getByRole("button", { name: "Apply" }));
    expect(within(dialog).getByRole("alert")).toHaveTextContent(
      /^nodes\.kind\.content\.blocks\.0\.text: /,
    );
    expect(last()).toBeUndefined();

    heading.text = "Which are you?";
    fireEvent.change(text, { target: { value: JSON.stringify(broken) } });
    await user.click(within(dialog).getByRole("button", { name: "Apply" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    const applied = last()?.nodes.kind;
    expect(applied?.template === "blocks" && applied.content.blocks[0]).toMatchObject({
      text: "Which are you?",
    });
    expect(last()?.theme).toEqual(blockFunnel().theme);
  });
});
