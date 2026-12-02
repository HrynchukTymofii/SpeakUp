// @vitest-environment jsdom
import { BlockScreenContentSchema, type FunnelBlockType } from "@speakup/shared";
import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { Player } from "../player/Player";
import { smallFunnel } from "../player/test-funnel";
import { BlockScreen, type BlockScreenProps } from "../screen/BlockScreen";
import { BLOCK_COMPONENTS } from "./index";

/** One block of every type (a custom block draws whatever the app registers for it). */
const everyBlock = BlockScreenContentSchema.parse({
  blocks: [
    { type: "heading", id: "h", text: "A *bright* title" },
    { type: "text", id: "t", text: "Read the [terms](/legal/terms)", icon: "lock" },
    { type: "image", id: "img", image: { src: "/img/a.png", alt: "A face" } },
    { type: "video", id: "vid", src: "/clips/a.mp4", alt: "A clip" },
    {
      type: "options",
      id: "o",
      mode: "single",
      question: { key: "pick" },
      options: [{ id: "a", value: "a", label: "Option A", icon: "star" }],
    },
    {
      type: "input",
      id: "in",
      kind: "text",
      label: "Your name",
      question: { key: "name" },
      maxLength: 20,
    },
    {
      type: "chart",
      id: "c",
      kind: "growth",
      startLabel: "Now",
      endLabel: "Then",
      axisLabels: ["W1", "W4"],
    },
    { type: "progress", id: "p", style: "bar", items: ["Reading your answers"], durationMs: 3000 },
    { type: "spacer", id: "s", height: 12 },
    { type: "custom", id: "cu", component: "own_voice_figure", props: {} },
    { type: "row", id: "r", blocks: [{ type: "text", id: "rt", text: "In a row" }] },
    {
      type: "stack",
      id: "st",
      background: "dark",
      blocks: [{ type: "text", id: "stt", text: "In a card" }],
    },
    { type: "button", id: "b", label: "Continue", icon: "arrow-right", action: { type: "next" } },
  ],
});

function props(over: Partial<BlockScreenProps> = {}): BlockScreenProps {
  return {
    nodeId: "screen",
    content: everyBlock,
    answers: {},
    setAnswer: vi.fn(),
    onSubmit: vi.fn(),
    fill: (text) => text,
    sessionId: "session-12345",
    onEvent: vi.fn(),
    custom: { own_voice_figure: () => <p>Own voice figure</p> },
    ...over,
  };
}

beforeEach(() => {
  localStorage.clear();
  window.scrollTo = vi.fn() as unknown as typeof window.scrollTo;
});

describe("blocks", () => {
  it("has a component for every block type", () => {
    const types: FunnelBlockType[] = [
      "heading",
      "text",
      "image",
      "video",
      "button",
      "options",
      "input",
      "chart",
      "progress",
      "spacer",
      "custom",
      "row",
      "stack",
    ];
    expect(Object.keys(BLOCK_COMPONENTS).sort()).toEqual([...types].sort());
  });

  it("renders every block type", () => {
    const { container } = render(<BlockScreen {...props()} />);
    expect(screen.getByRole("heading", { name: "A bright title" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "terms" })).toHaveAttribute("href", "/legal/terms");
    expect(screen.getByRole("img", { name: "A face" })).toHaveAttribute("src", "/img/a.png");
    expect(container.querySelector("video")).toHaveAttribute("aria-label", "A clip");
    expect(screen.getByRole("radio", { name: "Option A" })).toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "Your name" })).toBeInTheDocument();
    expect(screen.getByRole("img", { name: /Now.*Then/ })).toBeInTheDocument();
    expect(screen.getByRole("progressbar")).toBeInTheDocument();
    expect(container.querySelector('[data-block-id="s"]')).toHaveStyle({ height: "12px" });
    expect(screen.getByText("Own voice figure")).toBeInTheDocument();
    expect(screen.getByText("In a row")).toBeInTheDocument();
    expect(screen.getByText("In a card")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Continue" })).toBeInTheDocument();
    // Never emoji: icons are line drawings, hidden from screen readers.
    expect(container.textContent).not.toMatch(/\p{Extended_Pictographic}/u);
  });

  it("puts answers into text only as plain text", () => {
    const content = BlockScreenContentSchema.parse({
      blocks: [{ type: "text", id: "t", text: "Hi {{q:name}}" }],
    });
    render(
      <BlockScreen {...props({ content, fill: (t) => t.replace("{{q:name}}", "[x](/y)") })} />,
    );
    expect(screen.queryByRole("link")).toBeNull();
    expect(screen.getByText("Hi [x](/y)")).toBeInTheDocument();
  });

  it("single option is a radio with an accessible name and advances through its exit", async () => {
    const user = userEvent.setup();
    render(<Player definition={smallFunnel} storageKey="test-blocks:progress:x" />);
    const extravert = screen.getByRole("radio", { name: "Extravert" });
    expect(extravert).toHaveAttribute("aria-checked", "false");
    await user.click(extravert);
    // "extro" is wired to the "loud" screen; "intro" would go to "topics".
    expect(await screen.findByRole("heading", { name: "Loud and proud" })).toBeInTheDocument();
  });

  it("multi respects max; Continue disabled until one pick", async () => {
    const user = userEvent.setup();
    const node = smallFunnel.nodes.topics;
    const content = BlockScreenContentSchema.parse(node && "content" in node && node.content);
    let answers: Record<string, string[]> = {};
    const onSubmit = vi.fn();
    const draw = () => <BlockScreen {...props({ content, answers, setAnswer, onSubmit })} />;
    const setAnswer = vi.fn((key: string, value: unknown) => {
      answers = { ...answers, [key]: value as string[] };
      view.rerender(draw());
    });
    const view = render(draw());

    const go = screen.getByRole("button", { name: "Continue" });
    expect(go).toBeDisabled();
    await user.click(screen.getByRole("checkbox", { name: "Pace" }));
    expect(go).toBeEnabled();
    await user.click(screen.getByRole("checkbox", { name: "Fillers" }));
    const volume = screen.getByRole("checkbox", { name: "Volume" });
    expect(volume).toHaveAttribute("aria-disabled", "true");
    await user.click(volume);
    expect(answers.topics).toEqual(["pace", "fillers"]);

    await user.click(go);
    expect(onSubmit).toHaveBeenCalledWith({});
  });
});

describe("date pick", () => {
  const withDate = BlockScreenContentSchema.parse({
    blocks: [
      { type: "heading", id: "h", text: "When is it?" },
      {
        type: "options",
        id: "when",
        mode: "single",
        autoAdvance: true,
        question: { key: "when" },
        options: [{ id: "date", value: "date", label: "Pick a date", pickDate: true }],
      },
    ],
  });

  it("moves on only once the date is a whole, sane one, not while the year is half typed", () => {
    const onSubmit = vi.fn();
    const answers: Record<string, string> = { when: "date" };
    const setAnswer = vi.fn((key: string, value: unknown) => {
      if (typeof value === "string") answers[key] = value;
    });
    render(<BlockScreen {...props({ content: withDate, answers, setAnswer, onSubmit })} />);
    const input = screen.getByLabelText("Pick a date");
    // What a browser reports while the year is typed digit by digit.
    for (const partial of ["0002-03-04", "0020-03-04", "0202-03-04"]) {
      fireEvent.change(input, { target: { value: partial } });
    }
    expect(onSubmit).not.toHaveBeenCalled();
    fireEvent.change(input, { target: { value: "2027-03-04" } });
    expect(onSubmit).toHaveBeenCalledTimes(1);
  });
});

describe("email error", () => {
  it("is linked to the field, so a screen reader reads it with the field", () => {
    const content = BlockScreenContentSchema.parse({
      blocks: [
        { type: "heading", id: "h", text: "Your email" },
        { type: "input", id: "email", kind: "email", label: "Email" },
        { type: "button", id: "go", label: "Go", action: { type: "next" } },
      ],
    });
    render(<BlockScreen {...props({ content })} />);
    const input = screen.getByLabelText("Email");
    fireEvent.change(input, { target: { value: "ana@" } });
    fireEvent.blur(input);
    expect(input).toHaveAccessibleDescription("Check the email address");
  });
});
