// @vitest-environment jsdom
import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { FunnelPlayerEvent } from "../core/session";
import { BlockFunnelDefinitionSchema } from "../core/graph";
import type { SystemScreenProps } from "../custom";
import { Player } from "./Player";
import { plain, smallFunnel } from "./test-funnel";

const KEY = "test-blocks:progress:small";

/** Makes `prefers-reduced-motion: reduce` match (or not). */
function reducedMotion(on: boolean) {
  window.matchMedia = ((query: string) => ({
    matches: on && query.includes("prefers-reduced-motion: reduce"),
    media: query,
    onchange: null,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    addListener: () => undefined,
    removeListener: () => undefined,
    dispatchEvent: () => false,
  })) as typeof window.matchMedia;
}

beforeEach(() => {
  localStorage.clear();
  window.history.replaceState(null, "");
  window.scrollTo = vi.fn() as unknown as typeof window.scrollTo;
  reducedMotion(false);
});
afterEach(() => vi.useRealTimers());

describe("Player", () => {
  it("plays a small block funnel through", async () => {
    const user = userEvent.setup();
    const events: FunnelPlayerEvent[] = [];
    render(<Player definition={smallFunnel} storageKey={KEY} onEvent={(e) => events.push(e)} />);

    expect(screen.getByRole("heading", { name: "Which one are you?" })).toBeInTheDocument();
    await user.click(screen.getByRole("radio", { name: "Introvert" }));
    expect(await screen.findByRole("heading", { name: "What do you want to work on?" }));
    await user.click(screen.getByRole("checkbox", { name: "Pace" }));
    await user.click(screen.getByRole("button", { name: "Continue" }));
    expect(await screen.findByRole("heading", { name: "All done, Introvert" })).toBeVisible();

    expect(events.filter((e) => e.type === "screen_viewed").map((e) => e.nodeId)).toEqual([
      "kind",
      "topics",
      "done",
    ]);
    expect(events).toContainEqual({
      type: "answer",
      nodeId: "kind",
      key: "kind",
      value: "introvert",
    });
    expect(events).toContainEqual({ type: "exit", nodeId: "kind", exit: "intro", to: "topics" });
    const stored = JSON.parse(localStorage.getItem(KEY) ?? "{}") as { path?: string[] };
    expect(stored.path).toEqual(["kind", "topics", "done"]);
  });

  it("Back keeps the answer", async () => {
    const user = userEvent.setup();
    render(<Player definition={smallFunnel} storageKey={KEY} />);
    await user.click(screen.getByRole("radio", { name: "Introvert" }));
    await screen.findByRole("heading", { name: "What do you want to work on?" });

    await user.click(screen.getByRole("button", { name: "Back" }));
    expect(await screen.findByRole("radio", { name: "Introvert" })).toHaveAttribute(
      "aria-checked",
      "true",
    );
    expect(screen.getByRole("radio", { name: "Extravert" })).toHaveAttribute(
      "aria-checked",
      "false",
    );
  });

  it("picks up where the visitor left off", async () => {
    localStorage.setItem(
      KEY,
      JSON.stringify({
        sessionId: "session-12345",
        answers: { kind: "extravert" },
        path: ["kind", "loud"],
        pressed: {},
      }),
    );
    render(<Player definition={smallFunnel} storageKey={KEY} />);
    expect(await screen.findByRole("heading", { name: "Loud and proud" })).toBeInTheDocument();
  });

  it("reduced motion advances without the leave delay", () => {
    reducedMotion(true);
    vi.useFakeTimers();
    render(<Player definition={smallFunnel} storageKey={KEY} />);
    act(() => screen.getByRole("radio", { name: "Extravert" }).click());
    // No timer has run: the next screen is already there.
    expect(screen.getByRole("heading", { name: "Loud and proud" })).toBeInTheDocument();
  });

  it("without reduced motion the screen plays its leave first", () => {
    vi.useFakeTimers();
    render(<Player definition={smallFunnel} storageKey={KEY} />);
    act(() => screen.getByRole("radio", { name: "Extravert" }).click());
    expect(screen.getByRole("heading", { name: "Which one are you?" })).toBeInTheDocument();
    act(() => vi.advanceTimersByTime(200));
    expect(screen.getByRole("heading", { name: "Loud and proud" })).toBeInTheDocument();
  });

  it("draws a system screen alone: its own header, none of the player's", async () => {
    const user = userEvent.setup();
    reducedMotion(true);
    const withPaywall = BlockFunnelDefinitionSchema.parse({
      version: 2,
      start: "intro",
      nodes: { intro: plain("Ready?"), pay: { template: "paywall", content: {} } },
      edges: [{ from: "intro", exit: "next", to: "pay" }],
    });
    function Paywall({ nodeId }: SystemScreenProps) {
      return (
        <div>
          <header>App header</header>
          <h1>Paywall {nodeId}</h1>
        </div>
      );
    }
    render(
      <Player
        definition={withPaywall}
        storageKey={KEY}
        system={{ paywall: Paywall }}
        logo={<span>Logo</span>}
      />,
    );
    expect(screen.getByText("Logo")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Continue" }));

    expect(await screen.findByRole("heading", { name: "Paywall pay" })).toBeInTheDocument();
    expect(screen.getAllByRole("banner")).toHaveLength(1);
    expect(screen.queryByText("Logo")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Back" })).not.toBeInTheDocument();
    expect(screen.queryByRole("progressbar")).not.toBeInTheDocument();
  });

  it("hands the lead's email and the session id to onLead when the screen is submitted", async () => {
    const user = userEvent.setup();
    reducedMotion(true);
    const withEmail = BlockFunnelDefinitionSchema.parse({
      version: 2,
      start: "email",
      nodes: {
        email: {
          template: "blocks",
          content: {
            blocks: [
              { type: "heading", id: "title", text: "Your email" },
              { type: "input", id: "email", kind: "email", label: "Email", required: true },
              { type: "button", id: "go", label: "Show my plan", action: { type: "next" } },
            ],
          },
        },
        done: plain("Thanks"),
      },
      edges: [{ from: "email", exit: "next", to: "done" }],
    });
    const onLead = vi.fn();
    render(<Player definition={withEmail} storageKey={KEY} onLead={onLead} />);
    await user.type(screen.getByLabelText("Email"), "  ana@example.com ");
    await user.click(screen.getByRole("button", { name: "Show my plan" }));

    const stored = JSON.parse(localStorage.getItem(KEY) ?? "{}") as { sessionId?: string };
    expect(onLead).toHaveBeenCalledWith("ana@example.com", stored.sessionId);
    expect(await screen.findByRole("heading", { name: "Thanks" })).toBeInTheDocument();
  });

  it("shows the logo on the first screen and outside chapters; a chapter's name elsewhere", async () => {
    const user = userEvent.setup();
    reducedMotion(true);
    const chaptered = BlockFunnelDefinitionSchema.parse({
      version: 2,
      start: "a",
      nodes: {
        a: plain("A", { section: "Profile" }),
        b: plain("B", { section: "Profile" }),
        c: plain("C"),
      },
      edges: [
        { from: "a", exit: "next", to: "b" },
        { from: "b", exit: "next", to: "c" },
      ],
    });
    render(<Player definition={chaptered} storageKey={KEY} logo={<span>Logo</span>} />);
    expect(screen.getByText("Logo")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Continue" }));
    await screen.findByRole("heading", { name: "B" });
    expect(screen.queryByText("Logo")).not.toBeInTheDocument();
    expect(screen.getByText("Profile")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Continue" }));
    await screen.findByRole("heading", { name: "C" });
    expect(screen.getByText("Logo")).toBeInTheDocument();
    expect(screen.queryByRole("progressbar")).not.toBeInTheDocument();
  });

  it("the browser's Back (popstate) from the screen after a loader skips the loader", async () => {
    const user = userEvent.setup();
    reducedMotion(true);
    const withLoader = BlockFunnelDefinitionSchema.parse({
      version: 2,
      start: "a",
      nodes: {
        a: plain("A"),
        load: {
          template: "loader_ring",
          content: { heading: "Building", checklist: ["One"], durationMs: 1000, questions: [] },
        },
        b: plain("B"),
      },
      edges: [
        { from: "a", exit: "next", to: "load" },
        { from: "load", exit: "next", to: "b" },
      ],
    });
    function Loader({ next }: SystemScreenProps) {
      return (
        <button type="button" onClick={() => next()}>
          Loaded
        </button>
      );
    }
    render(<Player definition={withLoader} storageKey={KEY} system={{ loader_ring: Loader }} />);
    await user.click(screen.getByRole("button", { name: "Continue" }));
    await user.click(await screen.findByRole("button", { name: "Loaded" }));
    await screen.findByRole("heading", { name: "B" });

    act(() => window.history.back());
    expect(await screen.findByRole("heading", { name: "A" })).toBeInTheDocument();
    const stored = JSON.parse(localStorage.getItem(KEY) ?? "{}") as { path?: string[] };
    expect(stored.path).toEqual(["a"]);
  });
});
