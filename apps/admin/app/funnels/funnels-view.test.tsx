// @vitest-environment jsdom
import type { AdminFunnel, AdminScreen } from "@speakup/shared";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiClientError } from "@/lib/api";
import { FunnelsView } from "./funnels-view";

const funnel = (overrides: Partial<AdminFunnel>): AdminFunnel => ({
  slug: "main",
  name: "Main funnel",
  status: "live",
  version: 3,
  updatedAt: "2026-11-01T10:00:00.000Z",
  hasDraft: false,
  sessions30d: { started: 200, signedUp: 50 },
  ...overrides,
});

const api = vi.hoisted(() => ({
  getAdminFunnels: vi.fn(),
  setFunnelStatus: vi.fn(),
  duplicateFunnel: vi.fn(),
  createFunnel: vi.fn(),
  getFunnelPresence: vi.fn(),
  getAdminScreens: vi.fn(),
  setScreenStar: vi.fn(),
}));
const router = vi.hoisted(() => ({ push: vi.fn() }));
vi.mock("next/navigation", () => ({
  useRouter: () => router,
  usePathname: () => "/funnels",
}));
vi.mock("@/lib/use-admin-api", () => ({ useApi: () => api }));

beforeEach(() => {
  // Nobody else editing unless a test says otherwise.
  api.getFunnelPresence.mockResolvedValue({ funnels: [] });
});

afterEach(() => {
  vi.useRealTimers();
  vi.resetAllMocks();
});

/** `appRetry`: the app's real default (one retry, `app/providers.tsx`) instead of none. */
function renderView({ appRetry = false } = {}) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: appRetry ? 1 : false }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <FunnelsView />
    </QueryClientProvider>,
  );
}

function cardFor(name: string) {
  return screen.getByRole("heading", { name }).closest("article") as HTMLElement;
}

async function findCard(name: string) {
  return (await screen.findByRole("heading", { name })).closest("article") as HTMLElement;
}

describe("FunnelsView", () => {
  it("lists funnels with status, version, 30-day numbers and a link to live ones only", async () => {
    api.getAdminFunnels.mockResolvedValue({
      funnels: [
        funnel({}),
        funnel({
          slug: "spring-sale",
          name: "Spring sale",
          status: "draft",
          version: 1,
          sessions30d: { started: 0, signedUp: 0 },
        }),
      ],
    });
    renderView();

    await screen.findByRole("heading", { name: "Main funnel" });
    const main = cardFor("Main funnel");
    expect(within(main).getByText("Live")).toBeInTheDocument();
    expect(within(main).getByText(/Version 3/)).toBeInTheDocument();
    expect(within(main).getByText("200")).toBeInTheDocument();
    expect(within(main).getByText("50 (25%)")).toBeInTheDocument();
    expect(within(main).getByRole("link", { name: /\/f\/main/ })).toHaveAttribute(
      "href",
      "/f/main",
    );
    // main is the default funnel: there is no way to take it offline.
    expect(within(main).queryByRole("button", { name: /offline/i })).not.toBeInTheDocument();

    const spring = cardFor("Spring sale");
    expect(within(spring).getByText("Draft")).toBeInTheDocument();
    expect(within(spring).getByText("0 (0%)")).toBeInTheDocument();
    // Drafts 404 for visitors, so no link to them; only the editor and the test run.
    expect(
      within(spring)
        .getAllByRole("link")
        .map((a) => a.getAttribute("href")),
    ).toEqual(["/funnels/spring-sale", "/funnels/spring-sale/try"]);
  });

  it("takes a draft live and refreshes the list", async () => {
    api.getAdminFunnels
      .mockResolvedValueOnce({
        funnels: [funnel({ slug: "spring", name: "Spring", status: "draft" })],
      })
      .mockResolvedValue({ funnels: [funnel({ slug: "spring", name: "Spring", status: "live" })] });
    api.setFunnelStatus.mockResolvedValue({
      funnel: funnel({ slug: "spring", name: "Spring", status: "live" }),
    });
    renderView();

    await userEvent.click(await screen.findByRole("button", { name: "Take live" }));
    expect(api.setFunnelStatus).toHaveBeenCalledWith("spring", "live");
    expect(await screen.findByRole("button", { name: "Take offline" })).toBeInTheDocument();
  });

  it("duplicates a funnel under a new slug and name", async () => {
    api.getAdminFunnels.mockResolvedValue({ funnels: [funnel({})] });
    api.duplicateFunnel.mockResolvedValue({
      funnel: funnel({ slug: "tiktok-nov", name: "TikTok November", status: "draft", version: 1 }),
    });
    renderView();

    await userEvent.click(await screen.findByRole("button", { name: "Duplicate" }));
    await userEvent.type(screen.getByLabelText("New link"), "tiktok-nov");
    await userEvent.type(screen.getByLabelText("Name"), "TikTok November");
    await userEvent.click(screen.getByRole("button", { name: "Create draft" }));

    expect(api.duplicateFunnel).toHaveBeenCalledWith("main", {
      slug: "tiktok-nov",
      name: "TikTok November",
    });
  });

  it("shows the API's message when an action is refused", async () => {
    api.getAdminFunnels.mockResolvedValue({ funnels: [funnel({})] });
    api.duplicateFunnel.mockRejectedValue(
      new ApiClientError(409, "WRONG_STATE", '"main" is already used'),
    );
    renderView();

    await userEvent.click(await screen.findByRole("button", { name: "Duplicate" }));
    await userEvent.type(screen.getByLabelText("New link"), "main");
    await userEvent.type(screen.getByLabelText("Name"), "Again");
    await userEvent.click(screen.getByRole("button", { name: "Create draft" }));

    expect(await screen.findByRole("alert")).toHaveTextContent('"main" is already used');
  });

  it("action buttons keep a 44 px tap target", async () => {
    api.getAdminFunnels.mockResolvedValue({
      funnels: [funnel({}), funnel({ slug: "spring", name: "Spring", status: "draft" })],
    });
    renderView();
    await userEvent.click((await screen.findAllByRole("button", { name: "Duplicate" }))[0]!);
    for (const name of ["Take live", "Duplicate", "Create draft", "Cancel"]) {
      for (const button of screen.getAllByRole("button", { name })) {
        expect(button).toHaveClass("min-h-11");
      }
    }
  });

  it("moves focus into the duplicate form and back to Duplicate when it closes", async () => {
    api.getAdminFunnels.mockResolvedValue({ funnels: [funnel({})] });
    renderView();

    await userEvent.click(await screen.findByRole("button", { name: "Duplicate" }));
    expect(screen.getByLabelText("New link")).toHaveFocus();
    await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.getByRole("button", { name: "Duplicate" })).toHaveFocus();
  });

  it("heads the list with the admin header, Sign out included", async () => {
    api.getAdminFunnels.mockResolvedValue({ funnels: [funnel({})] });
    renderView();
    const header = (await screen.findByText("SpeakUp admin")).closest("header");
    if (!header) throw new Error("no header");
    expect(within(header).getByRole("button", { name: "Sign out" })).toHaveClass("btn", "min-h-11");
  });

  it("shows a no-access screen to signed-in users who aren't admins, without retrying", async () => {
    api.getAdminFunnels.mockRejectedValue(new ApiClientError(403, "FORBIDDEN", "Admins only"));
    renderView({ appRetry: true });

    expect(await screen.findByRole("heading", { name: "This page is for admins" })).toBeVisible();
    // The list is this app's home: no back link, but a way to sign in as someone else.
    expect(screen.queryByRole("link", { name: /Back to the app/ })).toBeNull();
    expect(screen.getByRole("button", { name: "Sign out" })).toBeInTheDocument();
    // A 403 won't change by asking again.
    expect(api.getAdminFunnels).toHaveBeenCalledTimes(1);
  });

  it("links each funnel to its editor and flags unpublished changes", async () => {
    api.getAdminFunnels.mockResolvedValue({
      funnels: [funnel({}), funnel({ slug: "spring", name: "Spring", hasDraft: true })],
    });
    renderView();
    await screen.findByRole("heading", { name: "Main funnel" });
    const main = cardFor("Main funnel");
    expect(within(main).getByRole("link", { name: "Edit screens" })).toHaveAttribute(
      "href",
      "/funnels/main",
    );
    expect(within(main).queryByText("Has unpublished changes")).not.toBeInTheDocument();
    expect(within(cardFor("Spring")).getByText("Has unpublished changes")).toBeInTheDocument();
  });

  it("creates a new funnel and opens it in the editor", async () => {
    api.getAdminFunnels.mockResolvedValue({ funnels: [funnel({})] });
    api.createFunnel.mockResolvedValue({
      funnel: funnel({ slug: "tiktok-dec", name: "TikTok December", status: "draft" }),
    });
    renderView();

    await userEvent.click(await screen.findByRole("button", { name: "New funnel" }));
    expect(
      screen.getByText("Starts as an empty draft. Add screens in the editor."),
    ).toBeInTheDocument();
    await userEvent.type(screen.getByLabelText("New link"), "tiktok-dec");
    await userEvent.type(screen.getByLabelText("Name"), "TikTok December");
    await userEvent.click(screen.getByRole("button", { name: "Create draft" }));

    expect(api.createFunnel).toHaveBeenCalledWith({ slug: "tiktok-dec", name: "TikTok December" });
    expect(router.push).toHaveBeenCalledWith("/funnels/tiktok-dec");
  });

  it("links each funnel to a test run", async () => {
    api.getAdminFunnels.mockResolvedValue({ funnels: [funnel({})] });
    renderView();
    await screen.findByRole("heading", { name: "Main funnel" });
    expect(within(cardFor("Main funnel")).getByRole("link", { name: "Try it" })).toHaveAttribute(
      "href",
      "/funnels/main/try",
    );
  });

  it("shows who is editing a funnel on its card", async () => {
    api.getAdminFunnels.mockResolvedValue({
      funnels: [funnel({}), funnel({ slug: "spring", name: "Spring" })],
    });
    api.getFunnelPresence.mockResolvedValue({
      funnels: [{ slug: "spring", editors: [{ name: "Ana", isYou: false }] }],
    });
    renderView();

    expect(await within(await findCard("Spring")).findByText("Ana is editing")).toBeVisible();
    expect(within(cardFor("Main funnel")).queryByText(/editing/)).not.toBeInTheDocument();
  });

  it("shows no editing line when nobody is editing", async () => {
    api.getAdminFunnels.mockResolvedValue({ funnels: [funnel({})] });
    renderView();

    await screen.findByRole("heading", { name: "Main funnel" });
    await vi.waitFor(() => expect(api.getFunnelPresence).toHaveBeenCalled());
    expect(screen.queryByText(/editing/)).not.toBeInTheDocument();
  });

  it("keeps the list working when presence fails (an older API without it)", async () => {
    api.getAdminFunnels.mockResolvedValue({ funnels: [funnel({})] });
    api.getFunnelPresence.mockRejectedValue(new ApiClientError(404, "NOT_FOUND", "Not found"));
    renderView({ appRetry: true });

    const main = await findCard("Main funnel");
    await vi.waitFor(() => expect(api.getFunnelPresence).toHaveBeenCalled());
    expect(within(main).getByRole("link", { name: "Edit screens" })).toBeVisible();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.queryByText(/editing/)).not.toBeInTheDocument();
    // Presence never retries: the next poll is soon enough.
    expect(api.getFunnelPresence).toHaveBeenCalledTimes(1);
  });

  it("doesn't ask who is editing when the list itself failed", async () => {
    api.getAdminFunnels.mockRejectedValue(new ApiClientError(403, "FORBIDDEN", "Admins only"));
    renderView();

    expect(await screen.findByRole("heading", { name: "This page is for admins" })).toBeVisible();
    await act(() => new Promise((resolve) => setTimeout(resolve, 20)));
    expect(api.getFunnelPresence).not.toHaveBeenCalled();
  });

  it("refreshes who is editing every 15 seconds", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    api.getAdminFunnels.mockResolvedValue({ funnels: [funnel({})] });
    api.getFunnelPresence
      .mockResolvedValueOnce({ funnels: [] })
      .mockResolvedValue({ funnels: [{ slug: "main", editors: [{ name: "Tim", isYou: false }] }] });
    renderView();

    await screen.findByRole("heading", { name: "Main funnel" });
    await vi.waitFor(() => expect(api.getFunnelPresence).toHaveBeenCalledTimes(1));
    await act(() => vi.advanceTimersByTimeAsync(15_000));
    expect(api.getFunnelPresence).toHaveBeenCalledTimes(2);
    expect(await screen.findByText("Tim is editing")).toBeVisible();
  });
});

describe("FunnelsView: Library tab", () => {
  const screens: AdminScreen[] = [
    {
      funnel: { slug: "main", name: "Main funnel" },
      nodeId: "welcome",
      starred: false,
      node: { template: "statement", content: { heading: "Welcome in", body: "Hi" } },
    },
    {
      funnel: { slug: "spring", name: "Spring sale" },
      nodeId: "goal",
      starred: true,
      node: {
        template: "single_choice",
        name: "Goal question",
        content: {
          heading: "What's your goal?",
          question: { key: "goal" },
          options: [
            { id: "a", value: "a", label: "A" },
            { id: "b", value: "b", label: "B" },
          ],
        },
      },
    },
  ];

  async function openLibrary() {
    api.getAdminFunnels.mockResolvedValue({ funnels: [funnel({})] });
    api.getAdminScreens.mockResolvedValue({ screens });
    renderView();
    await userEvent.click(await screen.findByRole("button", { name: "Library" }));
    return screen.findByRole("list", { name: "Screens" });
  }

  it("shows every funnel's screens, starred first, each drawn and linked to its funnel", async () => {
    const list = await openLibrary();
    expect(screen.getByRole("button", { name: "Library" })).toHaveAttribute("aria-pressed", "true");
    // The funnel list and "New funnel" give way to the library.
    expect(screen.queryByRole("heading", { name: "Main funnel" })).toBeNull();
    const items = within(list).getAllByRole("listitem");
    expect(items[0]).toHaveTextContent("Goal question");
    expect(
      within(items[0] as HTMLElement).getByRole("link", { name: "In Spring sale" }),
    ).toHaveAttribute("href", "/funnels/spring");
    expect(items[1]).toHaveTextContent("Welcome in");
    expect(within(list).getAllByTestId("screen-thumb")).toHaveLength(2);
  });

  it("filters by search, template and stars", async () => {
    const list = await openLibrary();
    await userEvent.selectOptions(screen.getByRole("combobox", { name: "Template" }), "statement");
    expect(within(list).getAllByRole("listitem")).toHaveLength(1);
    await userEvent.selectOptions(screen.getByRole("combobox", { name: "Template" }), "");
    await userEvent.click(screen.getByRole("button", { name: "Starred" }));
    expect(within(list).getAllByRole("listitem")).toHaveLength(1);
    await userEvent.type(screen.getByRole("searchbox", { name: "Search screens" }), "welcome");
    expect(screen.getByText("No screen matches.")).toBeInTheDocument();
  });

  it("filters to block screens, each named by the API's label", async () => {
    const block: AdminScreen = {
      funnel: { slug: "unmuted", name: "Unmuted" },
      nodeId: "hero",
      starred: false,
      label: "You're smarter than you sound.",
      node: {
        template: "blocks",
        content: {
          blocks: [
            { type: "heading", id: "title", text: "You're smarter *than you sound.*" },
            { type: "button", id: "go", label: "Start", action: { type: "next" } },
          ],
        },
      },
    };
    api.getAdminFunnels.mockResolvedValue({ funnels: [funnel({})] });
    api.getAdminScreens.mockResolvedValue({ screens: [...screens, block] });
    renderView();
    await userEvent.click(await screen.findByRole("button", { name: "Library" }));
    const list = await screen.findByRole("list", { name: "Screens" });
    await userEvent.selectOptions(screen.getByRole("combobox", { name: "Template" }), "blocks");
    const items = within(list).getAllByRole("listitem");
    expect(items).toHaveLength(1);
    expect(items[0]).toHaveTextContent("You're smarter than you sound.");
    expect(items[0]).toHaveTextContent("Block screen");
  });

  it("stars a screen for the team", async () => {
    await openLibrary();
    // As the API does: the next listing has the star.
    api.setScreenStar.mockImplementation(async () => {
      api.getAdminScreens.mockResolvedValue({
        screens: screens.map((s) => (s.nodeId === "welcome" ? { ...s, starred: true } : s)),
      });
    });
    await userEvent.click(screen.getByRole("button", { name: "Star “Welcome in”" }));
    expect(api.setScreenStar).toHaveBeenCalledWith("main", "welcome", true);
    expect(screen.getByRole("button", { name: "Star “Welcome in”" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
  });
});
