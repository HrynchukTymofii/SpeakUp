// @vitest-environment jsdom
import {
  DEFAULT_FUNNEL_DEFINITION,
  toV2,
  type AdminFunnelDetailResponse,
  type FunnelDefinition,
  type FunnelDefinitionV2,
  type FunnelDraftDefinition,
} from "@speakup/shared";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DEVICES, FRAME_SIZE } from "../device-frame";
import { ApiClientError } from "@/lib/api";
import { fitScale } from "../fit-scale";
import { unmutedV1 } from "../graph/fixtures/unmuted-v1-blocks";
import { TryFunnel } from "./try-funnel";

const api = vi.hoisted(() => ({ getAdminFunnel: vi.fn() }));
vi.mock("@/lib/use-admin-api", () => ({ useApi: () => api }));

beforeEach(() => {
  window.localStorage.clear();
  window.history.replaceState(null, "");
  window.scrollTo = vi.fn() as unknown as typeof window.scrollTo;
  // Reduced motion: the player moves on at once, without its leave animation.
  window.matchMedia = ((query: string) => ({
    matches: query.includes("prefers-reduced-motion: reduce"),
    media: query,
    onchange: null,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    addListener: () => undefined,
    removeListener: () => undefined,
    dispatchEvent: () => false,
  })) as typeof window.matchMedia;
});
afterEach(() => vi.clearAllMocks());

const SHORT: FunnelDefinition = { version: 1, steps: DEFAULT_FUNNEL_DEFINITION.steps.slice(0, 3) };
const FIRST = "What do you most want to improve?";
const SECOND = "When do you feel least confident speaking?";

function detail(
  draft: AdminFunnelDetailResponse["draft"],
  draftInvalid = false,
): AdminFunnelDetailResponse {
  return {
    funnel: {
      slug: "spring",
      name: "Spring",
      status: "draft",
      version: 2,
      updatedAt: "2026-11-02T10:00:00.000Z",
      hasDraft: draft !== null,
      sessions30d: { started: 0, signedUp: 0 },
    },
    definition: DEFAULT_FUNNEL_DEFINITION,
    draft,
    draftInvalid,
  };
}

function renderTry() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <TryFunnel slug="spring" />
    </QueryClientProvider>,
  );
}

/** The heading of the screen the run is on. */
const onScreen = (name: string) => screen.findByRole("heading", { name });

/** Leaves the current template screen through its only exit. */
async function next() {
  const exits = screen.getByRole("group", { name: "Exits" });
  await userEvent.click(within(exits).getByRole("button", { name: "Continue" }));
}

/** The frame's scroll container, marked with the device it draws. */
function viewport(container: HTMLElement) {
  const el = container.querySelector<HTMLElement>("[data-device]");
  if (!el) throw new Error("no viewport");
  return el;
}

const DEVICE_KEY = "speakup.funnel-preview-device";

describe("TryFunnel (test run)", () => {
  it("plays the saved draft in the player, a template screen as its placeholder", async () => {
    api.getAdminFunnel.mockResolvedValue(detail(SHORT));
    renderTry();
    expect(await onScreen(FIRST)).toBeInTheDocument();
    expect(screen.getByTestId("template-placeholder")).toHaveTextContent("Question, one answer");
    expect(screen.getByText(/with the unpublished changes/)).toBeInTheDocument();
    await next();
    expect(await onScreen(SECOND)).toBeInTheDocument();
  });

  it("runs a v2 graph draft as it is, and knows an empty graph has no screens", async () => {
    api.getAdminFunnel.mockResolvedValue(detail(toV2(SHORT)));
    const { unmount } = renderTry();
    expect(await onScreen(FIRST)).toBeInTheDocument();
    unmount();

    api.getAdminFunnel.mockResolvedValue(detail({ version: 2, start: "", nodes: {}, edges: [] }));
    renderTry();
    expect(await onScreen("Your saved changes have no screens yet")).toBeInTheDocument();
  });

  it("won't play a half-built draft: it points back to the editor instead", async () => {
    // The chain's last screen leads back to its first: a loop, saved as work in progress but
    // not playable (the funnel would never end).
    const graph = toV2(SHORT);
    const ids = Object.keys(graph.nodes);
    const looped: FunnelDefinitionV2 = {
      ...graph,
      edges: [...graph.edges, { from: ids.at(-1) ?? "", exit: "next", to: ids[0] ?? "" }],
    };
    api.getAdminFunnel.mockResolvedValue(detail(looped));
    renderTry();
    expect(await onScreen("This draft can’t be tried yet")).toBeInTheDocument();
    expect(
      screen.getByText("Fix the problems marked in the editor to try this draft."),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Fix it in the editor" })).toHaveAttribute(
      "href",
      "/funnels/spring",
    );
    expect(screen.queryByTestId("template-placeholder")).toBeNull();
  });

  it("says the funnel has no screens instead of loading forever", async () => {
    const empty: FunnelDraftDefinition = { version: 1, steps: [] };
    api.getAdminFunnel.mockResolvedValue({ ...detail(empty), definition: empty });
    renderTry();
    expect(await onScreen("This funnel has no screens yet")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Add screens in the editor" })).toHaveAttribute(
      "href",
      "/funnels/spring",
    );
    expect(screen.queryByText("Visitors still see the published version.")).not.toBeInTheDocument();
    // Still inside the frame, with the dock.
    expect(screen.getByRole("complementary", { name: "Test run" })).toBeInTheDocument();
  });

  it("says the saved changes have no screens while visitors still see the published ones", async () => {
    api.getAdminFunnel.mockResolvedValue(detail({ version: 1, steps: [] }));
    renderTry();
    expect(await onScreen("Your saved changes have no screens yet")).toBeInTheDocument();
    expect(screen.getByText("Visitors still see the published version.")).toBeInTheDocument();
  });

  it("runs what visitors see when there's no draft", async () => {
    api.getAdminFunnel.mockResolvedValue(detail(null));
    renderTry();
    expect(await onScreen(FIRST)).toBeInTheDocument();
    expect(screen.queryByText(/with the unpublished changes/)).not.toBeInTheDocument();
  });

  it("says there is no funnel at the link, with a way back to the list", async () => {
    api.getAdminFunnel.mockRejectedValue(new ApiClientError(404, "NOT_FOUND", "No funnel"));
    renderTry();
    expect(await onScreen("There’s no funnel at this link")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /All funnels/ })).toHaveAttribute("href", "/funnels");
  });

  it("start over forgets the run and goes back to the first screen", async () => {
    api.getAdminFunnel.mockResolvedValue(detail(null));
    renderTry();
    await onScreen(FIRST);
    await next();
    await onScreen(SECOND);
    await userEvent.click(screen.getByRole("button", { name: "Start over" }));
    expect(await onScreen(FIRST)).toBeInTheDocument();
  });

  it("keeps the run in memory: nothing is written to the browser's storage", async () => {
    api.getAdminFunnel.mockResolvedValue(detail(null));
    renderTry();
    await onScreen(FIRST);
    await next();
    await onScreen(SECOND);
    expect(Object.keys(window.localStorage).filter((key) => key !== DEVICE_KEY)).toEqual([]);
  });

  it("shows no banner: the test-run notes are only a tooltip and screen-reader text", async () => {
    api.getAdminFunnel.mockResolvedValue(detail(SHORT));
    renderTry();
    const note = await screen.findByText(/Test run of Spring/);
    expect(note).toHaveClass("sr-only");
    expect(note).toHaveTextContent(/Nothing in it is saved or tracked/);
    const marker = screen.getByTestId("test-run-marker");
    expect(marker).toHaveAttribute("title", expect.stringMatching(/Test run of Spring/));
    expect(marker).toHaveClass("bg-brand");
  });

  it("dock links back to the editor", async () => {
    api.getAdminFunnel.mockResolvedValue(detail(null));
    renderTry();
    const dock = await screen.findByRole("complementary", { name: "Test run" });
    expect(within(dock).getByRole("link", { name: "Back to the editor" })).toHaveAttribute(
      "href",
      "/funnels/spring",
    );
  });

  it("picks the branch each A/B split takes, starting the run over", async () => {
    const withSplit: FunnelDefinitionV2 = {
      version: 2,
      start: "test",
      nodes: {
        test: {
          template: "split",
          content: {
            branches: [
              { id: "a", label: "Weekly", weight: 50 },
              { id: "b", label: "Monthly", weight: 50 },
            ],
          },
        },
        weekly: {
          template: "statement",
          content: { heading: "Weekly offer", body: "Every week." },
        },
        monthly: {
          template: "statement",
          content: { heading: "Monthly offer", body: "Every month." },
        },
      },
      edges: [
        { from: "test", exit: "a", to: "weekly" },
        { from: "test", exit: "b", to: "monthly" },
      ],
    };
    api.getAdminFunnel.mockResolvedValue(detail(withSplit));
    renderTry();
    // Nothing drawn at random: the first branch until another is picked.
    expect(await onScreen("Weekly offer")).toBeInTheDocument();
    const dock = screen.getByRole("complementary", { name: "Test run" });
    await userEvent.click(within(dock).getByRole("button", { name: "A/B split branches" }));
    const branch = within(dock).getByRole("combobox", { name: "Split “test”" });
    expect(branch).toHaveValue("a");
    await userEvent.selectOptions(branch, "Monthly");
    expect(await onScreen("Monthly offer")).toBeInTheDocument();
    expect(within(dock).getByRole("combobox", { name: "Split “test”" })).toHaveValue("b");
  });

  it("has no split picker for a funnel without splits", async () => {
    api.getAdminFunnel.mockResolvedValue(detail(null));
    renderTry();
    const dock = await screen.findByRole("complementary", { name: "Test run" });
    expect(within(dock).queryByRole("button", { name: "A/B split branches" })).toBeNull();
  });

  it("switches between the phone and the desktop frame without restarting the funnel", async () => {
    api.getAdminFunnel.mockResolvedValue(detail(null));
    const { container } = renderTry();
    await onScreen(FIRST);
    await next();
    await onScreen(SECOND);
    expect(viewport(container)).toHaveAttribute("data-device", "phone");
    const phone = screen.getByRole("button", { name: "Phone" });
    const desktop = screen.getByRole("button", { name: "Desktop" });
    expect(phone).toHaveAttribute("aria-pressed", "true");
    expect(desktop).toHaveAttribute("aria-pressed", "false");

    await userEvent.click(desktop);
    expect(viewport(container)).toHaveAttribute("data-device", "web");
    expect(screen.getByText("/f/spring")).toBeInTheDocument();
    expect(desktop).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("heading", { name: SECOND })).toBeInTheDocument();

    await userEvent.click(phone);
    expect(viewport(container)).toHaveAttribute("data-device", "phone");
    expect(screen.getByRole("heading", { name: SECOND })).toBeInTheDocument();
  });

  it("reaches the dock controls in order with the keyboard", async () => {
    api.getAdminFunnel.mockResolvedValue(detail(null));
    renderTry();
    const phone = await screen.findByRole("button", { name: "Phone" });
    for (let i = 0; i < 20 && document.activeElement !== phone; i++) await userEvent.tab();
    expect(phone).toHaveFocus();
    await userEvent.tab();
    expect(screen.getByRole("button", { name: "Desktop" })).toHaveFocus();
    await userEvent.tab();
    expect(screen.getByRole("button", { name: "Start over" })).toHaveFocus();
    await userEvent.tab();
    expect(screen.getByRole("link", { name: "Back to the editor" })).toHaveFocus();
  });

  it("flags a saved draft that no longer passes the checks", async () => {
    api.getAdminFunnel.mockResolvedValue(detail(SHORT, true));
    renderTry();
    const note = await screen.findByText(/Test run of Spring/);
    expect(note).toHaveTextContent(/saved changes no longer pass the checks/);
    const marker = screen.getByTestId("test-run-marker");
    expect(marker).toHaveClass("bg-danger");
    expect(marker).toHaveAttribute("title", expect.stringMatching(/no longer pass the checks/));
  });

  it("remembers the device choice", async () => {
    api.getAdminFunnel.mockResolvedValue(detail(null));
    const first = renderTry();
    await userEvent.click(await screen.findByRole("button", { name: "Desktop" }));
    expect(window.localStorage.getItem(DEVICE_KEY)).toBe("web");
    first.unmount();

    const { container } = renderTry();
    await screen.findByRole("button", { name: "Desktop" });
    expect(viewport(container)).toHaveAttribute("data-device", "web");
  });

  it("ignores a stored device it doesn't know", async () => {
    window.localStorage.setItem(DEVICE_KEY, "tablet");
    api.getAdminFunnel.mockResolvedValue(detail(null));
    const { container } = renderTry();
    await screen.findByRole("button", { name: "Phone" });
    expect(viewport(container)).toHaveAttribute("data-device", "phone");
  });

  it("starts each new screen at the top of the frame", async () => {
    api.getAdminFunnel.mockResolvedValue(detail(null));
    const { container } = renderTry();
    await onScreen(FIRST);
    const el = viewport(container);
    el.scrollTop = 300;
    await next();
    await onScreen(SECOND);
    expect(el.scrollTop).toBe(0);
  });

  it("keeps the dock off the funnel's own bottom controls on phones", async () => {
    api.getAdminFunnel.mockResolvedValue(detail(null));
    renderTry();
    const dock = await screen.findByRole("complementary", { name: "Test run" });
    // Above a sticky Continue bar (about 96 px tall)...
    expect(dock).toHaveClass("bottom-[calc(6.5rem+env(safe-area-inset-bottom))]");
    // ...and under a bottom sheet's backdrop (z-30).
    expect(dock).toHaveClass("z-20", "sm:z-40");
  });
});

describe("TryFunnel phone frame from sm up", () => {
  /** The space `main` gives the frame; jsdom has no layout, so it's stubbed. */
  let box = { width: 1000, height: 600 };
  const observers = { callback: null as ResizeObserverCallback | null };

  beforeEach(() => {
    box = { width: 1000, height: 600 };
    observers.callback = null;
    vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockImplementation(() => box.width);
    vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockImplementation(() => box.height);
    vi.stubGlobal(
      "ResizeObserver",
      class {
        constructor(callback: ResizeObserverCallback) {
          observers.callback = callback;
        }
        observe() {}
        unobserve() {}
        disconnect() {}
      },
    );
  });
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  /** The 414x868 stage that is scaled as a whole, and the box it takes up in the layout. */
  function stage(container: HTMLElement) {
    const el = container.querySelector<HTMLElement>("[style*='scale(']");
    if (!el?.parentElement) throw new Error("no scaled stage");
    return { stage: el, outer: el.parentElement };
  }

  function expectFits(container: HTMLElement, size: { width: number; height: number }) {
    const scale = fitScale(size, FRAME_SIZE.phone);
    const { stage: el, outer } = stage(container);
    expect(el.style.width).toBe(`${FRAME_SIZE.phone.width}px`);
    expect(el.style.height).toBe(`${FRAME_SIZE.phone.height}px`);
    expect(el.style.transform).toBe(`scale(${scale})`);
    expect(el.style.transformOrigin).toBe("top left");
    expect(parseFloat(outer.style.width)).toBeCloseTo(FRAME_SIZE.phone.width * scale);
    expect(parseFloat(outer.style.height)).toBeCloseTo(FRAME_SIZE.phone.height * scale);
  }

  it("scales the whole framed phone evenly to fit, keeping a real 390x844 screen", async () => {
    api.getAdminFunnel.mockResolvedValue(detail(null));
    const { container } = renderTry();
    await screen.findByRole("button", { name: "Start over" });
    expect(fitScale(box, FRAME_SIZE.phone)).toBeLessThan(1);
    expectFits(container, box);
    const { stage: el, outer } = stage(container);
    // Below sm neither wrapper makes a box, so the funnel stays full-bleed with no frame.
    expect(el).toHaveClass("contents", "sm:block");
    expect(outer).toHaveClass("contents", "sm:block");
    expect(el).toContainElement(viewport(container));
    // The screen keeps the phone's real size instead of shrinking to the window's height.
    expect(viewport(container)).toHaveClass(
      `sm:w-[${DEVICES.phone.width}px]`,
      `sm:h-[${DEVICES.phone.height}px]`,
    );
  });

  it("re-fits when the window resizes, without restarting the funnel", async () => {
    api.getAdminFunnel.mockResolvedValue(detail(null));
    const { container } = renderTry();
    await onScreen(FIRST);
    await next();
    await onScreen(SECOND);
    box = { width: 1400, height: 900 };
    act(() => observers.callback?.([], {} as ResizeObserver));
    expectFits(container, box);
    expect(screen.getByRole("heading", { name: SECOND })).toBeInTheDocument();
  });

  it("leaves the desktop frame unscaled, and fits the phone again after switching back", async () => {
    api.getAdminFunnel.mockResolvedValue(detail(null));
    const { container } = renderTry();
    await onScreen(FIRST);
    await userEvent.click(screen.getByRole("button", { name: "Desktop" }));
    expect(container.querySelector("[style*='scale(']")).toBeNull();
    box = { width: 800, height: 500 };
    await userEvent.click(screen.getByRole("button", { name: "Phone" }));
    expectFits(container, box);
  });
});

describe("TryFunnel: a block funnel", () => {
  it("plays the Unmuted v1 block funnel in its own theme", async () => {
    // Unmuted's theme is the default one: another accent shows the run uses the funnel's own.
    const def = unmutedV1();
    if (!def.theme) throw new Error("the fixture has a theme");
    def.theme = { ...def.theme, colors: { ...def.theme.colors, accent: "#0B6E4F" } };
    api.getAdminFunnel.mockResolvedValue(detail(def));
    render(
      <QueryClientProvider client={new QueryClient()}>
        <TryFunnel slug="spring" />
      </QueryClientProvider>,
    );
    expect(await screen.findByRole("heading", { name: /You’re smarter/ })).toBeInTheDocument();
    const root = document.querySelector<HTMLElement>("[style*='--fb-color-accent']");
    expect(root?.style.getPropertyValue("--fb-color-accent")).toBe("#0B6E4F");
  });
});
