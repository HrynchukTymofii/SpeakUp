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
import { useState, type ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useFunnelStore } from "@/funnel/store";
import { DEVICES, FRAME_SIZE } from "../device-frame";
import { fitScale } from "../fit-scale";
import { TryFunnel } from "./try-funnel";

vi.hoisted(() => {
  process.env.NEXT_PUBLIC_API_URL ??= "http://localhost:4000";
});

const api = vi.hoisted(() => ({ getAdminFunnel: vi.fn() }));
vi.mock("@/lib/use-api", () => ({ useApi: () => api }));
const router = vi.hoisted(() => ({ replace: vi.fn(), push: vi.fn() }));
// A test can move to another step by changing `nav.pathname` and rerendering.
const nav = vi.hoisted(() => ({ pathname: "/admin/funnels/spring/try/goal" }));
vi.mock("next/navigation", () => ({
  useRouter: () => router,
  usePathname: () => nav.pathname,
}));
// The real provider is client-only (dynamic import); record what it's given instead.
const provided = vi.hoisted(() => ({ props: null as Record<string, unknown> | null }));
vi.mock("../../../../start/funnel-client", () => ({
  FunnelProviderClient: (props: Record<string, unknown> & { children: ReactNode }) => {
    provided.props = props;
    return <div>{props.children}</div>;
  },
}));

beforeEach(() => {
  window.localStorage.clear();
  nav.pathname = "/admin/funnels/spring/try/goal";
});
afterEach(() => vi.clearAllMocks());

const SHORT: FunnelDefinition = { version: 1, steps: DEFAULT_FUNNEL_DEFINITION.steps.slice(0, 3) };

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

function renderTry(step: ReactNode = <p>step</p>) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const tree = () => (
    <QueryClientProvider client={client}>
      <TryFunnel slug="spring">{step}</TryFunnel>
    </QueryClientProvider>
  );
  const result = render(tree());
  return { ...result, rerenderTry: () => result.rerender(tree()) };
}

/** A step with its own state: if the funnel remounts, the count goes back to 0. */
function Counter() {
  const [count, setCount] = useState(0);
  return (
    <button type="button" onClick={() => setCount((c) => c + 1)}>
      Tapped {count}
    </button>
  );
}

/** The frame's scroll container, marked with the device it draws. */
function viewport(container: HTMLElement) {
  const el = container.querySelector<HTMLElement>("[data-device]");
  if (!el) throw new Error("no viewport");
  return el;
}

const DEVICE_KEY = "speakup.funnel-preview-device";

describe("TryFunnel (test run)", () => {
  it("runs the saved draft under the admin path, marked as a test run", async () => {
    api.getAdminFunnel.mockResolvedValue(detail(SHORT));
    renderTry();
    expect(await screen.findByText(/Test run of Spring/)).toBeInTheDocument();
    expect(screen.getByText(/with the unpublished changes/)).toBeInTheDocument();
    expect(provided.props).toMatchObject({
      slug: "spring",
      version: 2,
      definition: toV2(SHORT),
      basePath: "/admin/funnels/spring/try",
      testRun: true,
    });
  });

  it("runs a v2 graph draft as it is, and knows an empty graph has no screens", async () => {
    const graph = toV2(SHORT);
    api.getAdminFunnel.mockResolvedValue(detail(graph));
    const { unmount } = renderTry();
    expect(await screen.findByText(/Test run of Spring/)).toBeInTheDocument();
    expect(provided.props).toMatchObject({ definition: graph });
    unmount();

    api.getAdminFunnel.mockResolvedValue(detail({ version: 2, start: "", nodes: {}, edges: [] }));
    renderTry();
    expect(
      await screen.findByRole("heading", { name: "Your saved changes have no screens yet" }),
    ).toBeInTheDocument();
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
    provided.props = null;
    api.getAdminFunnel.mockResolvedValue(detail(looped));
    renderTry();
    expect(
      await screen.findByRole("heading", { name: "This draft can’t be tried yet" }),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Fix the problems marked in the editor to try this draft."),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Fix it in the editor" })).toHaveAttribute(
      "href",
      "/admin/funnels/spring",
    );
    expect(provided.props).toBeNull();
  });

  it("says the funnel has no screens instead of loading forever", async () => {
    const empty: FunnelDraftDefinition = { version: 1, steps: [] };
    api.getAdminFunnel.mockResolvedValue({ ...detail(empty), definition: empty });
    provided.props = null;
    renderTry();
    expect(
      await screen.findByRole("heading", { name: "This funnel has no screens yet" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Add screens in the editor" })).toHaveAttribute(
      "href",
      "/admin/funnels/spring",
    );
    expect(screen.queryByText("Visitors still see the published version.")).not.toBeInTheDocument();
    expect(provided.props).toBeNull();
    // Still inside the frame, with the dock.
    expect(screen.getByRole("complementary", { name: "Test run" })).toBeInTheDocument();
  });

  it("says the saved changes have no screens while visitors still see the published ones", async () => {
    api.getAdminFunnel.mockResolvedValue(detail({ version: 1, steps: [] }));
    renderTry();
    expect(
      await screen.findByRole("heading", { name: "Your saved changes have no screens yet" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Visitors still see the published version.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Add screens in the editor" })).toHaveAttribute(
      "href",
      "/admin/funnels/spring",
    );
    expect(provided.props).toBeNull();
  });

  it("runs what visitors see when there's no draft", async () => {
    api.getAdminFunnel.mockResolvedValue(detail(null));
    renderTry();
    await screen.findByText(/Test run of Spring/);
    expect(provided.props?.definition).toEqual(toV2(DEFAULT_FUNNEL_DEFINITION));
  });

  it("start over forgets the earlier run and goes back to the first step", async () => {
    api.getAdminFunnel.mockResolvedValue(detail(null));
    useFunnelStore.setState({
      funnelSlug: "test:spring",
      answers: { goal: "job-interviews" },
      attemptId: "att_1",
      claimed: true,
    });
    renderTry();
    await userEvent.click(await screen.findByRole("button", { name: "Start over" }));
    expect(useFunnelStore.getState()).toMatchObject({
      funnelSlug: "test:spring",
      funnelVersion: 2,
      answers: {},
      attemptId: null,
      claimed: false,
    });
    expect(router.replace).toHaveBeenCalledWith("/admin/funnels/spring/try");
  });

  it("shows no banner: the test-run notes are only a tooltip and screen-reader text", async () => {
    api.getAdminFunnel.mockResolvedValue(detail(SHORT));
    renderTry();
    const note = await screen.findByText(/Test run of Spring/);
    expect(note).toHaveClass("sr-only");
    expect(note).toHaveTextContent(/Checkout is real: pick the free plan/);
    expect(screen.queryByText(/sign-up step skips the form/)).not.toBeInTheDocument();
    const marker = screen.getByTestId("test-run-marker");
    expect(marker).toHaveAttribute("title", expect.stringMatching(/Test run of Spring/));
    expect(marker).toHaveClass("bg-brand");
  });

  it("dock links back to the editor and starts over", async () => {
    api.getAdminFunnel.mockResolvedValue(detail(null));
    renderTry();
    const dock = await screen.findByRole("complementary", { name: "Test run" });
    expect(within(dock).getByRole("link", { name: "Back to the editor" })).toHaveAttribute(
      "href",
      "/admin/funnels/spring",
    );
    await userEvent.click(within(dock).getByRole("button", { name: "Start over" }));
    expect(router.replace).toHaveBeenCalledWith("/admin/funnels/spring/try");
  });

  it("picks the branch each A/B split takes in the test run", async () => {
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
        exercise: { template: "recording", content: {} },
        auth: { template: "auth_gate", content: {} },
      },
      edges: [
        { from: "test", exit: "a", to: "exercise" },
        { from: "test", exit: "b", to: "exercise" },
        { from: "exercise", exit: "next", to: "auth" },
      ],
    };
    api.getAdminFunnel.mockResolvedValue(detail(withSplit));
    renderTry();
    const dock = await screen.findByRole("complementary", { name: "Test run" });
    await userEvent.click(within(dock).getByRole("button", { name: "A/B split branches" }));
    const branch = within(dock).getByRole("combobox", { name: "Split “test”" });
    expect(branch).toHaveValue("a");
    await userEvent.selectOptions(branch, "Monthly");
    expect(useFunnelStore.getState().splits).toEqual({ test: "b" });
  });

  it("has no split picker for a funnel without splits", async () => {
    api.getAdminFunnel.mockResolvedValue(detail(null));
    renderTry();
    const dock = await screen.findByRole("complementary", { name: "Test run" });
    expect(within(dock).queryByRole("button", { name: "A/B split branches" })).toBeNull();
  });

  it("switches between the phone and the desktop frame without restarting the funnel", async () => {
    api.getAdminFunnel.mockResolvedValue(detail(null));
    const { container } = renderTry(<Counter />);
    await userEvent.click(await screen.findByRole("button", { name: "Tapped 0" }));
    expect(viewport(container)).toHaveAttribute("data-device", "phone");
    const phone = screen.getByRole("button", { name: "Phone" });
    const desktop = screen.getByRole("button", { name: "Desktop" });
    expect(phone).toHaveAttribute("aria-pressed", "true");
    expect(desktop).toHaveAttribute("aria-pressed", "false");

    await userEvent.click(desktop);
    expect(viewport(container)).toHaveAttribute("data-device", "web");
    expect(screen.getByText("/f/spring")).toBeInTheDocument();
    expect(desktop).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "Tapped 1" })).toBeInTheDocument();

    await userEvent.click(phone);
    expect(viewport(container)).toHaveAttribute("data-device", "phone");
    expect(screen.getByRole("button", { name: "Tapped 1" })).toBeInTheDocument();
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

  it("starts each new step at the top of the frame", async () => {
    api.getAdminFunnel.mockResolvedValue(detail(null));
    const { container, rerenderTry } = renderTry();
    await screen.findByRole("button", { name: "Start over" });
    const el = viewport(container);
    el.scrollTop = 300;
    nav.pathname = "/admin/funnels/spring/try/level";
    rerenderTry();
    expect(el.scrollTop).toBe(0);
  });

  it("keeps the visitor header pinned to the top of the frame and out of reach", async () => {
    api.getAdminFunnel.mockResolvedValue(detail(null));
    const { container } = renderTry();
    await screen.findByRole("button", { name: "Start over" });
    // `sticky` only sticks within its parent, so the sticky box must be the viewport's own child.
    const header = viewport(container).firstElementChild;
    expect(header).toHaveClass("sticky", "top-0", "hidden", "sm:block");
    expect(header).toHaveAttribute("inert");
    expect(header?.querySelector("header")).not.toBeNull();
  });

  it("keeps the dock off the funnel's own bottom controls on phones", async () => {
    api.getAdminFunnel.mockResolvedValue(detail(null));
    renderTry();
    const dock = await screen.findByRole("complementary", { name: "Test run" });
    // Above the sticky Continue bar (about 96 px tall)...
    expect(dock).toHaveClass("bottom-[calc(6.5rem+env(safe-area-inset-bottom))]");
    // ...and under the loader's question sheet, whose backdrop is z-30.
    expect(dock).toHaveClass("z-20", "sm:z-40");
  });
});

describe("TryFunnel phone frame from sm up", () => {
  /** The space under the header that `main` gives the frame; jsdom has no layout, so it's stubbed. */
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
    const frame = viewport(container).parentElement;
    expect(frame).not.toHaveClass("sm:max-h-full");
    expect(frame).not.toHaveClass("sm:min-h-0");
  });

  it("re-fits when the window resizes, without restarting the funnel", async () => {
    api.getAdminFunnel.mockResolvedValue(detail(null));
    const { container } = renderTry(<Counter />);
    await userEvent.click(await screen.findByRole("button", { name: "Tapped 0" }));
    box = { width: 1400, height: 900 };
    act(() => observers.callback?.([], {} as ResizeObserver));
    expectFits(container, box);
    expect(screen.getByRole("button", { name: "Tapped 1" })).toBeInTheDocument();
  });

  it("leaves the desktop frame unscaled, and fits the phone again after switching back", async () => {
    api.getAdminFunnel.mockResolvedValue(detail(null));
    const { container } = renderTry(<Counter />);
    await userEvent.click(await screen.findByRole("button", { name: "Tapped 0" }));
    await userEvent.click(screen.getByRole("button", { name: "Desktop" }));
    expect(container.querySelector("[style*='scale(']")).toBeNull();
    box = { width: 800, height: 500 };
    await userEvent.click(screen.getByRole("button", { name: "Phone" }));
    expectFits(container, box);
    expect(screen.getByRole("button", { name: "Tapped 1" })).toBeInTheDocument();
  });
});
