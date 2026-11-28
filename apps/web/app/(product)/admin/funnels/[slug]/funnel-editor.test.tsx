// @vitest-environment jsdom
import {
  DEFAULT_FUNNEL_DEFINITION,
  type AdminFunnelDetailResponse,
  type FunnelDefinition,
  type FunnelStepDef,
} from "@speakup/shared";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiClientError } from "@/lib/api";
import { PREVIEW_EXERCISE } from "@/funnel/preview-samples";
import { FunnelEditor } from "./funnel-editor";
import { FRAME_SIZE } from "./device-frame";

vi.hoisted(() => {
  process.env.NEXT_PUBLIC_API_URL ??= "http://localhost:4000";
});

const api = vi.hoisted(() => ({
  getAdminFunnel: vi.fn(),
  saveFunnelDraft: vi.fn(),
  publishFunnel: vi.fn(),
  discardFunnelDraft: vi.fn(),
}));
vi.mock("@/lib/use-api", () => ({ useApi: () => api }));
// The preview renders real steps; some of them hold a router.
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  usePathname: () => "/admin/funnels/spring",
}));
// The screen gallery renders every screen, sign-up and paywall included.
vi.mock("@clerk/nextjs", () => ({
  useAuth: () => ({ isLoaded: true, isSignedIn: true }),
  SignUp: () => null,
}));
vi.mock("@/lib/use-me", () => ({ useMe: () => ({ data: undefined }) }));
vi.mock("@/components/pro-price", () => ({ ProPrice: () => "$9.99" }));

/** The preview panel's width limits depend on the window: 1440 px leaves room for 360–960 px. */
function setWindowWidth(width: number) {
  Object.defineProperty(window, "innerWidth", { configurable: true, value: width });
  window.dispatchEvent(new Event("resize"));
}

beforeEach(() => {
  localStorage.clear();
  setWindowWidth(1440);
});

afterEach(() => {
  vi.resetAllMocks();
});

const byId = (id: string): FunnelStepDef => {
  const step = DEFAULT_FUNNEL_DEFINITION.steps.find((s) => s.id === id);
  if (!step) throw new Error(id);
  return step;
};
const def = (...ids: string[]): FunnelDefinition => ({ version: 1, steps: ids.map(byId) });

function detail(
  definition: FunnelDefinition,
  draft: FunnelDefinition | null = null,
  version = 2,
  updatedAt = "2026-11-02T10:00:00.000Z",
): AdminFunnelDetailResponse {
  return {
    funnel: {
      slug: "spring",
      name: "Spring",
      status: "live",
      version,
      updatedAt,
      hasDraft: draft !== null,
      sessions30d: { started: 0, signedUp: 0 },
    },
    definition,
    draft,
    draftInvalid: false,
  };
}

function renderEditor() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <FunnelEditor slug="spring" />
    </QueryClientProvider>,
  );
}

/** The screen names, in list order. */
function names() {
  const list = screen.getByRole("heading", { name: "Screens, in order" }).parentElement;
  const rows = list?.querySelectorAll(":scope > ol > li") ?? [];
  return [...rows].map((li) => li.querySelector("button span:nth-child(2) span")?.textContent);
}

const NAME = {
  goal: "What do you most want to improve?",
  time: "How much time can you practice per day?",
  language: "Is English your first language?",
  exercise: "Record the speaking check",
  results: "Speaking check results",
};

describe("FunnelEditor", () => {
  it("lists the screens in order and previews the selected one as visitors see it", async () => {
    api.getAdminFunnel.mockResolvedValue(detail(def("goal", "time", "exercise")));
    renderEditor();

    await screen.findByRole("heading", { name: "Spring" });
    expect(names()).toEqual([NAME.goal, NAME.time, NAME.exercise]);
    // The first screen is previewed: the real question, but nothing in it can be pressed.
    const preview = screen.getByTestId("live-preview");
    expect(preview).toHaveAttribute("inert");
    expect(within(preview).getByRole("heading", { name: NAME.goal })).toBeInTheDocument();

    // Drawn in the framed phone at its real size, with the funnel's progress bar above the question.
    const phone = preview.closest<HTMLElement>("[data-device]");
    expect(phone).toHaveAttribute("data-device", "phone");
    // jsdom has no layout (nor ResizeObserver), so the phone keeps scale 1: its box is the frame's.
    const box = phone?.closest<HTMLElement>("[style*='scale(']")?.parentElement;
    expect(box?.style.width).toBe(`${FRAME_SIZE.phone.width}px`);
    expect(box?.style.height).toBe(`${FRAME_SIZE.phone.height}px`);
    expect(within(preview).getByRole("progressbar")).toBeInTheDocument();

    // Screens that act on their own are shown too, with sample data.
    await userEvent.click(
      screen.getByRole("button", { pressed: false, name: new RegExp(NAME.exercise) }),
    );
    expect(
      within(screen.getByTestId("live-preview")).getByText(PREVIEW_EXERCISE.prompt),
    ).toBeInTheDocument();
    expect(api.getAdminFunnel).toHaveBeenCalledTimes(1);
  });

  it("moves, removes and adds screens, then saves them as a draft", async () => {
    api.getAdminFunnel.mockResolvedValue(detail(def("goal", "time", "exercise")));
    api.saveFunnelDraft.mockImplementation(async (_slug: string, definition: FunnelDefinition) =>
      detail(def("goal", "time", "exercise"), definition, 2, "2026-11-03T10:00:00.000Z"),
    );
    renderEditor();
    await screen.findByRole("heading", { name: "Spring" });
    expect(screen.queryByRole("button", { name: "Save changes" })).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: `Move “${NAME.goal}” down` }));
    await userEvent.click(screen.getByRole("button", { name: `Remove “${NAME.exercise}”` }));
    // The gallery shows every library screen; ones already in the funnel can't be added again.
    await userEvent.click(screen.getByRole("button", { name: "Add screens" }));
    expect(screen.queryByRole("button", { name: `Add “${NAME.goal}”` })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: `Add “${NAME.language}”` }));
    expect(names()).toEqual([NAME.time, NAME.goal, NAME.language]);

    await userEvent.click(screen.getByRole("button", { name: "Save changes" }));
    // Sent with the state it was loaded at, so a save made elsewhere meanwhile is refused.
    expect(api.saveFunnelDraft).toHaveBeenCalledWith(
      "spring",
      def("time", "goal", "language"),
      "2026-11-02T10:00:00.000Z",
    );
    // The editor re-mounts with the saved state; focus lands on the next step, Publish.
    const publish = await screen.findByRole("button", { name: "Publish to visitors" });
    expect(publish).toBeEnabled();
    expect(publish).toHaveFocus();
    expect(screen.getByText(/Visitors still see version 2/)).toBeInTheDocument();
  });

  it("links to a test run of the saved screens", async () => {
    api.getAdminFunnel.mockResolvedValue(detail(def("goal", "time")));
    renderEditor();
    expect(await screen.findByRole("link", { name: "Try it" })).toHaveAttribute(
      "href",
      "/admin/funnels/spring/try",
    );
  });

  it("asks before a test run drops unsaved edits", async () => {
    api.getAdminFunnel.mockResolvedValue(detail(def("goal", "time")));
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    renderEditor();
    await userEvent.click(await screen.findByRole("button", { name: `Move “${NAME.goal}” down` }));
    const tryIt = screen.getByRole("link", { name: "Try it" });
    const click = new MouseEvent("click", { bubbles: true, cancelable: true });
    tryIt.dispatchEvent(click);
    expect(confirm).toHaveBeenCalled();
    expect(click.defaultPrevented).toBe(true);
    confirm.mockRestore();
  });

  it("keeps focus on the move button that was used", async () => {
    api.getAdminFunnel.mockResolvedValue(detail(def("goal", "time", "language")));
    renderEditor();
    await screen.findByRole("heading", { name: "Spring" });
    await userEvent.click(screen.getByRole("button", { name: `Move “${NAME.goal}” down` }));
    expect(screen.getByRole("button", { name: `Move “${NAME.goal}” down` })).toHaveFocus();
  });

  it("marks an order that would break the funnel and won't save it", async () => {
    api.getAdminFunnel.mockResolvedValue(detail(def("goal", "exercise", "results")));
    renderEditor();
    await screen.findByRole("heading", { name: "Spring" });

    await userEvent.click(screen.getByRole("button", { name: `Move “${NAME.results}” up` }));
    expect(screen.getByText(/Needs the recording screen before it/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Save changes" })).toBeDisabled();
  });

  it("publishes saved changes", async () => {
    api.getAdminFunnel.mockResolvedValue(detail(def("goal"), def("goal", "time")));
    api.publishFunnel.mockResolvedValue(detail(def("goal", "time"), null, 3));
    renderEditor();

    await userEvent.click(await screen.findByRole("button", { name: "Publish to visitors" }));
    expect(api.publishFunnel).toHaveBeenCalledWith("spring", "2026-11-02T10:00:00.000Z");
    expect(await screen.findByText("No unpublished changes.")).toBeInTheDocument();
    expect(screen.getByText(/visitors see version 3/)).toBeInTheDocument();
  });

  it("asks before discarding saved changes", async () => {
    api.getAdminFunnel.mockResolvedValue(detail(def("goal"), def("goal", "time")));
    api.discardFunnelDraft.mockResolvedValue(
      detail(def("goal"), null, 2, "2026-11-04T10:00:00.000Z"),
    );
    renderEditor();

    await userEvent.click(await screen.findByRole("button", { name: "Discard changes" }));
    expect(api.discardFunnelDraft).not.toHaveBeenCalled();
    const confirm = screen.getByRole("button", { name: "Discard" });
    expect(confirm).toHaveFocus();
    await userEvent.click(confirm);
    expect(api.discardFunnelDraft).toHaveBeenCalledWith("spring", "2026-11-02T10:00:00.000Z");
    expect(await screen.findByText("No unpublished changes.")).toBeInTheDocument();
  });

  it("offers to discard a saved draft that no longer passes the checks", async () => {
    api.getAdminFunnel.mockResolvedValue({
      ...detail(def("goal")),
      funnel: { ...detail(def("goal")).funnel, hasDraft: true },
      draftInvalid: true,
    });
    renderEditor();
    expect(await screen.findByText(/no longer pass today’s checks/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Publish to visitors" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Discard changes" })).toBeEnabled();
  });

  it("shows a no-access screen on 403 and a not-found screen on 404", async () => {
    api.getAdminFunnel.mockRejectedValue(new ApiClientError(403, "FORBIDDEN", "Admins only"));
    const { unmount } = renderEditor();
    expect(await screen.findByRole("heading", { name: "This page is for admins" })).toBeVisible();
    unmount();

    api.getAdminFunnel.mockRejectedValue(new ApiClientError(404, "NOT_FOUND", "Funnel not found"));
    renderEditor();
    expect(
      await screen.findByRole("heading", { name: "There’s no funnel at this link" }),
    ).toBeVisible();
  });
});

/** The Preview panel: its header holds the device switch. */
async function previewPanel() {
  const heading = await screen.findByRole("heading", { name: "Preview" });
  const panel = heading.closest("section");
  if (!panel) throw new Error("no preview panel");
  return panel;
}

describe("FunnelEditor preview panel", () => {
  it("switches the preview to desktop and remembers it for the test run too", async () => {
    api.getAdminFunnel.mockResolvedValue(detail(def("goal", "time")));
    renderEditor();
    const panel = await previewPanel();
    expect(panel.querySelector("[data-device]")).toHaveAttribute("data-device", "phone");

    await userEvent.click(within(panel).getByRole("button", { name: "Desktop" }));
    const frame = panel.querySelector<HTMLElement>("[data-device]");
    expect(frame).toHaveAttribute("data-device", "web");
    // The browser bar, drawn above the viewport, shows the funnel's address.
    expect(within(panel).getByTestId("browser-bar")).toHaveTextContent("/f/spring");
    expect(within(panel).getByRole("button", { name: "Desktop" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(localStorage.getItem("speakup.funnel-preview-device")).toBe("web");
  });

  it("opens on the device chosen last time", async () => {
    localStorage.setItem("speakup.funnel-preview-device", "web");
    api.getAdminFunnel.mockResolvedValue(detail(def("goal", "time")));
    renderEditor();
    const panel = await previewPanel();
    expect(panel.querySelector("[data-device]")).toHaveAttribute("data-device", "web");
  });

  it("resizes the preview with the arrow keys, within its limits, and remembers the width", async () => {
    api.getAdminFunnel.mockResolvedValue(detail(def("goal", "time")));
    renderEditor();
    const panel = await previewPanel();
    const splitter = screen.getByRole("separator", { name: "Resize preview" });
    expect(splitter).toHaveAttribute("aria-orientation", "vertical");
    expect(splitter).toHaveAttribute("tabindex", "0");
    expect(splitter).toHaveAttribute("aria-valuenow", "480");
    expect(splitter).toHaveAttribute("aria-valuemin", "360");
    expect(splitter).toHaveAttribute("aria-valuemax", "960");
    expect(panel.style.width).toBe("480px");

    // The preview is on the right: Left makes it wider, Right narrower.
    splitter.focus();
    await userEvent.keyboard("{ArrowLeft}");
    expect(splitter).toHaveAttribute("aria-valuenow", "496");
    expect(panel.style.width).toBe("496px");
    expect(localStorage.getItem("speakup.funnel-preview-width")).toBe("496");
    await userEvent.keyboard("{Shift>}{ArrowLeft}{/Shift}");
    expect(splitter).toHaveAttribute("aria-valuenow", "560");
    await userEvent.keyboard("{ArrowRight}");
    expect(splitter).toHaveAttribute("aria-valuenow", "544");

    await userEvent.keyboard("{Home}");
    expect(splitter).toHaveAttribute("aria-valuenow", "360");
    await userEvent.keyboard("{ArrowRight}");
    expect(splitter).toHaveAttribute("aria-valuenow", "360");
    await userEvent.keyboard("{End}");
    expect(splitter).toHaveAttribute("aria-valuenow", "960");
    await userEvent.keyboard("{ArrowLeft}");
    expect(splitter).toHaveAttribute("aria-valuenow", "960");
    expect(localStorage.getItem("speakup.funnel-preview-width")).toBe("960");
  });

  it("keeps a remembered width inside a smaller window", async () => {
    localStorage.setItem("speakup.funnel-preview-width", "900");
    setWindowWidth(1100);
    api.getAdminFunnel.mockResolvedValue(detail(def("goal", "time")));
    renderEditor();
    await previewPanel();
    const splitter = screen.getByRole("separator", { name: "Resize preview" });
    expect(splitter).toHaveAttribute("aria-valuemax", "620");
    expect(splitter).toHaveAttribute("aria-valuenow", "620");

    // Recomputed when the window changes.
    act(() => setWindowWidth(1440));
    expect(splitter).toHaveAttribute("aria-valuemax", "960");
    expect(splitter).toHaveAttribute("aria-valuenow", "900");
  });

  it("falls back to the default width when the stored one is corrupt", async () => {
    localStorage.setItem("speakup.funnel-preview-width", "wide");
    api.getAdminFunnel.mockResolvedValue(detail(def("goal", "time")));
    renderEditor();
    await previewPanel();
    expect(screen.getByRole("separator", { name: "Resize preview" })).toHaveAttribute(
      "aria-valuenow",
      "480",
    );
  });

  it("resizes the preview by dragging the splitter", async () => {
    api.getAdminFunnel.mockResolvedValue(detail(def("goal", "time")));
    renderEditor();
    const panel = await previewPanel();
    const splitter = screen.getByRole("separator", { name: "Resize preview" });
    // jsdom has no pointer capture.
    const capture = vi.fn();
    splitter.setPointerCapture = capture;

    fireEvent.pointerDown(splitter, { pointerId: 1, button: 0, clientX: 900 });
    expect(capture).toHaveBeenCalledWith(1);
    expect(document.body.style.cursor).toBe("col-resize");
    expect(document.body.style.userSelect).toBe("none");
    fireEvent.pointerMove(splitter, { pointerId: 1, clientX: 800 });
    expect(splitter).toHaveAttribute("aria-valuenow", "580");
    expect(panel.style.width).toBe("580px");
    fireEvent.pointerMove(splitter, { pointerId: 1, clientX: 1200 });
    expect(splitter).toHaveAttribute("aria-valuenow", "360");
    fireEvent.pointerUp(splitter, { pointerId: 1, clientX: 1200 });
    expect(document.body.style.cursor).toBe("");
    expect(document.body.style.userSelect).toBe("");
    expect(localStorage.getItem("speakup.funnel-preview-width")).toBe("360");

    // After the drag, moving the pointer changes nothing.
    fireEvent.pointerMove(splitter, { pointerId: 1, clientX: 500 });
    expect(splitter).toHaveAttribute("aria-valuenow", "360");
  });

  it("shows a computer-only screen instead of the editor below 1024 px", async () => {
    api.getAdminFunnel.mockResolvedValue(detail(def("goal", "time")));
    renderEditor();
    const blockerHeading = await screen.findByRole("heading", {
      name: "The funnel editor works on a computer",
    });
    // jsdom has no layout: the breakpoint classes are what hide one or the other.
    const blocker = blockerHeading.parentElement;
    expect(blocker).toHaveClass("lg:hidden");
    expect(
      within(blocker as HTMLElement).getByRole("link", { name: /funnel list/ }),
    ).toHaveAttribute("href", "/admin/funnels");

    const editor = screen.getByRole("heading", { name: "Spring" }).closest("[data-editor]");
    expect(editor).toHaveClass("hidden", "lg:flex");
    expect(editor).not.toContainElement(blockerHeading);
  });
});
