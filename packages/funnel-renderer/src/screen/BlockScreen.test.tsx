// @vitest-environment jsdom
import { BlockScreenContentSchema } from "@speakup/shared";
import { act, cleanup as cleanupScreen, fireEvent, render, screen } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import type { CustomBlockProps } from "../custom";
import { BlockScreen, type BlockScreenProps } from "./BlockScreen";

function draw(blocks: unknown[], over: Partial<BlockScreenProps> = {}) {
  const content = over.content ?? BlockScreenContentSchema.parse({ blocks });
  return render(
    <BlockScreen
      nodeId="screen"
      answers={{}}
      setAnswer={vi.fn()}
      onSubmit={vi.fn()}
      fill={(t) => t}
      sessionId="session-12345"
      onEvent={vi.fn()}
      {...over}
      content={content}
    />,
  );
}

const text = (id: string, t: string, extra: object = {}) => ({
  type: "text",
  id,
  text: t,
  ...extra,
});

describe("block screen layout", () => {
  it("auto pushes following blocks to the bottom", () => {
    const { container } = draw([
      text("top", "Top"),
      text("pinned", "Pinned", { margin: { top: "auto" } }),
      text("after", "After"),
    ]);
    const body = container.querySelector("[data-screen-body]");
    const pinned = container.querySelector('[data-block-id="pinned"]');
    const after = container.querySelector('[data-block-id="after"]');
    // The body is the flex column that fills the screen; the pinned block takes the free space
    // above it, and what follows it comes after it in the same column.
    expect(body?.className).toMatch(/body/);
    expect(pinned?.parentElement).toBe(body);
    expect(pinned).toHaveStyle({ marginTop: "auto" });
    expect(after?.parentElement).toBe(body);
    expect(pinned?.compareDocumentPosition(after as Node)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
  });

  it("maps px margin, padding and gap", () => {
    const { container } = draw([
      text("a", "A", { margin: { top: 8, left: 4 }, padding: { bottom: 12 } }),
      { type: "row", id: "r", gap: 24, blocks: [text("b", "B")] },
    ]);
    expect(container.querySelector('[data-block-id="a"]')).toHaveStyle({
      marginTop: "8px",
      marginLeft: "4px",
      paddingBottom: "12px",
    });
    expect(container.querySelector('[data-block-id="r"]')).toHaveStyle({ gap: "24px" });
  });

  it("stackOnMobile/fullBleed/expandOnDesktop classes", () => {
    const { container } = draw([
      { type: "row", id: "plain", blocks: [text("a", "A")] },
      {
        type: "row",
        id: "wide",
        fullBleed: true,
        expandOnDesktop: true,
        stackOnMobile: false,
        blocks: [text("b", "B")],
      },
    ]);
    const plain = container.querySelector('[data-block-id="plain"]')?.className ?? "";
    const wide = container.querySelector('[data-block-id="wide"]')?.className ?? "";
    // Rows stack on a phone unless told not to.
    expect(plain).toMatch(/stackOnMobile/);
    expect(plain).not.toMatch(/fullBleed|expandOnDesktop/);
    expect(wide).toMatch(/fullBleed/);
    expect(wide).toMatch(/expandOnDesktop/);
    expect(wide).not.toMatch(/stackOnMobile/);
  });

  it("draws a stack as a card on its background, text toned for it", () => {
    const { container } = draw([
      {
        type: "stack",
        id: "card",
        background: "dark",
        radius: "lg",
        border: true,
        blocks: [text("a", "A")],
      },
    ]);
    const card = container.querySelector('[data-block-id="card"]') as HTMLElement;
    expect(card.style.getPropertyValue("background-color")).toBe("var(--fb-color-dark)");
    expect(card.style.getPropertyValue("--fb-on")).toBe("var(--fb-color-darkText)");
    expect(card.style.getPropertyValue("border-radius")).toBe("20px");
    expect(card.className).toMatch(/bordered/);
  });

  it("a stack with no background is transparent: its text keeps the screen's tone", () => {
    const content = BlockScreenContentSchema.parse({
      background: "dark",
      blocks: [
        {
          type: "stack",
          id: "plain",
          blocks: [text("note", "A *quiet* note", { style: "small" })],
        },
      ],
    });
    const { container } = draw([], { content });
    // The tone a block reads is the nearest --fb-on-* set above it (CSS custom properties inherit).
    const tone = (el: Element | null, name: string): string | undefined => {
      for (let at = el as HTMLElement | null; at; at = at.parentElement) {
        const value = at.style?.getPropertyValue(name);
        if (value) return value;
      }
      return undefined;
    };
    const note = container.querySelector('[data-block-id="note"]');
    expect(tone(note, "--fb-on")).toBe("var(--fb-color-darkText)");
    expect(tone(note, "--fb-on-muted")).toBe("var(--fb-color-darkMutedText)");
    expect(tone(note, "--fb-on-accent")).toBe("var(--fb-color-darkAccent)");
  });

  it("draws an email's error in a colour that reads on the screen: danger on light, plain on dark", () => {
    // blocks.module.css .fieldError draws var(--fb-on-error); the publish check reads the same
    // tone (shared blockTone), so danger on a dark screen is never drawn.
    const css = readFileSync(join(process.cwd(), "src/blocks/blocks.module.css"), "utf8");
    expect(css).toMatch(/\.fieldError \{[^}]*color: var\(--fb-on-error\);/);
    const email = { type: "input", id: "mail", kind: "email" };
    const errorTone = (background?: string) => {
      cleanupScreen();
      const content = BlockScreenContentSchema.parse({
        blocks: [email, { type: "button", id: "go", label: "Continue", action: { type: "next" } }],
        ...(background ? { background } : {}),
      });
      const { container } = draw([], { content });
      const root = container.querySelector("[data-node-id]") as HTMLElement;
      return root.style.getPropertyValue("--fb-on-error");
    };
    expect(errorTone()).toBe("var(--fb-color-danger)");
    expect(errorTone("dark")).toBe("var(--fb-color-darkText)");
  });

  it("shows Back and the progress in the header", () => {
    draw([text("a", "A")], { onBack: vi.fn(), progress: 0.5 });
    expect(screen.getByRole("button", { name: "Back" })).toBeInTheDocument();
    expect(screen.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "50");
  });

  it("hides the header when the screen turns it off", () => {
    const content = BlockScreenContentSchema.parse({
      blocks: [text("a", "A")],
      chrome: { header: false },
    });
    draw([], { content, onBack: vi.fn(), progress: 0.5 });
    expect(screen.queryByRole("button", { name: "Back" })).toBeNull();
    expect(screen.queryByRole("progressbar")).toBeNull();
  });

  it("a chapter shows its name and a rail with a circle per chapter boundary", () => {
    draw([text("t", "Hi")], {
      onBack: vi.fn(),
      chapter: { label: "How you sound", index: 1, count: 4, fill: 0.5 },
    });
    expect(screen.getByText("How you sound")).toBeInTheDocument();
    const rail = screen.getByRole("progressbar");
    expect(rail).toHaveAttribute("aria-valuetext", "Stage 2 of 4: How you sound");
    expect(rail.querySelectorAll("[data-chapter-node]")).toHaveLength(5);
    expect(rail.querySelectorAll("[data-chapter-node='done']")).toHaveLength(2);
  });

  it("the logo takes the chapter name's place", () => {
    draw([text("t", "Hi")], {
      logo: <span>Logo</span>,
      chapter: { label: "Profile", index: 0, count: 4, fill: 0 },
    });
    expect(screen.getByText("Logo")).toBeInTheDocument();
    expect(screen.queryByText("Profile")).not.toBeInTheDocument();
    expect(screen.getByRole("progressbar")).toBeInTheDocument();
  });

  it("marks a dark screen's tone, so the app can paint the window around the column", () => {
    const { container } = draw([], {
      content: BlockScreenContentSchema.parse({ blocks: [text("t", "Hi")], background: "dark" }),
    });
    expect(container.querySelector("[data-node-id]")).toHaveAttribute("data-tone", "dark");
    cleanupScreen();
    const light = draw([text("t", "Hi")]);
    expect(light.container.querySelector("[data-node-id]")).toHaveAttribute("data-tone", "light");
  });

  it("names its questions by the title (the first h1), not a smaller lead-in above it", () => {
    draw([
      { type: "heading", id: "lead", text: "Think back.", level: 2 },
      { type: "heading", id: "title", text: "What was it?" },
      {
        type: "options",
        id: "pick",
        mode: "single",
        autoAdvance: true,
        question: { key: "it" },
        options: [{ id: "a", value: "a", label: "A" }],
      },
    ]);
    expect(screen.getByRole("radiogroup", { name: "What was it?" })).toBeInTheDocument();
  });
});

describe("reaction drawer", () => {
  const withReaction = [
    { type: "heading", id: "title", text: "Someone talks over you" },
    {
      type: "options",
      id: "pick",
      mode: "single",
      autoAdvance: true,
      question: { key: "over" },
      options: [
        { id: "stop", value: "stop", label: "I stop", reaction: { body: "Ouch." } },
        { id: "go", value: "go", label: "I go on" },
      ],
    },
  ];

  it("keeps focus inside while open and gives it back to the option on close", async () => {
    const user = (await import("@testing-library/user-event")).default.setup();
    let answers: Record<string, string> = {};
    const view = draw(withReaction, {
      answers,
      setAnswer: (key, value) => {
        answers = { ...answers, [key]: String(value) };
      },
    });
    const option = screen.getByRole("radio", { name: "I stop" });
    await user.click(option);
    const dialog = screen.getByRole("dialog");
    const close = screen.getByRole("button", { name: "Continue" });
    expect(close).toHaveFocus();
    await user.tab();
    expect(dialog).toContainElement(document.activeElement as HTMLElement);
    await user.tab({ shift: true });
    expect(dialog).toContainElement(document.activeElement as HTMLElement);
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(option).toHaveFocus();
    view.unmount();
  });
});

describe("a required email can't be left empty", () => {
  // The schema refuses these blocks on an email gate; the player still ignores a submit while
  // the email isn't valid, so a definition that slipped past can't leave without it.
  const email = { type: "input", id: "mail", kind: "email", label: "Email", required: true };
  const go = { type: "button", id: "go", label: "Continue", action: { type: "next" } };
  const unchecked = (blocks: unknown[]) => ({ blocks }) as BlockScreenProps["content"];

  it("a progress that moves on by itself doesn't leave", () => {
    vi.useFakeTimers();
    try {
      const onSubmit = vi.fn();
      const progress = {
        type: "progress",
        id: "p",
        style: "bar",
        items: ["Saving"],
        durationMs: 1000,
        advanceWhenDone: true,
      };
      const view = draw([], { content: unchecked([email, progress, go]), onSubmit });
      act(() => vi.advanceTimersByTime(3000));
      expect(onSubmit).not.toHaveBeenCalled();
      view.unmount();
    } finally {
      vi.useRealTimers();
    }
  });

  const slides = {
    type: "custom",
    id: "c",
    component: "commit_slides",
    props: { slides: ["I speak up", "I keep going"] },
  };
  const Mover = ({ next }: CustomBlockProps<"commit_slides">) => (
    <button type="button" onClick={() => next()}>
      Move on
    </button>
  );
  const custom = { commit_slides: Mover };

  it("a custom block's next() doesn't leave", () => {
    const onSubmit = vi.fn();
    const view = draw([], { content: unchecked([email, slides, go]), onSubmit, custom });
    fireEvent.click(screen.getByRole("button", { name: "Move on" }));
    expect(onSubmit).not.toHaveBeenCalled();
    view.unmount();
  });

  it("leaves with the email once it is filled", () => {
    const onSubmit = vi.fn();
    const view = draw([], { content: unchecked([email, slides, go]), onSubmit, custom });
    fireEvent.change(screen.getByRole("textbox", { name: "Email" }), {
      target: { value: "me@example.com" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Move on" }));
    expect(onSubmit).toHaveBeenCalledWith({ email: "me@example.com" });
    view.unmount();
  });
});
