// @vitest-environment jsdom
import {
  DEFAULT_FUNNEL_DEFINITION,
  toV2,
  type AdminFunnelDetailResponse,
  type FunnelDefinitionV2,
  type StoredFunnelDraft,
} from "@speakup/shared";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, configure, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiClientError } from "@/lib/api";
import { FunnelEditor } from "./funnel-editor";
import AdminFunnelEditorPage from "./page";
import { stubFlowLayout } from "./graph/flow-test-dom";
import { blockFunnel } from "./graph/block-test-funnel";
import { UNMUTED_V1_JSON, unmutedV1 } from "./graph/fixtures/unmuted-v1-blocks";
import { testFunnel } from "./graph/graph-test-funnel";
import { LIBRARY_DRAG_TYPE } from "./graph/library";
import { COLUMN_GAP, phonesOverlap } from "./graph/model";
import { resetUnsavedPreviewWidth } from "./preview-width";

// The editor draws its whole board, preview and pop-ups in jsdom: a step can take ~0.8 s on a fast
// machine, and CI runs every package's tests at once on a small runner, where Testing Library's
// 1 s default for `findBy*` ran out in 3 of 4 runs (#146). Wait longer; a real failure still fails.
configure({ asyncUtilTimeout: 5000 });
vi.setConfig({ testTimeout: 30_000 });

const api = vi.hoisted(() => ({
  getAdminFunnel: vi.fn(),
  saveFunnelDraft: vi.fn(),
  publishFunnel: vi.fn(),
  discardFunnelDraft: vi.fn(),
  heartbeatFunnelPresence: vi.fn(),
  leaveFunnelPresence: vi.fn(),
  getFunnelPresence: vi.fn(),
  getFunnelVersions: vi.fn(),
  getFunnelInsights: vi.fn(),
  rollbackFunnel: vi.fn(),
  getAdminScreens: vi.fn(),
  // The paywall's preview sells the /pricing plans.
  // A plain function, not a mock: resetAllMocks would drop its answer after the first test.
  getBillingPlans: async () => ({
    plans: [
      { id: "pro_monthly", name: "SpeakUp Pro", label: null, priceId: "p", discountId: null },
    ],
  }),
  setScreenStar: vi.fn(),
}));
vi.mock("@/lib/use-admin-api", () => ({ useApi: () => api }));
// Links and the router in the editor.
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  usePathname: () => "/funnels/spring",
}));

// The canvas (React Flow) only shows nodes it has measured: jsdom gets a fixed size for everything.
stubFlowLayout();

/**
 * The preview's limits depend on the width of the row holding the canvas, the side panel, the
 * splitter and the preview. jsdom has no layout, so every element reports this width; the editor
 * re-measures on window resize. A 1440 px window less the page padding (64 px) leaves the preview
 * 320–776 px.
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

/** The default funnel's screens `ids`, as the chain they play as. */
const graph = (...ids: string[]): FunnelDefinitionV2 =>
  toV2({
    version: 1,
    steps: ids.map((id) => {
      const step = DEFAULT_FUNNEL_DEFINITION.steps.find((s) => s.id === id);
      if (!step) throw new Error(id);
      return step;
    }),
  });

function detail(
  definition: StoredFunnelDraft,
  draft: StoredFunnelDraft | null = null,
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

const NAME = {
  goal: "What do you most want to improve?",
  time: "How much time can you practice per day?",
  exercise: "Record the speaking check",
};
const EMPTY: FunnelDefinitionV2 = { version: 2, start: "", nodes: {}, edges: [] };

/** A screen's card on the canvas: its accessible name starts with its title. */
const card = (title: string) =>
  screen.findByRole("group", { name: (name) => name.startsWith(`${title}, `) });

/** Selects a screen the way a keyboard user does: focus its card, press Enter. */
async function select(title: string) {
  (await card(title)).focus();
  await userEvent.keyboard("{Enter}");
}

/** Opens a screen in the pop-up the way a keyboard user does: select it, press Enter again. */
async function open(title: string) {
  await select(title);
  await userEvent.keyboard("{Enter}");
}

/** Removes a screen with the keyboard: select its card, press Delete. */
async function remove(title: string) {
  await select(title);
  await userEvent.keyboard("{Delete}");
}

/** The Preview panel: its header holds the device switch. */
async function previewPanel() {
  const heading = await screen.findByRole("heading", { name: "Preview" });
  const panel = heading.closest("section");
  if (!panel) throw new Error("no preview panel");
  return panel;
}
/** The page's preview (an open pop-up has its own, after it in the page). */
const preview = () => screen.getAllByTestId("live-preview")[0] as HTMLElement;

describe("FunnelEditor", () => {
  it("draws the funnel as a graph and previews the first screen", async () => {
    // A v1 list stored before graphs is edited as the chain it plays as.
    api.getAdminFunnel.mockResolvedValue(
      detail({
        version: 1,
        steps: DEFAULT_FUNNEL_DEFINITION.steps.filter((s) => s.id === "goal" || s.id === "time"),
      }),
    );
    renderEditor();

    await screen.findByRole("heading", { level: 1, name: "Spring" });
    expect(
      await screen.findByRole("group", {
        name: (name) => name.startsWith(`${NAME.goal}, Question, one answer, start`),
      }),
    ).toBeInTheDocument();
    expect(
      await screen.findByRole("group", {
        name: (name) => name.startsWith(`“Continue” on ${NAME.goal} leads to ${NAME.time}`),
      }),
    ).toBeInTheDocument();
    expect(preview()).toHaveAttribute("inert");
    expect(within(preview()).getByRole("heading", { name: NAME.goal })).toBeInTheDocument();
    // Nothing opened: no pop-up, and no side panel any more.
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.queryByRole("complementary")).not.toBeInTheDocument();
  });

  it("previews a selected screen, and opens it in a pop-up on Enter or a double-click", async () => {
    api.getAdminFunnel.mockResolvedValue(detail(graph("goal", "mic", "exercise")));
    renderEditor();

    await select(NAME.exercise);
    // Selecting previews it; it doesn't open anything yet.
    expect(
      within(preview()).getByRole("heading", { name: "Record the speaking check" }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

    // Enter on the selected screen opens it.
    await userEvent.keyboard("{Enter}");
    const dialog = screen.getByRole("dialog", { name: "Edit screen" });
    // Outside the editor, which is hidden below lg, like the publish pop-ups.
    expect(dialog.closest("[data-editor]")).toBeNull();
    expect(within(dialog).getByRole("heading", { name: "Speaking check" })).toBeInTheDocument();
    expect(within(dialog).getByText(/copy is built in/)).toBeInTheDocument();
    expect(within(dialog).getByRole("heading", { name: "Question and routing" })).toBeVisible();
    await userEvent.click(within(dialog).getByRole("button", { name: "Done" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

    // A double-click opens one too.
    fireEvent.doubleClick(await card(NAME.goal));
    expect(screen.getByRole("dialog", { name: "Edit screen" })).toBeInTheDocument();
  });

  it("edits a screen in the pop-up, and the preview and the board follow", async () => {
    api.getAdminFunnel.mockResolvedValue(detail(graph("goal", "time")));
    renderEditor();
    await open(NAME.time);
    const dialog = screen.getByRole("dialog", { name: "Edit screen" });
    const heading = within(dialog).getByRole("textbox", { name: "Heading" });
    await userEvent.clear(heading);
    await userEvent.type(heading, "Minutes a day?");
    expect(within(preview()).getByRole("heading", { name: "Minutes a day?" })).toBeInTheDocument();
    expect(await card("Minutes a day?")).toBeInTheDocument();
    expect(screen.getByText(/You have unsaved changes/)).toBeInTheDocument();
  });

  it("says where each option is wired, next to its arrows", async () => {
    const def = testFunnel();
    const goal = def.nodes.goal;
    if (goal?.template !== "single_choice") throw new Error("goal");
    def.nodes.goal = { ...goal, content: { ...goal.content, routeByAnswer: true } };
    def.edges = [
      { from: "goal", exit: "pitching", to: "intro", variant: "default" },
      ...def.edges.filter((e) => e.from !== "goal"),
    ];
    api.getAdminFunnel.mockResolvedValue(detail(graph("goal"), def));
    renderEditor();
    await open("What's your goal?");
    const dialog = screen.getByRole("dialog", { name: "Edit screen" });
    const options = within(dialog).getByRole("list", { name: "Options" });
    expect(within(options).getByText("→ Let's start · Default variation")).toBeInTheDocument();
    expect(within(options).getByText("not connected")).toBeInTheDocument();
    expect(within(options).getByRole("button", { name: "Move “Pitching” down" })).toBeVisible();
  });

  it("edits a screen's variations in tabs: add, make default, remove", async () => {
    api.getAdminFunnel.mockResolvedValue(detail(graph("goal"), testFunnel()));
    renderEditor();
    await open("Let's start");
    const dialog = screen.getByRole("dialog", { name: "Edit screen" });
    const tabs = within(dialog).getByRole("group", { name: "Variations" });
    // The phase-3 variation, and the default the editor gave the screen.
    expect(within(tabs).getByRole("button", { name: "default · Default" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await userEvent.click(within(tabs).getByRole("button", { name: "pitch" }));
    expect(within(dialog).getByRole("textbox", { name: "Heading" })).toHaveValue("Pitch time");
    // The pop-up's own preview shows the variation being edited.
    expect(
      within(within(dialog).getByTestId("live-preview")).getByRole("heading", {
        name: "Pitch time",
      }),
    ).toBeInTheDocument();
    // No rule builder: wires decide which variation a visitor sees.
    expect(within(dialog).queryByText(/Shown when/)).toBeNull();

    await userEvent.click(within(dialog).getByRole("button", { name: "Add variation" }));
    expect(within(tabs).getByRole("button", { name: "variation" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await userEvent.click(within(dialog).getByRole("button", { name: "Make default" }));
    expect(within(tabs).getByRole("button", { name: "variation · Default" })).toBeInTheDocument();
    await userEvent.click(within(tabs).getByRole("button", { name: "pitch" }));
    await userEvent.click(within(dialog).getByRole("button", { name: "Remove variation" }));
    expect(within(tabs).queryByRole("button", { name: "pitch" })).toBeNull();
    expect(screen.getByText(/You have unsaved changes/)).toBeInTheDocument();
  });

  it("adds a block screen variation that changes nothing yet, previewed as the screen", async () => {
    api.getAdminFunnel.mockResolvedValue(detail(graph("goal"), blockFunnel()));
    renderEditor();
    await open("Goodbye");
    const dialog = screen.getByRole("dialog", { name: "Edit screen" });
    // Its blocks, read only; its questions and routing are in its blocks too.
    expect(within(dialog).getByRole("list", { name: "Blocks" })).toHaveTextContent("See you");
    expect(within(dialog).queryByRole("heading", { name: "Question and routing" })).toBeNull();

    await userEvent.click(within(dialog).getByRole("button", { name: "Add variation" }));
    const tabs = within(dialog).getByRole("group", { name: "Variations" });
    expect(within(tabs).getByRole("button", { name: "variation" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(within(dialog).getByText(/This variation changes nothing yet/)).toBeInTheDocument();
    expect(
      within(within(dialog).getByTestId("live-preview")).getByRole("heading", { name: "See you" }),
    ).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "Edit as JSON" })).toBeInTheDocument();
    expect(screen.getByText(/You have unsaved changes/)).toBeInTheDocument();

    // It changes nothing yet, and the draft still saves (publishing is what refuses it).
    api.saveFunnelDraft.mockImplementation(async (_slug: string, definition: FunnelDefinitionV2) =>
      detail(graph("goal"), definition, 2, "2026-11-03T10:00:00.000Z"),
    );
    await userEvent.click(within(dialog).getByRole("button", { name: "Done" }));
    await userEvent.click(screen.getByRole("button", { name: "Save draft" }));
    const sent = api.saveFunnelDraft.mock.lastCall?.[1] as FunnelDefinitionV2;
    expect(sent.nodes.bye?.variants).toContainEqual({ id: "variation", content: {} });
  });

  it("edits the copy of a variation just made the default on its Default tab", async () => {
    api.getAdminFunnel.mockResolvedValue(detail(graph("goal"), testFunnel()));
    renderEditor();
    await open("Let's start");
    const dialog = screen.getByRole("dialog", { name: "Edit screen" });
    const tabs = within(dialog).getByRole("group", { name: "Variations" });
    await userEvent.click(within(tabs).getByRole("button", { name: "pitch" }));
    await userEvent.click(within(dialog).getByRole("button", { name: "Make default" }));
    expect(within(tabs).getByRole("button", { name: "pitch · Default" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    // The Default tab edits the screen itself, which now holds this variation's copy.
    const heading = within(dialog).getByRole("textbox", { name: "Heading" });
    expect(heading).toHaveValue("Pitch time");
    await userEvent.clear(heading);
    await userEvent.type(heading, "Pitch now");
    expect(
      within(within(dialog).getByTestId("live-preview")).getByRole("heading", {
        name: "Pitch now",
      }),
    ).toBeInTheDocument();
  });

  it("adds a screen after the selected one and saves the draft as a graph", async () => {
    api.getAdminFunnel.mockResolvedValue(detail(graph("goal", "time")));
    api.saveFunnelDraft.mockImplementation(async (_slug: string, definition: FunnelDefinitionV2) =>
      detail(graph("goal", "time"), definition, 2, "2026-11-03T10:00:00.000Z"),
    );
    renderEditor();
    await screen.findByRole("heading", { level: 1, name: "Spring" });
    expect(screen.queryByRole("button", { name: "Save draft" })).not.toBeInTheDocument();

    await select(NAME.goal);
    await userEvent.click(screen.getByRole("button", { name: "Add screen" }));
    await userEvent.click(screen.getByRole("button", { name: "Add “Blank block screen”" }));
    await userEvent.click(screen.getByRole("button", { name: "Save draft" }));

    // Sent with the state it was loaded at, so a save made elsewhere meanwhile is refused.
    expect(api.saveFunnelDraft).toHaveBeenCalledWith(
      "spring",
      expect.objectContaining({ version: 2, start: "goal" }),
      "2026-11-02T10:00:00.000Z",
    );
    const sent = api.saveFunnelDraft.mock.lastCall?.[1] as FunnelDefinitionV2;
    // In between: goal → the new block screen → time.
    expect(sent.edges).toEqual([
      { from: "goal", exit: "next", to: "blocks" },
      { from: "blocks", exit: "next", to: "time" },
    ]);
    expect(sent.nodes.blocks?.template).toBe("blocks");
    // The editor re-mounts with the saved state; focus lands on the next step, Publish.
    const publish = await screen.findByRole("button", { name: "Publish to visitors" });
    expect(publish).toHaveFocus();
    expect(screen.getByText(/Visitors still see version 2/)).toBeInTheDocument();
  });

  it("saves a half-built graph: a screen nothing leads to yet is work in progress", async () => {
    api.getAdminFunnel.mockResolvedValue(detail(graph("goal", "time")));
    api.saveFunnelDraft.mockImplementation(async (_slug: string, definition: FunnelDefinitionV2) =>
      detail(graph("goal", "time"), definition, 2, "2026-11-03T10:00:00.000Z"),
    );
    renderEditor();
    await screen.findByRole("heading", { level: 1, name: "Spring" });
    // Nothing selected: the new screen is on its own, and nothing leads to it.
    await userEvent.click(screen.getByRole("button", { name: "Add screen" }));
    await userEvent.click(screen.getByRole("button", { name: "Add “Blank block screen”" }));
    // Marked as something to fix before publishing, not before saving.
    expect(
      await screen.findByRole("group", {
        name: (name) => name.startsWith("New screen, Block screen. Fix to publish:"),
      }),
    ).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Save draft" }));
    const sent = api.saveFunnelDraft.mock.lastCall?.[1] as FunnelDefinitionV2;
    expect(Object.keys(sent.nodes)).toEqual(["goal", "time", "blocks"]);
    expect(sent.edges).toEqual([{ from: "goal", exit: "next", to: "time" }]);
    expect(await screen.findByRole("button", { name: "Publish to visitors" })).toBeInTheDocument();
  });

  it("opens the screen library beside the board, and closes it back to its button", async () => {
    api.getAdminFunnel.mockResolvedValue(detail(graph("goal", "time")));
    renderEditor();
    const add = await screen.findByRole("button", { name: "Add screen" });
    expect(add).toHaveAttribute("aria-expanded", "false");
    await userEvent.click(add);
    expect(add).toHaveAttribute("aria-expanded", "true");
    const library = screen.getByRole("complementary", { name: "Screen library" });
    // Adding keeps it open, for the next screen.
    await userEvent.click(
      within(library).getByRole("button", { name: "Add “Blank block screen”" }),
    );
    expect(screen.getByRole("complementary", { name: "Screen library" })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Close the screen library" }));
    expect(screen.queryByRole("complementary")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Add screen" })).toHaveFocus();
  });

  it("refreshes the screen library after a save, so new and renamed screens are listed", async () => {
    api.getAdminFunnel.mockResolvedValue(detail(graph("goal", "time")));
    api.getAdminScreens.mockResolvedValue({ screens: [] });
    api.saveFunnelDraft.mockImplementation(async (_slug: string, definition: FunnelDefinitionV2) =>
      detail(graph("goal", "time"), definition, 2, "2026-11-03T10:00:00.000Z"),
    );
    renderEditor();
    await userEvent.click(await screen.findByRole("button", { name: "Add screen" }));
    await userEvent.click(screen.getByRole("button", { name: "Screens" }));
    await screen.findByText("No screen matches.");
    expect(api.getAdminScreens).toHaveBeenCalledTimes(1);
    await userEvent.click(screen.getByRole("button", { name: "New" }));
    await userEvent.click(screen.getByRole("button", { name: "Add “Blank block screen”" }));
    await userEvent.click(screen.getByRole("button", { name: "Save draft" }));
    await screen.findByRole("button", { name: "Publish to visitors" });
    // Opened again within its 30 s freshness, the library still asks for the saved screens.
    await userEvent.click(screen.getByRole("button", { name: "Add screen" }));
    await userEvent.click(screen.getByRole("button", { name: "Screens" }));
    await vi.waitFor(() => expect(api.getAdminScreens).toHaveBeenCalledTimes(2));
  });

  it("adds a screen dragged from the library where it's dropped on the board", async () => {
    api.getAdminFunnel.mockResolvedValue(detail(graph("goal", "time")));
    renderEditor();
    await userEvent.click(await screen.findByRole("button", { name: "Add screen" }));
    const data = JSON.stringify({ blank: "blocks" });
    const dataTransfer = {
      types: [LIBRARY_DRAG_TYPE],
      getData: (type: string) => (type === LIBRARY_DRAG_TYPE ? data : ""),
      dropEffect: "none",
    };
    const board = document.querySelector(".react-flow");
    if (!board) throw new Error("no board");
    fireEvent.dragOver(board, { dataTransfer });
    expect(dataTransfer.dropEffect).toBe("copy");
    fireEvent.drop(board, { dataTransfer, clientX: 400, clientY: 300 });
    expect(await card("New screen")).toBeInTheDocument();
    expect(screen.getByText(/You have unsaved changes/)).toBeInTheDocument();

    // Anything else dragged over the board is refused.
    const other = { types: ["text/plain"], getData: () => "hi", dropEffect: "none" };
    fireEvent.dragOver(board, { dataTransfer: other });
    expect(other.dropEffect).toBe("none");
  });

  it("gives a draft's phase-3 variations a default when it opens, unsaved changes none", async () => {
    // `intro` has one variation with a rule and no default, as phase 3 saved them.
    api.getAdminFunnel.mockResolvedValue(detail(graph("goal"), testFunnel()));
    renderEditor();
    const intro = await card("Let's start");
    await userEvent.click(within(intro).getByRole("button", { name: "Expand" }));
    expect(within(await card("Let's start")).getByText("Default")).toBeInTheDocument();
    expect(screen.queryByText(/You have unsaved changes/)).toBeNull();
  });

  it("shows the draft as JSON, and applies a valid edit as unsaved changes", async () => {
    api.getAdminFunnel.mockResolvedValue(detail(graph("goal", "time")));
    renderEditor();
    await screen.findByRole("heading", { level: 1, name: "Spring" });
    await userEvent.click(screen.getByRole("button", { name: "JSON" }));
    const dialog = screen.getByRole("dialog", { name: "Funnel JSON" });
    const text = within(dialog).getByRole("textbox", { name: "The draft, as JSON" });
    expect(text).toHaveClass("font-mono");
    const shown = JSON.parse((text as HTMLTextAreaElement).value) as FunnelDefinitionV2;
    expect(shown).toMatchObject({ version: 2, start: "goal" });

    const time = shown.nodes.time;
    if (time?.template !== "single_choice") throw new Error("time");
    shown.nodes.time = { ...time, content: { ...time.content, heading: "Minutes a day?" } };
    fireEvent.change(text, { target: { value: JSON.stringify(shown, null, 2) } });
    await userEvent.click(within(dialog).getByRole("button", { name: "Apply" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(await card("Minutes a day?")).toBeInTheDocument();
    expect(screen.getByText(/You have unsaved changes/)).toBeInTheDocument();
    expect(api.saveFunnelDraft).not.toHaveBeenCalled();
  });

  it("takes the Unmuted v1 block funnel pasted as JSON: previews it, saves it with its theme, publishes it after the /f warning", async () => {
    api.getAdminFunnel.mockResolvedValue(detail(graph("goal", "time")));
    api.saveFunnelDraft.mockImplementation(async (_slug: string, definition: FunnelDefinitionV2) =>
      detail(graph("goal", "time"), definition, 2, "2026-11-03T10:00:00.000Z"),
    );
    api.publishFunnel.mockImplementation(async () => detail(unmutedV1(), null, 3));
    renderEditor();
    await screen.findByRole("heading", { level: 1, name: "Spring" });
    await userEvent.click(screen.getByRole("button", { name: "JSON" }));
    const dialog = screen.getByRole("dialog", { name: "Funnel JSON" });
    const text = within(dialog).getByRole("textbox", { name: "The draft, as JSON" });
    fireEvent.change(text, { target: { value: UNMUTED_V1_JSON } });
    await userEvent.click(within(dialog).getByRole("button", { name: "Apply" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

    // The board and the preview draw its block screens, in its theme.
    expect(await card("You’re smarter than you sound.")).toBeInTheDocument();
    const shown = within(preview()).getByTestId("block-theme");
    expect(shown.style.getPropertyValue("--fb-color-accent")).toBe(
      unmutedV1().theme?.colors.accent,
    );
    expect(within(preview()).getByRole("heading", { name: /You’re smarter/ })).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "Save draft" }));
    const sent = api.saveFunnelDraft.mock.lastCall?.[1] as FunnelDefinitionV2;
    const pasted = unmutedV1();
    expect(sent.theme).toEqual(pasted.theme);
    expect(sent.start).toBe(pasted.start);
    expect(sent.edges).toEqual(pasted.edges);
    expect(Object.keys(sent.nodes)).toEqual(Object.keys(pasted.nodes));
    for (const [id, node] of Object.entries(pasted.nodes)) {
      expect(sent.nodes[id], id).toEqual(node);
    }

    await userEvent.click(await screen.findByRole("button", { name: "Publish to visitors" }));
    const warning = screen.getByRole("dialog", { name: "Block funnels don't play at /f yet." });
    expect(warning).toHaveTextContent("/f/spring will show a 404");
    expect(api.publishFunnel).not.toHaveBeenCalled();
    await userEvent.click(within(warning).getByRole("button", { name: "Publish anyway" }));
    expect(api.publishFunnel).toHaveBeenCalledWith("spring", "2026-11-03T10:00:00.000Z");
  });

  it("edits the theme beside the board: the preview redraws in it and Save sends it with the draft", async () => {
    api.getAdminFunnel.mockResolvedValue(detail(graph("goal"), blockFunnel()));
    api.saveFunnelDraft.mockImplementation(async (_slug: string, definition: FunnelDefinitionV2) =>
      detail(graph("goal"), definition, 2, "2026-11-03T10:00:00.000Z"),
    );
    renderEditor();
    const open = await screen.findByRole("button", { name: "Theme" });
    expect(open).toHaveAttribute("aria-expanded", "false");
    await userEvent.click(open);
    const panel = screen.getByRole("complementary", { name: "Theme" });
    fireEvent.change(within(panel).getByRole("textbox", { name: "Primary" }), {
      target: { value: "#0A3FB0" },
    });
    expect(
      within(preview()).getByTestId("block-theme").style.getPropertyValue("--fb-color-primary"),
    ).toBe("#0A3FB0");

    await userEvent.click(screen.getByRole("button", { name: "Save draft" }));
    const sent = api.saveFunnelDraft.mock.lastCall?.[1] as FunnelDefinitionV2;
    expect(sent.theme?.colors.primary).toBe("#0A3FB0");
    expect(sent.theme?.font).toBe(blockFunnel().theme?.font);
  });

  it("the theme panel and the block inspector edit one draft: Save sends both, Publish checks the inspector's colour", async () => {
    api.getAdminFunnel.mockResolvedValue(detail(graph("goal"), unmutedV1()));
    api.saveFunnelDraft.mockImplementation(async (_slug: string, definition: FunnelDefinitionV2) =>
      detail(graph("goal"), definition, 2, "2026-11-03T10:00:00.000Z"),
    );
    renderEditor();
    await userEvent.click(await screen.findByRole("button", { name: "Theme" }));
    const panel = () => screen.getByRole("complementary", { name: "Theme" });
    fireEvent.change(within(panel()).getByRole("textbox", { name: "Primary" }), {
      target: { value: "#0A3FB0" },
    });

    // The block screen opened in the inspector is previewed in the theme just changed.
    fireEvent.doubleClick(await card("You’re smarter than you sound."));
    const dialog = screen.getByRole("dialog", { name: "Edit screen" });
    expect(
      within(dialog).getByTestId("block-theme").style.getPropertyValue("--fb-color-primary"),
    ).toBe("#0A3FB0");
    // A colour that can't be read on the screen's background (Border on Background).
    await userEvent.click(within(dialog).getByRole("button", { name: /^Heading/ }));
    const heading = within(dialog).getByRole("region", { name: "Heading block" });
    await userEvent.selectOptions(within(heading).getByRole("combobox", { name: "Colour" }), [
      "border",
    ]);
    await userEvent.click(within(dialog).getByRole("button", { name: "Done" }));

    // A theme change after the block edit keeps it; the panel still holds the first change.
    expect(within(panel()).getByRole("textbox", { name: "Primary" })).toHaveValue("#0A3FB0");
    fireEvent.change(within(panel()).getByRole("textbox", { name: "Accent" }), {
      target: { value: "#0B6E4F" },
    });
    expect(
      within(preview()).getByTestId("block-theme").style.getPropertyValue("--fb-color-accent"),
    ).toBe("#0B6E4F");

    await userEvent.click(screen.getByRole("button", { name: "Save draft" }));
    const sent = api.saveFunnelDraft.mock.lastCall?.[1] as FunnelDefinitionV2;
    expect(sent.theme?.colors.primary).toBe("#0A3FB0");
    expect(sent.theme?.colors.accent).toBe("#0B6E4F");
    const hero = sent.nodes.hero;
    if (hero?.template !== "blocks") throw new Error("hero is a block screen");
    expect(hero.content.blocks.find((b) => b.id === "title")).toMatchObject({ color: "border" });

    // Publishing the saved draft stops at the colour set in the inspector.
    await userEvent.click(await screen.findByRole("button", { name: "Publish to visitors" }));
    const refused = screen.getByRole("dialog", { name: "Some text is hard to read" });
    expect(refused).toHaveTextContent("Screen “hero”");
    expect(refused).toHaveTextContent(/Heading "border" on "background" has contrast 1\.\d\d:1/);
    expect(api.publishFunnel).not.toHaveBeenCalled();
  });

  it("closes the theme back to its button", async () => {
    api.getAdminFunnel.mockResolvedValue(detail(graph("goal")));
    renderEditor();
    await userEvent.click(await screen.findByRole("button", { name: "Theme" }));
    await userEvent.click(screen.getByRole("button", { name: "Close the theme" }));
    expect(screen.queryByRole("complementary", { name: "Theme" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Theme" })).toHaveFocus();
  });

  it("refuses JSON that isn't a valid draft, with the errors' paths; Cancel discards", async () => {
    api.getAdminFunnel.mockResolvedValue(detail(graph("goal", "time")));
    renderEditor();
    await screen.findByRole("heading", { level: 1, name: "Spring" });
    await userEvent.click(screen.getByRole("button", { name: "JSON" }));
    const dialog = screen.getByRole("dialog", { name: "Funnel JSON" });
    const text = within(dialog).getByRole("textbox", { name: "The draft, as JSON" });
    const original = (text as HTMLTextAreaElement).value;

    fireEvent.change(text, { target: { value: "{ nope" } });
    await userEvent.click(within(dialog).getByRole("button", { name: "Apply" }));
    expect(within(dialog).getByRole("alert")).toHaveTextContent(/isn't valid JSON/);

    const broken = JSON.parse(original) as FunnelDefinitionV2;
    const time = broken.nodes.time;
    if (time?.template !== "single_choice") throw new Error("time");
    broken.nodes.time = { ...time, content: { ...time.content, heading: "" } };
    fireEvent.change(text, { target: { value: JSON.stringify(broken) } });
    await userEvent.click(within(dialog).getByRole("button", { name: "Apply" }));
    expect(within(dialog).getByRole("alert")).toHaveTextContent(
      "nodes.time.content.heading: Can't be empty",
    );
    expect(text).toHaveAccessibleDescription(/Can't be empty/);

    await userEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.queryByText(/You have unsaved changes/)).toBeNull();
  });

  it("lays out a draft whose phones overlap when it opens, without unsaved changes", async () => {
    // As the old card editor saved it: one column, rows 200 px apart.
    const old = graph("goal", "time", "exercise");
    Object.keys(old.nodes).forEach((id, i) => {
      const node = old.nodes[id];
      if (node) old.nodes[id] = { ...node, position: { x: 0, y: i * 200 } };
    });
    api.getAdminFunnel.mockResolvedValue(detail(graph("goal"), old));
    renderEditor();
    await screen.findByRole("heading", { level: 1, name: "Spring" });
    expect(screen.queryByText(/You have unsaved changes/)).toBeNull();
    expect(screen.queryByRole("button", { name: "Save draft" })).toBeNull();
    // What the editor now holds (and would save): no phone on top of another.
    await userEvent.click(screen.getByRole("button", { name: "JSON" }));
    const text = within(screen.getByRole("dialog", { name: "Funnel JSON" })).getByRole("textbox");
    const held = JSON.parse((text as HTMLTextAreaElement).value) as FunnelDefinitionV2;
    expect(phonesOverlap(held)).toBe(false);
  });

  it("re-lays out the whole board with Arrange, as an unsaved change", async () => {
    // Placed by hand, far apart: nothing overlaps, so it opens as it was saved.
    const spread = graph("goal", "time");
    Object.keys(spread.nodes).forEach((id, i) => {
      const node = spread.nodes[id];
      if (node) spread.nodes[id] = { ...node, position: { x: i * 2000, y: i * 1500 } };
    });
    api.getAdminFunnel.mockResolvedValue(detail(graph("goal"), spread));
    api.saveFunnelDraft.mockImplementation(async (_slug: string, definition: FunnelDefinitionV2) =>
      detail(graph("goal"), definition, 2, "2026-11-03T10:00:00.000Z"),
    );
    renderEditor();
    await screen.findByRole("heading", { level: 1, name: "Spring" });
    expect(screen.queryByText(/You have unsaved changes/)).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Arrange" }));
    expect(screen.getByText(/You have unsaved changes/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Save draft" }));
    const sent = api.saveFunnelDraft.mock.lastCall?.[1] as FunnelDefinitionV2;
    expect(sent.nodes.time?.position).toEqual({ x: COLUMN_GAP, y: 0 });
  });

  it("saves a funnel with no screens and lists what's missing", async () => {
    api.getAdminFunnel.mockResolvedValue(detail(graph("goal")));
    api.saveFunnelDraft.mockImplementation(async (_slug: string, definition: FunnelDefinitionV2) =>
      detail(graph("goal"), definition, 2, "2026-11-03T10:00:00.000Z"),
    );
    renderEditor();
    await remove(NAME.goal);

    // Missing screens are a note, not a problem: Save still works.
    const missing = screen.getByText("Missing screens").parentElement as HTMLElement;
    expect(missing).toHaveTextContent(/Sign-up screen.*needed to publish/);
    expect(missing).toHaveTextContent(/Paywall.*suggested/);
    expect(
      within(await previewPanel()).getByText("Add a screen to preview it here."),
    ).toBeVisible();
    await userEvent.click(screen.getByRole("button", { name: "Save draft" }));
    expect(api.saveFunnelDraft).toHaveBeenCalledWith("spring", EMPTY, "2026-11-02T10:00:00.000Z");
  });

  it("shows when the funnel was changed somewhere else", async () => {
    api.getAdminFunnel.mockResolvedValue(detail(graph("goal", "time")));
    api.saveFunnelDraft.mockRejectedValue(
      new ApiClientError(
        409,
        "WRONG_STATE",
        "This funnel was changed somewhere else. Reload to see the latest version.",
      ),
    );
    renderEditor();
    await remove(NAME.time);
    await userEvent.click(screen.getByRole("button", { name: "Save draft" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "This funnel was changed somewhere else. Reload to see the latest version.",
    );
  });

  it("links to a test run of the saved screens, and asks before it drops unsaved edits", async () => {
    api.getAdminFunnel.mockResolvedValue(detail(graph("goal", "time")));
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    renderEditor();
    const tryIt = await screen.findByRole("link", { name: "Try it" });
    expect(tryIt).toHaveAttribute("href", "/funnels/spring/try");
    await remove(NAME.time);
    expect(tryIt).toHaveAccessibleDescription(
      "You have unsaved changes. Try it uses the saved screens.",
    );
    const click = new MouseEvent("click", { bubbles: true, cancelable: true });
    tryIt.dispatchEvent(click);
    expect(confirm).toHaveBeenCalled();
    expect(click.defaultPrevented).toBe(true);
  });

  it("publishes saved changes with sign-up and paywall straight away", async () => {
    const full = graph("goal", "exercise", "auth", "paywall");
    api.getAdminFunnel.mockResolvedValue(detail(graph("goal", "exercise", "auth"), full));
    api.publishFunnel.mockResolvedValue(detail(full, null, 3));
    renderEditor();

    await userEvent.click(await screen.findByRole("button", { name: "Publish to visitors" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(api.publishFunnel).toHaveBeenCalledWith("spring", "2026-11-02T10:00:00.000Z");
    expect(await screen.findByText("No unpublished changes.")).toBeInTheDocument();
    expect(screen.getByText(/visitors see version 3/)).toBeInTheDocument();
  });

  it("publishes a saved draft whose variations have rules and no default, nothing to fix", async () => {
    // Saved by the phase-3 editor: a variation chosen by rule, no default yet.
    const full = graph("goal", "time", "exercise", "auth", "paywall");
    const time = full.nodes.time;
    if (time?.template !== "single_choice") throw new Error("time");
    full.nodes.time = {
      ...time,
      variants: [
        {
          id: "goal-set",
          when: { answer: "goal", op: "answered" },
          content: { heading: "Minutes a day?" },
        },
      ],
    };
    api.getAdminFunnel.mockResolvedValue(detail(graph("goal", "exercise", "auth"), full));
    api.publishFunnel.mockResolvedValue(detail(full, null, 3));
    renderEditor();
    await screen.findByRole("heading", { level: 1, name: "Spring" });
    expect(screen.queryByText(/Choose a default/)).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Publish to visitors" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(api.publishFunnel).toHaveBeenCalledWith("spring", "2026-11-02T10:00:00.000Z");
  });

  it("won't publish without a sign-up screen, from a pop-up outside the hidden-below-lg editor", async () => {
    api.getAdminFunnel.mockResolvedValue(detail(graph("goal"), graph("goal", "time")));
    const { container } = renderEditor();

    await userEvent.click(await screen.findByRole("button", { name: "Publish to visitors" }));
    const dialog = screen.getByRole("dialog", { name: "Sign-up screen missing" });
    expect(dialog).toHaveAccessibleDescription(
      "You forgot to add a sign-up screen. You can't publish without it.",
    );
    // Inside the `hidden lg:flex` wrapper, a window shrunk below lg would stop painting the open
    // modal while the page behind it stays inert.
    expect(dialog.closest("[data-editor]")).toBeNull();
    expect(container.querySelector("[data-editor]")).toHaveClass("hidden", "lg:flex");
    await userEvent.click(within(dialog).getByRole("button", { name: "Got it" }));
    expect(api.publishFunnel).not.toHaveBeenCalled();
  });

  it("shows the API's publish refusal like any other publish error", async () => {
    const full = graph("goal", "exercise", "auth", "paywall");
    api.getAdminFunnel.mockResolvedValue(detail(graph("goal"), full));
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
    const noPaywall = graph("goal", "exercise", "auth");
    api.getAdminFunnel.mockResolvedValue(detail(graph("goal"), noPaywall));
    api.publishFunnel.mockResolvedValue(detail(noPaywall, null, 3));
    renderEditor();

    await userEvent.click(await screen.findByRole("button", { name: "Publish to visitors" }));
    const dialog = screen.getByRole("dialog", { name: "There's no paywall. Add one?" });
    expect(within(dialog).getByRole("button", { name: "Add paywall" })).toHaveFocus();
    await userEvent.click(within(dialog).getByRole("button", { name: "Publish anyway" }));
    expect(api.publishFunnel).toHaveBeenCalledWith("spring", "2026-11-02T10:00:00.000Z");
    expect(await screen.findByText(/visitors see version 3/)).toBeInTheDocument();
  });

  it("adds the paywall at the end of the path without one, unsaved, and never publishes by itself", async () => {
    api.getAdminFunnel.mockResolvedValue(detail(graph("goal"), graph("goal", "exercise", "auth")));
    renderEditor();

    await userEvent.click(await screen.findByRole("button", { name: "Publish to visitors" }));
    await userEvent.click(screen.getByRole("button", { name: "Add paywall" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(api.publishFunnel).not.toHaveBeenCalled();
    expect(
      await screen.findByRole("group", {
        name: (name) => name.startsWith("“Continue” on Create an account leads to Paywall"),
      }),
    ).toBeInTheDocument();
    expect(screen.getByText(/You have unsaved changes/)).toBeInTheDocument();
    // Selected: the preview shows it.
    expect(within(preview()).getByRole("heading", { name: "Paywall" })).toBeInTheDocument();
    expect(screen.getByText("Added the paywall. Save, then publish.")).toBeInTheDocument();
  });

  it("asks before discarding saved changes", async () => {
    api.getAdminFunnel.mockResolvedValue(detail(graph("goal"), graph("goal", "time")));
    api.discardFunnelDraft.mockResolvedValue(
      detail(graph("goal"), null, 2, "2026-11-04T10:00:00.000Z"),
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
      ...detail(graph("goal")),
      funnel: { ...detail(graph("goal")).funnel, hasDraft: true },
      draftInvalid: true,
    });
    renderEditor();
    expect(await screen.findByText(/no longer pass today’s checks/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Publish to visitors" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Discard changes" })).toBeEnabled();
  });

  it("rolls back to an older version from the version history", async () => {
    api.getAdminFunnel.mockResolvedValue(detail(graph("goal", "time"), null, 2));
    api.getFunnelVersions.mockResolvedValue({
      versions: [
        { version: 2, createdAt: "2026-11-02T10:00:00.000Z", screens: 2, current: true },
        { version: 1, createdAt: "2026-11-01T10:00:00.000Z", screens: 1, current: false },
      ],
    });
    api.rollbackFunnel.mockResolvedValue(
      detail(graph("goal"), null, 3, "2026-11-05T10:00:00.000Z"),
    );
    renderEditor();
    await userEvent.click(await screen.findByRole("button", { name: "Versions" }));
    const panel = screen.getByRole("dialog", { name: "Versions" });
    await userEvent.click(
      await within(panel).findByRole("button", { name: "Roll back to version 1" }),
    );
    const dialog = screen.getByRole("dialog", { name: "Publish version 1 again?" });
    // Outside the editor, which is hidden below lg, like the publish pop-ups.
    expect(dialog.closest("[data-editor]")).toBeNull();
    await userEvent.click(within(dialog).getByRole("button", { name: "Publish version 1" }));
    expect(api.rollbackFunnel).toHaveBeenCalledWith("spring", 1, "2026-11-02T10:00:00.000Z");
    // The editor re-mounts with what visitors now see; the list is asked for again.
    expect(await screen.findByText(/visitors see version 3/)).toBeInTheDocument();
    expect(screen.getByText("Rolled back. Visitors now see version 3.")).toBeInTheDocument();
    expect(api.getFunnelVersions.mock.calls.length).toBeGreaterThan(1);
  });

  it("shows a no-access screen on 403 and a not-found screen on 404", async () => {
    api.getAdminFunnel.mockRejectedValue(new ApiClientError(403, "FORBIDDEN", "Admins only"));
    const { unmount } = renderEditor();
    expect(await screen.findByRole("heading", { name: "This page is for admins" })).toBeVisible();
    // Back to the funnels list: this app has no /app to go back to.
    expect(screen.getByRole("link", { name: /All funnels/ })).toHaveAttribute("href", "/funnels");
    expect(screen.queryByRole("link", { name: /Back to the app/ })).toBeNull();
    unmount();

    api.getAdminFunnel.mockRejectedValue(new ApiClientError(404, "NOT_FOUND", "Funnel not found"));
    renderEditor();
    expect(
      await screen.findByRole("heading", { name: "There’s no funnel at this link" }),
    ).toBeVisible();
    expect(screen.getByRole("link", { name: /All funnels/ })).toHaveAttribute("href", "/funnels");
  });

  it("saving doesn't send a leave: the editor stays open for other admins", async () => {
    // jsdom has no matchMedia; a wide window turns presence on (below lg nothing is sent).
    window.matchMedia = vi.fn((query: string) => ({
      matches: !query.includes("reduced-motion"),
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
      api.getAdminFunnel.mockResolvedValue(detail(graph("goal", "time")));
      api.saveFunnelDraft.mockImplementation(
        async (_slug: string, definition: FunnelDefinitionV2) =>
          detail(graph("goal", "time"), definition, 2, "2026-11-03T10:00:00.000Z"),
      );
      renderEditor();
      await remove(NAME.time);
      await userEvent.click(screen.getByRole("button", { name: "Save draft" }));
      expect(await screen.findByText(/Changes saved but not published/)).toBeInTheDocument();
      expect(api.heartbeatFunnelPresence).toHaveBeenCalledWith("spring");
      expect(api.leaveFunnelPresence).not.toHaveBeenCalled();
    } finally {
      // @ts-expect-error put jsdom back the way it was
      delete window.matchMedia;
    }
  });
});

describe("FunnelEditor preview panel", () => {
  it("hides and shows the preview with the tab on its edge, and remembers it", async () => {
    api.getAdminFunnel.mockResolvedValue(detail(graph("goal", "time")));
    const { unmount } = renderEditor();
    await previewPanel();
    const hide = screen.getByRole("button", { name: "Hide preview" });
    expect(hide).toHaveAttribute("aria-expanded", "true");
    await userEvent.click(hide);
    expect(screen.queryByRole("heading", { name: "Preview" })).not.toBeInTheDocument();
    expect(screen.queryByRole("separator", { name: "Resize preview" })).not.toBeInTheDocument();
    const show = screen.getByRole("button", { name: "Show preview" });
    expect(show).toHaveAttribute("aria-expanded", "false");
    expect(show).toHaveFocus();
    expect(localStorage.getItem("speakup.funnel-preview-shown")).toBe("false");

    // Opened again later: still hidden.
    unmount();
    renderEditor();
    await screen.findByRole("heading", { level: 1, name: "Spring" });
    expect(screen.getByRole("button", { name: "Show preview" })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Show preview" }));
    expect(await previewPanel()).toBeInTheDocument();
    expect(localStorage.getItem("speakup.funnel-preview-shown")).toBe("true");
  });

  it("switches the preview to desktop and remembers it for the test run too", async () => {
    api.getAdminFunnel.mockResolvedValue(detail(graph("goal", "time")));
    renderEditor();
    const panel = await previewPanel();
    expect(panel.querySelector("[data-device]")).toHaveAttribute("data-device", "phone");

    await userEvent.click(within(panel).getByRole("button", { name: "Desktop" }));
    expect(panel.querySelector("[data-device]")).toHaveAttribute("data-device", "web");
    // The browser bar, drawn above the viewport, shows the funnel's address.
    expect(within(panel).getByTestId("browser-bar")).toHaveTextContent("/f/spring");
    expect(localStorage.getItem("speakup.funnel-preview-device")).toBe("web");
  });

  it("opens on the device chosen last time", async () => {
    localStorage.setItem("speakup.funnel-preview-device", "web");
    api.getAdminFunnel.mockResolvedValue(detail(graph("goal", "time")));
    renderEditor();
    const panel = await previewPanel();
    expect(panel.querySelector("[data-device]")).toHaveAttribute("data-device", "web");
  });

  it("resizes the preview with the arrow keys, within its limits, and remembers the width", async () => {
    api.getAdminFunnel.mockResolvedValue(detail(graph("goal", "time")));
    renderEditor();
    const panel = await previewPanel();
    const splitter = screen.getByRole("separator", { name: "Resize preview" });
    expect(splitter).toHaveAttribute("tabindex", "0");
    expect(splitter).toHaveAttribute("aria-valuenow", "400");
    expect(splitter).toHaveAttribute("aria-valuemin", "320");
    expect(splitter).toHaveAttribute("aria-valuemax", "776");
    expect(panel.style.width).toBe("400px");

    // The preview is on the right: Left makes it wider, Right narrower.
    splitter.focus();
    await userEvent.keyboard("{ArrowLeft}");
    expect(panel.style.width).toBe("416px");
    expect(localStorage.getItem("speakup.funnel-preview-width")).toBe("416");
    await userEvent.keyboard("{Shift>}{ArrowLeft}{/Shift}");
    expect(splitter).toHaveAttribute("aria-valuenow", "480");
    await userEvent.keyboard("{ArrowRight}");
    expect(splitter).toHaveAttribute("aria-valuenow", "464");
    await userEvent.keyboard("{Home}");
    expect(splitter).toHaveAttribute("aria-valuenow", "320");
    await userEvent.keyboard("{End}");
    expect(splitter).toHaveAttribute("aria-valuenow", "776");
    await userEvent.keyboard("{ArrowLeft}");
    expect(splitter).toHaveAttribute("aria-valuenow", "776");
  });

  it("keeps a remembered width inside a smaller window, leaving the canvas and panel 560 px", async () => {
    localStorage.setItem("speakup.funnel-preview-width", "900");
    // A 1024 px window on Windows: 17 px scrollbar and 64 px page padding leave a 943 px row.
    setRowWidth(943);
    api.getAdminFunnel.mockResolvedValue(detail(graph("goal", "time")));
    renderEditor();
    const panel = await previewPanel();
    const splitter = screen.getByRole("separator", { name: "Resize preview" });
    expect(splitter).toHaveAttribute("aria-valuenow", "343");
    // The 40 px the width limit counts for the splitter: w-6 plus mx-2 on each side.
    expect(splitter).toHaveClass("w-6", "mx-2");
    expect(943 - 24 - 16 - parseFloat(panel.style.width)).toBe(560);

    // Recomputed when the row changes, and the remembered width was kept.
    act(() => setRowWidth(1500));
    expect(splitter).toHaveAttribute("aria-valuenow", "900");
  });

  it("falls back to the default width when the stored one is corrupt", async () => {
    localStorage.setItem("speakup.funnel-preview-width", "wide");
    api.getAdminFunnel.mockResolvedValue(detail(graph("goal", "time")));
    renderEditor();
    await previewPanel();
    expect(screen.getByRole("separator", { name: "Resize preview" })).toHaveAttribute(
      "aria-valuenow",
      "400",
    );
  });

  it("resizes the preview by dragging the splitter, remembering the width once it ends", async () => {
    api.getAdminFunnel.mockResolvedValue(detail(graph("goal", "time")));
    renderEditor();
    const panel = await previewPanel();
    const splitter = screen.getByRole("separator", { name: "Resize preview" });
    // jsdom has no pointer capture.
    splitter.setPointerCapture = vi.fn();
    const setItem = vi.spyOn(Storage.prototype, "setItem");

    fireEvent.pointerDown(splitter, { pointerId: 1, button: 0, clientX: 900 });
    expect(document.body.style.cursor).toBe("col-resize");
    fireEvent.pointerMove(splitter, { pointerId: 1, clientX: 800 });
    expect(panel.style.width).toBe("500px");
    fireEvent.pointerMove(splitter, { pointerId: 1, clientX: 1200 });
    expect(splitter).toHaveAttribute("aria-valuenow", "320");
    expect(setItem).not.toHaveBeenCalledWith("speakup.funnel-preview-width", expect.anything());
    fireEvent.pointerUp(splitter, { pointerId: 1, clientX: 1200 });
    expect(document.body.style.cursor).toBe("");
    expect(localStorage.getItem("speakup.funnel-preview-width")).toBe("320");
  });

  it("keeps the dragged width when the browser won't store it", async () => {
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new DOMException("full", "QuotaExceededError");
    });
    api.getAdminFunnel.mockResolvedValue(detail(graph("goal", "time")));
    renderEditor();
    const panel = await previewPanel();
    const splitter = screen.getByRole("separator", { name: "Resize preview" });
    splitter.setPointerCapture = vi.fn();
    fireEvent.pointerDown(splitter, { pointerId: 1, button: 0, clientX: 900 });
    fireEvent.pointerMove(splitter, { pointerId: 1, clientX: 800 });
    fireEvent.pointerUp(splitter, { pointerId: 1, clientX: 800 });
    expect(panel.style.width).toBe("500px");
    splitter.focus();
    await userEvent.keyboard("{ArrowLeft}");
    expect(splitter).toHaveAttribute("aria-valuenow", "516");
  });

  it("floats the funnel's name and small actions over the board, with no header bar", async () => {
    api.getAdminFunnel.mockResolvedValue(detail(graph("goal", "time"), graph("goal", "time")));
    renderEditor();
    const title = await screen.findByRole("heading", { level: 1, name: "Spring" });
    const board = screen.getByRole("region", { name: "Funnel graph" });
    const actions = screen.getByRole("group", { name: "Funnel actions" });
    // Over the board, top left: the name, status and version, and the actions next to them.
    expect(board).toContainElement(title);
    expect(board).toContainElement(actions);
    expect(board).toContainElement(screen.getByText(/Live · visitors see version 2/));
    for (const name of ["Publish to visitors", "Versions", "Add screen"]) {
      expect(within(actions).getByRole("button", { name })).toHaveClass("btn-sm");
    }
    expect(within(actions).getByRole("link", { name: "Try it" })).toHaveClass("btn-sm");
    expect(screen.getByRole("link", { name: "All funnels" })).toBeInTheDocument();
    // The preview isn't on the board.
    expect(board).not.toContainElement(await previewPanel());
  });

  it("fills the whole window with the board and the preview, so nothing scrolls the page", async () => {
    api.getAdminFunnel.mockResolvedValue(detail(graph("goal", "time")));
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const page = await AdminFunnelEditorPage({ params: Promise.resolve({ slug: "spring" }) });
    const { container } = render(<QueryClientProvider client={client}>{page}</QueryClientProvider>);
    const panel = await previewPanel();
    // jsdom has no layout: the classes must agree. From lg up the editor covers the window.
    const editor = container.querySelector("[data-editor]");
    expect(editor).toHaveClass("lg:fixed", "lg:inset-0", "bg-page");
    // The preview fills the editor's height.
    expect(panel).toHaveClass("h-full");
  });

  it("shows a computer-only screen instead of the editor below 1024 px", async () => {
    api.getAdminFunnel.mockResolvedValue(detail(graph("goal", "time")));
    renderEditor();
    const blockerHeading = await screen.findByRole("heading", {
      name: "The funnel editor works on a computer",
    });
    // jsdom has no layout: the breakpoint classes are what hide one or the other.
    const blocker = blockerHeading.parentElement;
    expect(blocker).toHaveClass("lg:hidden");
    expect(
      within(blocker as HTMLElement).getByRole("link", { name: /funnel list/ }),
    ).toHaveAttribute("href", "/funnels");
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
    expect(error.closest("[data-editor]")).toHaveClass("hidden", "lg:flex");
  });
});

/**
 * A page scrollbar appearing narrows the row without a window `resize`, so the editor also watches
 * the row with a ResizeObserver. This stub records, per instance, its callback, what it observes
 * and whether it was disconnected; like stubFlowLayout's, it reports each new target once, so the
 * canvas still measures its nodes.
 */
describe("FunnelEditor preview panel, as its row resizes", () => {
  type Observer = { callback: ResizeObserverCallback; targets: Element[]; disconnected: boolean };
  let observers: Observer[] = [];
  let original: typeof ResizeObserver;

  beforeEach(() => {
    observers = [];
    original = globalThis.ResizeObserver;
    globalThis.ResizeObserver = class {
      private record: Observer;
      constructor(callback: ResizeObserverCallback) {
        this.record = { callback, targets: [], disconnected: false };
        observers.push(this.record);
      }
      observe(target: Element) {
        this.record.targets.push(target);
        queueMicrotask(() =>
          this.record.callback(
            [{ target } as ResizeObserverEntry],
            this as unknown as ResizeObserver,
          ),
        );
      }
      unobserve() {}
      disconnect() {
        this.record.disconnected = true;
      }
    } as unknown as typeof ResizeObserver;
  });

  afterEach(() => {
    globalThis.ResizeObserver = original;
  });

  /** The row holding the board, the splitter and the preview. */
  function row(): HTMLElement {
    const el = screen.getByRole("region", { name: "Funnel graph" }).parentElement;
    if (!el) throw new Error("no row");
    return el;
  }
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
    api.getAdminFunnel.mockResolvedValue(detail(graph("goal", "time")));
    renderEditor();
    await previewPanel();
    const splitter = screen.getByRole("separator", { name: "Resize preview" });
    expect(splitter).toHaveAttribute("aria-valuemax", "776");
    expect(watching(row())).toHaveLength(1);
    // A scrollbar takes 17 px.
    resizeRow(1376 - 17);
    expect(splitter).toHaveAttribute("aria-valuemax", "759");
  });

  it("stops watching the row when the editor unmounts", async () => {
    api.getAdminFunnel.mockResolvedValue(detail(graph("goal", "time")));
    const { unmount } = renderEditor();
    await previewPanel();
    const [observer] = watching(row());
    expect(observer?.disconnected).toBe(false);
    unmount();
    expect(observer?.disconnected).toBe(true);
  });

  it("watches the new row after a save re-mounts the editor", async () => {
    api.getAdminFunnel.mockResolvedValue(detail(graph("goal", "time")));
    api.saveFunnelDraft.mockImplementation(async (_slug: string, definition: FunnelDefinitionV2) =>
      detail(graph("goal", "time"), definition, 2, "2026-11-03T10:00:00.000Z"),
    );
    renderEditor();
    await previewPanel();
    const before = row();
    const [oldObserver] = watching(before);

    await remove(NAME.time);
    await userEvent.click(screen.getByRole("button", { name: "Save draft" }));
    await screen.findByRole("button", { name: "Publish to visitors" });

    const after = row();
    expect(after).not.toBe(before);
    expect(oldObserver?.disconnected).toBe(true);
    expect(watching(after)).toHaveLength(1);
    resizeRow(943);
    expect(screen.getByRole("separator", { name: "Resize preview" })).toHaveAttribute(
      "aria-valuemax",
      "343",
    );
  });

  it("keeps a drag inside the limits when the row narrows during it", async () => {
    api.getAdminFunnel.mockResolvedValue(detail(graph("goal", "time")));
    renderEditor();
    await previewPanel();
    const splitter = screen.getByRole("separator", { name: "Resize preview" });
    splitter.setPointerCapture = vi.fn();
    fireEvent.pointerDown(splitter, { pointerId: 1, button: 0, clientX: 900 });
    fireEvent.pointerMove(splitter, { pointerId: 1, clientX: 400 });
    expect(splitter).toHaveAttribute("aria-valuenow", "776");
    resizeRow(943);
    expect(Number(splitter.getAttribute("aria-valuenow"))).toBeLessThanOrEqual(343);
  });
});

describe("FunnelEditor insights", () => {
  it("draws visitors on the board for the range picked, and hides them again", async () => {
    api.getAdminFunnel.mockResolvedValue(detail(graph("goal", "time")));
    api.getFunnelInsights.mockImplementation(async (_slug: string, days: number) => ({
      days,
      since: "2026-11-01T00:00:00.000Z",
      sessions: days === 7 ? 4 : 12,
      nodes: { goal: { sessions: days === 7 ? 4 : 12 }, time: { sessions: 9 } },
      edges: [
        { from: null, exit: null, to: "goal", sessions: 12 },
        { from: "goal", exit: "next", to: "time", sessions: 9 },
      ],
      splits: {},
    }));
    renderEditor();
    const toggle = await screen.findByRole("button", { name: "Insights" });
    expect(toggle).toHaveAttribute("aria-pressed", "false");
    expect(api.getFunnelInsights).not.toHaveBeenCalled();

    await userEvent.click(toggle);
    expect(api.getFunnelInsights).toHaveBeenCalledWith("spring", 30);
    const goal = await card(NAME.goal);
    expect(await within(goal).findByText("12 visitors · 25% drop off")).toBeInTheDocument();
    expect(screen.getByText("9 · 75%")).toBeInTheDocument();
    expect(screen.getByRole("status", { name: "" })).toHaveTextContent(/12 visitors since/);

    await userEvent.selectOptions(
      screen.getByRole("combobox", { name: "Insights for" }),
      "the last 7 days",
    );
    expect(api.getFunnelInsights).toHaveBeenLastCalledWith("spring", 7);
    expect(await within(goal).findByText("4 visitors · 0% drop off")).toBeInTheDocument();

    await userEvent.click(toggle);
    expect(within(goal).queryByText(/visitors/)).not.toBeInTheDocument();
    expect(screen.queryByText("9 · 75%")).not.toBeInTheDocument();
  });
});
