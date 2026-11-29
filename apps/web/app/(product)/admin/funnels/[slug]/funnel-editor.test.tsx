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
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiClientError } from "@/lib/api";
import { PREVIEW_EXERCISE } from "@/funnel/preview-samples";
import { FunnelEditor } from "./funnel-editor";
import AdminFunnelEditorPage from "./page";
import { FRAME_SIZE } from "./device-frame";
import { resetUnsavedPreviewWidth } from "./preview-width";

vi.hoisted(() => {
  process.env.NEXT_PUBLIC_API_URL ??= "http://localhost:4000";
});

const api = vi.hoisted(() => ({
  getAdminFunnel: vi.fn(),
  saveFunnelDraft: vi.fn(),
  publishFunnel: vi.fn(),
  discardFunnelDraft: vi.fn(),
  heartbeatFunnelPresence: vi.fn(),
  leaveFunnelPresence: vi.fn(),
  getFunnelPresence: vi.fn(),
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

/**
 * The preview panel's limits depend on the width of the row holding the list, the splitter and
 * the panel. jsdom has no layout, so every element reports this width; the editor re-measures on
 * window resize. A 1440 px window less the page padding (64 px) leaves the panel 360–856 px.
 */
let rowWidth = 1376;
function setRowWidth(width: number) {
  rowWidth = width;
  window.dispatchEvent(new Event("resize"));
}

// jsdom has no showModal()/close() (the publish pop-ups are native <dialog>s): these stand-ins only
// toggle `open` and fire `close`, as in components/dialog.test.tsx.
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

beforeEach(() => {
  localStorage.clear();
  // A test whose storage refused a write leaves the module preferring that page's width.
  resetUnsavedPreviewWidth();
  rowWidth = 1376;
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockImplementation(() => rowWidth);
});

afterEach(() => {
  vi.restoreAllMocks();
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
  auth: "Create an account",
  paywall: "Choose a plan",
};
const EMPTY: FunnelDefinition = { version: 1, steps: [] };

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

  it("publishes saved changes with sign-up and paywall straight away", async () => {
    const full = def("goal", "exercise", "auth", "paywall");
    api.getAdminFunnel.mockResolvedValue(detail(def("goal", "exercise", "auth"), full));
    api.publishFunnel.mockResolvedValue(detail(full, null, 3));
    renderEditor();

    await userEvent.click(await screen.findByRole("button", { name: "Publish to visitors" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(api.publishFunnel).toHaveBeenCalledWith("spring", "2026-11-02T10:00:00.000Z");
    expect(await screen.findByText("No unpublished changes.")).toBeInTheDocument();
    expect(screen.getByText(/visitors see version 3/)).toBeInTheDocument();
  });

  it("saves a funnel with no screens and lists what's missing", async () => {
    api.getAdminFunnel.mockResolvedValue(detail(def("goal")));
    api.saveFunnelDraft.mockImplementation(async (_slug: string, definition: FunnelDefinition) =>
      detail(def("goal"), definition, 2, "2026-11-03T10:00:00.000Z"),
    );
    renderEditor();
    await userEvent.click(await screen.findByRole("button", { name: `Remove “${NAME.goal}”` }));

    // Missing screens are a note, not a problem: Save still works.
    const missing = screen.getByText("Missing screens").parentElement as HTMLElement;
    expect(missing).toHaveTextContent(/Sign-up screen.*needed to publish/);
    expect(missing).toHaveTextContent(/Paywall.*suggested/);
    const save = screen.getByRole("button", { name: "Save changes" });
    expect(save).toBeEnabled();
    await userEvent.click(save);
    expect(api.saveFunnelDraft).toHaveBeenCalledWith(
      "spring",
      { version: 1, steps: [] },
      "2026-11-02T10:00:00.000Z",
    );
  });

  it("saving doesn't send a leave: the editor stays open for other admins", async () => {
    // jsdom has no matchMedia; a wide window turns presence on (below lg nothing is sent).
    window.matchMedia = vi.fn((query: string) => ({
      matches: true,
      media: query,
      onchange: null,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
      dispatchEvent: vi.fn(),
    }));
    try {
      api.heartbeatFunnelPresence.mockResolvedValue(undefined);
      api.leaveFunnelPresence.mockResolvedValue(undefined);
      api.getAdminFunnel.mockResolvedValue(detail(def("goal", "time")));
      api.saveFunnelDraft.mockImplementation(async (_slug: string, definition: FunnelDefinition) =>
        detail(def("goal", "time"), definition, 2, "2026-11-03T10:00:00.000Z"),
      );
      renderEditor();
      await userEvent.click(await screen.findByRole("button", { name: `Remove “${NAME.goal}”` }));
      await userEvent.click(screen.getByRole("button", { name: "Save changes" }));
      expect(await screen.findByText(/Changes saved but not published/)).toBeInTheDocument();

      expect(api.heartbeatFunnelPresence).toHaveBeenCalledWith("spring");
      expect(api.leaveFunnelPresence).not.toHaveBeenCalled();
    } finally {
      // @ts-expect-error put jsdom back the way it was
      delete window.matchMedia;
    }
  });

  it("shows an empty state with the gallery open for a funnel with no screens", async () => {
    api.getAdminFunnel.mockResolvedValue(detail(EMPTY));
    renderEditor();

    expect(await screen.findByText("No screens yet. Add screens to start.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Hide the screens" })).toHaveAttribute(
      "aria-expanded",
      "true",
    );
    // Nothing to preview yet: the panel stays, with a placeholder instead of a screen.
    const panel = await previewPanel();
    expect(within(panel).getByText("Add a screen to preview it here.")).toBeInTheDocument();
    expect(within(panel).queryByTestId("live-preview")).not.toBeInTheDocument();
    expect(screen.getByRole("separator", { name: "Resize preview" })).toBeInTheDocument();

    // Adding a screen previews it.
    await userEvent.click(screen.getByRole("button", { name: `Add “${NAME.goal}”` }));
    expect(names()).toEqual([NAME.goal]);
    expect(
      within(within(await previewPanel()).getByTestId("live-preview")).getByRole("heading", {
        name: NAME.goal,
      }),
    ).toBeInTheDocument();
  });

  it("won't publish without a sign-up screen", async () => {
    api.getAdminFunnel.mockResolvedValue(detail(def("goal"), def("goal", "time")));
    renderEditor();

    await userEvent.click(await screen.findByRole("button", { name: "Publish to visitors" }));
    const dialog = screen.getByRole("dialog", { name: "Sign-up screen missing" });
    expect(dialog).toHaveAccessibleDescription(
      "You forgot to add a sign-up screen. You can't publish without it.",
    );
    await userEvent.click(within(dialog).getByRole("button", { name: "Got it" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(api.publishFunnel).not.toHaveBeenCalled();
  });

  it("paints the publish pop-up outside the editor, which is hidden below 1024 px", async () => {
    api.getAdminFunnel.mockResolvedValue(detail(def("goal"), def("goal", "time")));
    const { container } = renderEditor();

    await userEvent.click(await screen.findByRole("button", { name: "Publish to visitors" }));
    // Inside the `hidden lg:flex` wrapper, a window shrunk below lg would stop painting the open
    // modal while the page behind it stays inert.
    const dialog = screen.getByRole("dialog", { name: "Sign-up screen missing" });
    expect(dialog.closest("[data-editor]")).toBeNull();
    expect(container.querySelector("[data-editor]")).toHaveClass("hidden", "lg:flex");
  });

  it("shows the API's publish refusal like any other publish error", async () => {
    const full = def("goal", "exercise", "auth", "paywall");
    api.getAdminFunnel.mockResolvedValue(detail(def("goal"), full));
    api.publishFunnel.mockRejectedValue(
      new ApiClientError(409, "WRONG_STATE", "Add a sign-up screen before publishing."),
    );
    renderEditor();

    await userEvent.click(await screen.findByRole("button", { name: "Publish to visitors" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Add a sign-up screen before publishing.",
    );
  });

  it("warns about a missing paywall and publishes anyway when asked", async () => {
    const noPaywall = def("goal", "exercise", "auth");
    api.getAdminFunnel.mockResolvedValue(detail(def("goal"), noPaywall));
    api.publishFunnel.mockResolvedValue(detail(noPaywall, null, 3));
    renderEditor();

    await userEvent.click(await screen.findByRole("button", { name: "Publish to visitors" }));
    const dialog = screen.getByRole("dialog", { name: "There's no paywall. Add one?" });
    expect(api.publishFunnel).not.toHaveBeenCalled();
    expect(within(dialog).getByRole("button", { name: "Add paywall" })).toHaveFocus();
    await userEvent.click(within(dialog).getByRole("button", { name: "Publish anyway" }));
    expect(api.publishFunnel).toHaveBeenCalledWith("spring", "2026-11-02T10:00:00.000Z");
    expect(await screen.findByText(/visitors see version 3/)).toBeInTheDocument();
  });

  it("adds the paywall as the last screen, unsaved, and never publishes by itself", async () => {
    api.getAdminFunnel.mockResolvedValue(detail(def("goal"), def("goal", "exercise", "auth")));
    renderEditor();

    await userEvent.click(await screen.findByRole("button", { name: "Publish to visitors" }));
    await userEvent.click(screen.getByRole("button", { name: "Add paywall" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(api.publishFunnel).not.toHaveBeenCalled();
    expect(names()).toEqual([NAME.goal, NAME.exercise, NAME.auth, NAME.paywall]);
    expect(screen.getByText("You have unsaved changes.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Save changes" })).toBeEnabled();
    // Selected, so the preview shows it, and focused, so the keyboard carries on from its row.
    const row = screen.getByRole("button", { pressed: true, name: new RegExp(NAME.paywall) });
    expect(row).toHaveFocus();
    expect(screen.getByText("Added the paywall. Save, then publish.")).toBeInTheDocument();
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
    expect(splitter).toHaveAttribute("aria-valuemax", "856");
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
    expect(splitter).toHaveAttribute("aria-valuenow", "856");
    await userEvent.keyboard("{ArrowLeft}");
    expect(splitter).toHaveAttribute("aria-valuenow", "856");
    expect(localStorage.getItem("speakup.funnel-preview-width")).toBe("856");
  });

  it("keeps a remembered width inside a smaller window, leaving the list 480 px", async () => {
    localStorage.setItem("speakup.funnel-preview-width", "900");
    // A 1024 px window on Windows: 17 px scrollbar and 64 px page padding leave a 943 px row.
    setRowWidth(943);
    api.getAdminFunnel.mockResolvedValue(detail(def("goal", "time")));
    renderEditor();
    const panel = await previewPanel();
    const splitter = screen.getByRole("separator", { name: "Resize preview" });
    expect(splitter).toHaveAttribute("aria-valuemax", "423");
    expect(splitter).toHaveAttribute("aria-valuenow", "423");
    // The 40 px the width limit counts for the splitter: w-6 plus mx-2 on each side.
    expect(splitter).toHaveClass("w-6", "mx-2");
    expect(943 - 24 - 16 - parseFloat(panel.style.width)).toBe(480);

    // Recomputed when the row changes, and the remembered width was kept.
    act(() => setRowWidth(1500));
    expect(splitter).toHaveAttribute("aria-valuemax", "980");
    expect(splitter).toHaveAttribute("aria-valuenow", "900");
    expect(localStorage.getItem("speakup.funnel-preview-width")).toBe("900");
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

    const setItem = vi.spyOn(Storage.prototype, "setItem");

    fireEvent.pointerDown(splitter, { pointerId: 1, button: 0, clientX: 900 });
    expect(capture).toHaveBeenCalledWith(1);
    expect(document.body.style.cursor).toBe("col-resize");
    expect(document.body.style.userSelect).toBe("none");
    fireEvent.pointerMove(splitter, { pointerId: 1, clientX: 800 });
    expect(splitter).toHaveAttribute("aria-valuenow", "580");
    expect(panel.style.width).toBe("580px");
    fireEvent.pointerMove(splitter, { pointerId: 1, clientX: 1000 });
    expect(splitter).toHaveAttribute("aria-valuenow", "380");
    fireEvent.pointerMove(splitter, { pointerId: 1, clientX: 1200 });
    expect(splitter).toHaveAttribute("aria-valuenow", "360");
    // The width is remembered once the drag ends, not on every move.
    expect(setItem).not.toHaveBeenCalled();
    fireEvent.pointerUp(splitter, { pointerId: 1, clientX: 1200 });
    expect(document.body.style.cursor).toBe("");
    expect(document.body.style.userSelect).toBe("");
    expect(setItem).toHaveBeenCalledTimes(1);
    expect(setItem).toHaveBeenCalledWith("speakup.funnel-preview-width", "360");
    expect(localStorage.getItem("speakup.funnel-preview-width")).toBe("360");
    // The capture is released after pointerup too: that ends nothing twice.
    fireEvent(splitter, new Event("lostpointercapture"));
    expect(setItem).toHaveBeenCalledTimes(1);

    // After the drag, moving the pointer changes nothing.
    fireEvent.pointerMove(splitter, { pointerId: 1, clientX: 500 });
    expect(splitter).toHaveAttribute("aria-valuenow", "360");
  });

  it("keeps the dragged width when the browser won't store it", async () => {
    // Storage that reads but refuses writes (a full quota, say): the width must not snap back.
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new DOMException("full", "QuotaExceededError");
    });
    api.getAdminFunnel.mockResolvedValue(detail(def("goal", "time")));
    renderEditor();
    const panel = await previewPanel();
    const splitter = screen.getByRole("separator", { name: "Resize preview" });
    splitter.setPointerCapture = vi.fn();

    fireEvent.pointerDown(splitter, { pointerId: 1, button: 0, clientX: 900 });
    fireEvent.pointerMove(splitter, { pointerId: 1, clientX: 800 });
    fireEvent.pointerUp(splitter, { pointerId: 1, clientX: 800 });
    expect(splitter).toHaveAttribute("aria-valuenow", "580");
    expect(panel.style.width).toBe("580px");

    splitter.focus();
    await userEvent.keyboard("{ArrowLeft}");
    expect(splitter).toHaveAttribute("aria-valuenow", "596");
  });

  it("puts the title and actions above the list, beside the preview from the top", async () => {
    api.getAdminFunnel.mockResolvedValue(detail(def("goal", "time")));
    const { container } = renderEditor();
    const title = await screen.findByRole("heading", { level: 1, name: "Spring" });
    const panel = await previewPanel();
    const row = panel.parentElement as HTMLElement;
    // Nothing spans the width above the row, so the preview is pinned from the first moment.
    expect(container.querySelector("[data-editor]")?.firstElementChild).toBe(row);
    const column = [...row.children].find((child) => child.contains(title));
    expect(column).toBeDefined();
    expect(column).toContainElement(screen.getByRole("link", { name: "Try it" }));
    expect(column).toContainElement(screen.getByRole("heading", { name: "Screens, in order" }));
    expect(column).not.toContainElement(panel);
    expect(row).toContainElement(screen.getByRole("separator", { name: "Resize preview" }));
  });

  it("pins the preview at its natural top: the admin header plus the page's top padding", async () => {
    api.getAdminFunnel.mockResolvedValue(detail(def("goal", "time")));
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const page = await AdminFunnelEditorPage({ params: Promise.resolve({ slug: "spring" }) });
    const { container } = render(<QueryClientProvider client={client}>{page}</QueryClientProvider>);
    const panel = await previewPanel();
    // jsdom has no layout: the classes must agree. `pt-8` is 2rem, the 57 px header above it.
    expect(container.querySelector("main")).toHaveClass("pt-8");
    const pinned = "top-[calc(57px+env(safe-area-inset-top)+2rem)]";
    expect(panel).toHaveClass("sticky", pinned);
    expect(screen.getByRole("separator", { name: "Resize preview" })).toHaveClass("sticky", pinned);
  });

  it("ends the page where the pinned preview ends, so it never slides up at the bottom", async () => {
    api.getAdminFunnel.mockResolvedValue(detail(def("goal", "time")));
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const page = await AdminFunnelEditorPage({ params: Promise.resolve({ slug: "spring" }) });
    const { container } = render(<QueryClientProvider client={client}>{page}</QueryClientProvider>);
    const panel = await previewPanel();
    // jsdom has no layout: the classes must agree. The panel leaves 1rem below it (3rem less the
    // 2rem on top), and a sticky element can't follow the page past its row: any more padding
    // below the row is page scroll that carries the preview up with it.
    expect(container.querySelector("main")).toHaveClass("lg:pb-4");
    expect(panel).toHaveClass("h-[calc(100dvh-57px-env(safe-area-inset-top)-3rem)]");
    // Nothing between the row and <main>'s padding adds space below the list either.
    const row = panel.parentElement as HTMLElement;
    const spaceBelow = /(^|\s)(lg:)?(m|p|mb|pb|my|py)-/;
    for (let el: HTMLElement | null = row; el && el.tagName !== "MAIN"; el = el.parentElement) {
      expect(el.className).not.toMatch(spaceBelow);
    }
    for (const column of row.children) expect(column.className).not.toMatch(spaceBelow);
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

    const editor = (await screen.findByRole("heading", { name: "Spring" })).closest(
      "[data-editor]",
    );
    expect(editor).toHaveClass("hidden", "lg:flex");
    expect(editor).not.toContainElement(blockerHeading);
  });

  it("shows the computer-only screen below 1024 px while loading and after a load error", async () => {
    api.getAdminFunnel.mockReturnValue(new Promise(() => {}));
    const { unmount } = renderEditor();
    expect(
      screen.getByRole("heading", { name: "The funnel editor works on a computer" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Loading…").closest("[data-editor]")).toHaveClass("hidden", "lg:flex");
    unmount();

    api.getAdminFunnel.mockRejectedValue(new ApiClientError(404, "NOT_FOUND", "Funnel not found"));
    renderEditor();
    const error = await screen.findByRole("heading", { name: "There’s no funnel at this link" });
    expect(
      screen.getByRole("heading", { name: "The funnel editor works on a computer" }),
    ).toBeInTheDocument();
    expect(error.closest("[data-editor]")).toHaveClass("hidden", "lg:flex");
  });
});

/**
 * A page scrollbar appearing narrows the row without a window `resize`, so the editor also watches
 * the row with a ResizeObserver. jsdom has none: these tests stub one that records, per instance,
 * its callback, what it observes and whether it was disconnected. Scoped to this block so the
 * tests above keep a browser without ResizeObserver (the preview's phone stays at scale 1).
 */
describe("FunnelEditor preview panel, as its row resizes", () => {
  type Observer = { callback: ResizeObserverCallback; targets: Element[]; disconnected: boolean };
  let observers: Observer[] = [];

  beforeEach(() => {
    observers = [];
    vi.stubGlobal(
      "ResizeObserver",
      class {
        private record: Observer;
        constructor(callback: ResizeObserverCallback) {
          this.record = { callback, targets: [], disconnected: false };
          observers.push(this.record);
        }
        observe(target: Element) {
          this.record.targets.push(target);
        }
        unobserve() {}
        disconnect() {
          this.record.disconnected = true;
        }
      },
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  /** The row holding the list, the splitter and the panel. */
  function row(): HTMLElement {
    const el = screen.getByRole("separator", { name: "Resize preview" }).parentElement;
    if (!el) throw new Error("no row");
    return el;
  }
  /** The live observers watching `el`. */
  const watching = (el: Element) =>
    observers.filter((o) => !o.disconnected && o.targets.includes(el));
  /** The row resizes on its own (no window `resize`), and its observers are told. */
  function resizeRow(width: number) {
    rowWidth = width;
    act(() => {
      for (const o of watching(row())) o.callback([], {} as ResizeObserver);
    });
  }

  it("recomputes the limits when the row narrows without a window resize", async () => {
    api.getAdminFunnel.mockResolvedValue(detail(def("goal", "time")));
    renderEditor();
    await previewPanel();
    const splitter = screen.getByRole("separator", { name: "Resize preview" });
    expect(splitter).toHaveAttribute("aria-valuemax", "856");
    expect(watching(row())).toHaveLength(1);

    // A scrollbar takes 17 px.
    resizeRow(1376 - 17);
    expect(splitter).toHaveAttribute("aria-valuemax", "839");
  });

  it("stops watching the row when the editor unmounts", async () => {
    api.getAdminFunnel.mockResolvedValue(detail(def("goal", "time")));
    const { unmount } = renderEditor();
    await previewPanel();
    const [observer] = watching(row());
    expect(observer?.disconnected).toBe(false);
    unmount();
    expect(observer?.disconnected).toBe(true);
  });

  it("watches the new row after a save re-mounts the editor", async () => {
    api.getAdminFunnel.mockResolvedValue(detail(def("goal", "time")));
    api.saveFunnelDraft.mockImplementation(async (_slug: string, definition: FunnelDefinition) =>
      detail(def("goal", "time"), definition, 2, "2026-11-03T10:00:00.000Z"),
    );
    renderEditor();
    await previewPanel();
    const before = row();
    const [oldObserver] = watching(before);

    await userEvent.click(screen.getByRole("button", { name: `Move “${NAME.goal}” down` }));
    await userEvent.click(screen.getByRole("button", { name: "Save changes" }));
    await screen.findByRole("button", { name: "Publish to visitors" });

    // The save changed the Editor's key: a new row element, and the old one's observer is gone.
    const after = row();
    expect(after).not.toBe(before);
    expect(oldObserver?.disconnected).toBe(true);
    expect(watching(after)).toHaveLength(1);
    resizeRow(943);
    expect(screen.getByRole("separator", { name: "Resize preview" })).toHaveAttribute(
      "aria-valuemax",
      "423",
    );
  });

  it("keeps a drag inside the limits when the row narrows during it", async () => {
    api.getAdminFunnel.mockResolvedValue(detail(def("goal", "time")));
    renderEditor();
    await previewPanel();
    const splitter = screen.getByRole("separator", { name: "Resize preview" });
    splitter.setPointerCapture = vi.fn();

    fireEvent.pointerDown(splitter, { pointerId: 1, button: 0, clientX: 900 });
    fireEvent.pointerMove(splitter, { pointerId: 1, clientX: 400 });
    expect(splitter).toHaveAttribute("aria-valuenow", "856");

    // The row narrows mid-drag; the pointer hasn't moved since.
    resizeRow(943);
    expect(splitter).toHaveAttribute("aria-valuemax", "423");
    expect(Number(splitter.getAttribute("aria-valuenow"))).toBeLessThanOrEqual(423);
  });
});
