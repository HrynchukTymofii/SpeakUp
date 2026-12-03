// @vitest-environment jsdom
import {
  FUNNEL_TEMPLATE_IDS,
  funnelQuestions,
  isScreenNode,
  type AdminScreen,
  type FunnelDefinitionV2,
  type FunnelScreenNodeDef,
} from "@speakup/shared";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { TEST_THEME, blockFunnel } from "./block-test-funnel";
import { testFunnel } from "./graph-test-funnel";
import { LibraryPanel, droppedScreen } from "./library-panel";
import { TEMPLATE_INFO } from "./templates";

const api = vi.hoisted(() => ({ getAdminScreens: vi.fn(), setScreenStar: vi.fn() }));
vi.mock("@/lib/use-admin-api", () => ({ useApi: () => api }));
// Links in the panel use the router.
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  usePathname: () => "/funnels/spring",
}));

afterEach(() => {
  vi.resetAllMocks();
});

function node(id: string): FunnelScreenNodeDef {
  const found = testFunnel().nodes[id];
  if (!found || !isScreenNode(found)) throw new Error(id);
  return found;
}

/** Two funnels' screens: the "Goal" question from Main, and Spring's welcome, starred. */
const SCREENS: AdminScreen[] = [
  {
    funnel: { slug: "spring", name: "Spring sale" },
    nodeId: "welcome",
    starred: true,
    node: { ...node("intro"), name: "Spring welcome" },
  },
  {
    funnel: { slug: "main", name: "Main funnel" },
    nodeId: "goal",
    starred: false,
    node: node("goal"),
  },
];

function setup(selectedId: string | null, definition: FunnelDefinitionV2 = testFunnel()) {
  const onChange = vi.fn<(def: FunnelDefinitionV2) => void>();
  const onSelect = vi.fn<(id: string | null) => void>();
  const onClose = vi.fn();
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  render(
    <QueryClientProvider client={client}>
      <LibraryPanel
        slug="spring"
        graph={{ definition, onChange, selectedId, onSelect }}
        onClose={onClose}
      />
    </QueryClientProvider>,
  );
  const last = () => onChange.mock.lastCall?.[0];
  return { onChange, onSelect, onClose, last, user: userEvent.setup() };
}

const panel = () => screen.getByRole("complementary", { name: "Screen library" });

/** The entry an entry's button lies over (the thumb is beside the button, not in it). */
const entryOf = (button: HTMLElement) => button.parentElement ?? button;

/** No button holds another: an entry's thumb draws the screen's real buttons. */
function expectNoNestedButtons() {
  for (const button of within(panel()).getAllByRole("button")) {
    expect(button.querySelector("button"), button.getAttribute("aria-label") ?? "").toBeNull();
  }
}

describe("LibraryPanel: new screens", () => {
  it("offers a blank block screen, drawn as its real screen, and no blank template screens", () => {
    setup(null);
    const add = screen.getByRole("button", { name: "Add “Blank block screen”" });
    expect(within(entryOf(add)).getByTestId("block-theme")).toBeInTheDocument();
    for (const template of FUNNEL_TEMPLATE_IDS) {
      const name = `Add “${TEMPLATE_INFO[template].name}”`;
      expect(screen.queryByRole("button", { name })).toBeNull();
    }
    expect(within(panel()).getAllByRole("button", { name: /^Add “/ })).toHaveLength(1);
    // Screens aren't fetched until their tab is opened.
    expect(api.getAdminScreens).not.toHaveBeenCalled();
  });

  it("puts no button inside the entry's button", () => {
    setup(null, blockFunnel());
    expectNoNestedButtons();
  });

  it("adds a blank block screen after the selected one, and selects it", async () => {
    const { last, onSelect, user } = setup("intro");
    await user.click(screen.getByRole("button", { name: "Add “Blank block screen”" }));
    expect(last()?.edges).toContainEqual({ from: "intro", exit: "next", to: "blocks" });
    expect(last()?.nodes.blocks?.template).toBe("blocks");
    expect(onSelect).toHaveBeenLastCalledWith("blocks");
  });

  it("draws it in the funnel's theme", () => {
    setup(null, blockFunnel());
    const add = screen.getByRole("button", { name: "Add “Blank block screen”" });
    const themed = within(entryOf(add)).getByTestId("block-theme");
    expect(themed.style.getPropertyValue("--fb-color-accent")).toBe(TEST_THEME.colors.accent);
  });

  it("finds it by name or what it's for", async () => {
    const { user } = setup(null);
    await user.type(screen.getByRole("searchbox", { name: "Search screens" }), "heading");
    expect(within(panel()).getAllByRole("button", { name: /^Add “/ })).toHaveLength(1);
    await user.clear(screen.getByRole("searchbox", { name: "Search screens" }));
    await user.type(screen.getByRole("searchbox", { name: "Search screens" }), "zzz");
    expect(screen.getByText("Nothing new matches.")).toBeInTheDocument();
  });

  it("closes", async () => {
    const { onClose, user } = setup(null);
    await user.click(screen.getByRole("button", { name: "Close the screen library" }));
    expect(onClose).toHaveBeenCalled();
  });
});

describe("LibraryPanel: screens", () => {
  async function openScreens(user: ReturnType<typeof userEvent.setup>) {
    await user.click(screen.getByRole("button", { name: "Screens" }));
    return screen.findByRole("list", { name: "Screens" });
  }

  it("lists every funnel's screens, starred first, each with its funnel", async () => {
    api.getAdminScreens.mockResolvedValue({ screens: SCREENS });
    const { user } = setup(null);
    const list = await openScreens(user);
    const items = within(list).getAllByRole("listitem");
    expect(items[0]).toHaveTextContent("Spring welcome");
    expect(items[0]).toHaveTextContent("Statement · Spring sale");
    expect(items[1]).toHaveTextContent("What's your goal?");
    expect(within(list).getAllByTestId("screen-thumb")).toHaveLength(2);
  });

  it("puts no button inside an entry's button, for a block screen's buttons either", async () => {
    const hello = blockFunnel().nodes.hello;
    if (hello?.template !== "blocks") throw new Error("hello");
    const block: AdminScreen = {
      funnel: { slug: "unmuted", name: "Unmuted" },
      nodeId: "hello",
      node: hello,
      starred: false,
      theme: TEST_THEME,
    };
    api.getAdminScreens.mockResolvedValue({ screens: [...SCREENS, block] });
    const { user } = setup(null);
    await openScreens(user);
    expectNoNestedButtons();
  });

  it("names a block screen by the API's label and draws it in its own funnel's theme", async () => {
    const def = blockFunnel();
    const hello = def.nodes.hello;
    if (hello?.template !== "blocks") throw new Error("hello");
    const block: AdminScreen = {
      funnel: { slug: "unmuted", name: "Unmuted" },
      nodeId: "hello",
      node: hello,
      starred: false,
      label: "Speak up, the label",
      theme: TEST_THEME,
    };
    api.getAdminScreens.mockResolvedValue({ screens: [block] });
    const { last, user } = setup(null);
    const list = await openScreens(user);
    const item = within(list).getByRole("listitem");
    expect(item).toHaveTextContent("Speak up, the label");
    expect(item).toHaveTextContent("Block screen · Unmuted");
    const themed = within(item).getByTestId("block-theme");
    expect(themed.style.getPropertyValue("--fb-color-accent")).toBe(TEST_THEME.colors.accent);
    await user.click(
      screen.getByRole("button", { name: "Add a copy of “Speak up, the label” from Unmuted" }),
    );
    expect(last()?.nodes.blocks?.template).toBe("blocks");
  });

  it("adds a copy after the selected screen, asking its question under a new key", async () => {
    api.getAdminScreens.mockResolvedValue({ screens: SCREENS });
    const { last, onSelect, user } = setup("intro");
    await openScreens(user);
    await user.click(
      screen.getByRole("button", { name: "Add a copy of “What's your goal?” from Main funnel" }),
    );
    const next = last();
    if (!next) throw new Error("nothing added");
    const added = onSelect.mock.lastCall?.[0];
    expect(added).toBe("single-choice");
    expect(next.edges).toContainEqual({ from: "intro", exit: "next", to: "single-choice" });
    // testFunnel already asks "goal": a question is asked once per funnel.
    const keys = funnelQuestions(next).map((q) => q.question.key);
    expect(keys.filter((k) => k === "goal")).toHaveLength(1);
    expect(keys).toContain("goal-2");
  });

  it("filters to starred screens and searches by name or funnel", async () => {
    api.getAdminScreens.mockResolvedValue({ screens: SCREENS });
    const { user } = setup(null);
    const list = await openScreens(user);
    await user.click(screen.getByRole("button", { name: "Starred" }));
    expect(within(list).getAllByRole("listitem")).toHaveLength(1);
    await user.click(screen.getByRole("button", { name: "Starred" }));
    await user.type(screen.getByRole("searchbox", { name: "Search screens" }), "main");
    expect(
      within(screen.getByRole("list", { name: "Screens" })).getAllByRole("listitem"),
    ).toHaveLength(1);
  });

  it("stars a screen for the team at once, and undoes it if the API refuses", async () => {
    api.getAdminScreens.mockResolvedValue({ screens: SCREENS });
    let refuse: (err: Error) => void = () => {};
    api.setScreenStar.mockReturnValue(new Promise((_, reject) => (refuse = reject)));
    const { user } = setup(null);
    await openScreens(user);
    const star = screen.getByRole("button", { name: "Star “What's your goal?”" });
    expect(star).toHaveAttribute("aria-pressed", "false");
    await user.click(star);
    expect(api.setScreenStar).toHaveBeenCalledWith("main", "goal", true);
    expect(screen.getByRole("button", { name: "Star “What's your goal?”" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    refuse(new Error("offline"));
    expect(await screen.findByText(/Couldn’t change the star/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Star “What's your goal?”" })).toHaveAttribute(
      "aria-pressed",
      "false",
    );
  });

  it("says so when the screens can't load, and tries again", async () => {
    api.getAdminScreens.mockRejectedValueOnce(new Error("offline"));
    api.getAdminScreens.mockResolvedValueOnce({ screens: SCREENS });
    const { user } = setup(null);
    await user.click(screen.getByRole("button", { name: "Screens" }));
    expect(await screen.findByText("Couldn’t load the screens.")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByRole("list", { name: "Screens" })).toBeInTheDocument();
  });
});

describe("droppedScreen", () => {
  const def = testFunnel();

  it("is a blank block screen for the dragged blank", () => {
    expect(droppedScreen(def, JSON.stringify({ blank: "blocks" }), [])?.template).toBe("blocks");
  });

  it("is a copy of a dragged library screen, with fresh question keys", () => {
    const copy = droppedScreen(def, JSON.stringify({ screen: "main/goal" }), SCREENS);
    expect(copy?.template === "single_choice" && copy.content.question.key).toBe("goal-2");
  });

  it("is nothing for anything else", () => {
    for (const data of [
      "",
      "nope",
      "{}",
      // Blank template screens aren't offered any more.
      JSON.stringify({ template: "statement" }),
      JSON.stringify({ blank: "union" }),
      JSON.stringify({ blank: "toString" }),
      JSON.stringify({ screen: "gone/x" }),
    ]) {
      expect(droppedScreen(def, data, SCREENS), data).toBeNull();
    }
  });
});
