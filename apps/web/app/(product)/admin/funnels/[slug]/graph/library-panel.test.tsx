// @vitest-environment jsdom
import {
  FUNNEL_TEMPLATE_IDS,
  funnelQuestions,
  type AdminScreen,
  type FunnelDefinitionV2,
  type FunnelScreenNodeDef,
} from "@speakup/shared";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { testFunnel } from "./graph-test-funnel";
import { LibraryPanel, droppedScreen } from "./library-panel";
import { TEMPLATE_INFO } from "./templates";

vi.hoisted(() => {
  process.env.NEXT_PUBLIC_API_URL ??= "http://localhost:4000";
});

const api = vi.hoisted(() => ({ getAdminScreens: vi.fn(), setScreenStar: vi.fn() }));
vi.mock("@/lib/use-api", () => ({ useApi: () => api }));
// The screens are drawn with their real templates; some hold a router or Clerk.
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  usePathname: () => "/admin/funnels/spring",
}));
vi.mock("@clerk/nextjs", () => ({
  useAuth: () => ({ isLoaded: true, isSignedIn: true }),
  SignUp: () => null,
}));
vi.mock("@/lib/use-me", () => ({ useMe: () => ({ data: undefined }) }));
vi.mock("@/components/pro-price", () => ({ ProPrice: () => "$9.99" }));

afterEach(() => {
  vi.resetAllMocks();
});

function node(id: string): FunnelScreenNodeDef {
  const found = testFunnel().nodes[id];
  if (!found || found.template === "union") throw new Error(id);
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

describe("LibraryPanel: templates", () => {
  it("offers a blank screen of every template, each drawn as its real screen", () => {
    setup(null);
    for (const template of FUNNEL_TEMPLATE_IDS) {
      expect(
        screen.getByRole("button", { name: `Add “${TEMPLATE_INFO[template].name}”` }),
      ).toBeInTheDocument();
    }
    expect(within(panel()).getAllByTestId("screen-thumb")).toHaveLength(FUNNEL_TEMPLATE_IDS.length);
    // Screens aren't fetched until their tab is opened.
    expect(api.getAdminScreens).not.toHaveBeenCalled();
  });

  it("adds a blank screen after the selected one, and selects it", async () => {
    const { last, onSelect, user } = setup("intro");
    await user.click(screen.getByRole("button", { name: "Add “Statement”" }));
    expect(last()?.edges).toContainEqual({ from: "intro", exit: "next", to: "statement" });
    expect(onSelect).toHaveBeenLastCalledWith("statement");
  });

  it("finds templates by name or what they're for", async () => {
    const { user } = setup(null);
    await user.type(screen.getByRole("searchbox", { name: "Search screens" }), "microphone");
    expect(within(panel()).getAllByRole("button", { name: /^Add “/ })).toHaveLength(1);
    await user.clear(screen.getByRole("searchbox", { name: "Search screens" }));
    await user.type(screen.getByRole("searchbox", { name: "Search screens" }), "zzz");
    expect(screen.getByText("No template matches.")).toBeInTheDocument();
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

  it("is a blank screen for a dragged template", () => {
    expect(droppedScreen(def, JSON.stringify({ template: "statement" }), [])?.template).toBe(
      "statement",
    );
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
      JSON.stringify({ template: "union" }),
      JSON.stringify({ template: "toString" }),
      JSON.stringify({ screen: "gone/x" }),
    ]) {
      expect(droppedScreen(def, data, SCREENS), data).toBeNull();
    }
  });
});
