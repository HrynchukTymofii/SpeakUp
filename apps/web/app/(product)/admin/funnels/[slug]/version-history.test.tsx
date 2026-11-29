// @vitest-environment jsdom
import type { AdminFunnelDetailResponse, AdminFunnelVersionsResponse } from "@speakup/shared";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { ApiClientError } from "@/lib/api";
import { VersionHistory } from "./version-history";

vi.hoisted(() => {
  process.env.NEXT_PUBLIC_API_URL ??= "http://localhost:4000";
});

const api = vi.hoisted(() => ({ getFunnelVersions: vi.fn(), rollbackFunnel: vi.fn() }));
vi.mock("@/lib/use-api", () => ({ useApi: () => api }));

// jsdom has no showModal()/close(): the same stand-ins as components/dialog.test.tsx.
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

afterEach(() => vi.resetAllMocks());

const VERSIONS: AdminFunnelVersionsResponse = {
  versions: [
    { version: 3, createdAt: "2026-11-20T09:30:00.000Z", screens: 12, current: true },
    { version: 2, createdAt: "2026-11-10T15:00:00.000Z", screens: 1, current: false },
    { version: 1, createdAt: "2026-11-01T08:00:00.000Z", screens: 9, current: false },
  ],
};

function renderHistory(props: { dirty?: boolean } = {}) {
  const onRolledBack = vi.fn<(data: AdminFunnelDetailResponse) => void>();
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  render(
    <QueryClientProvider client={client}>
      <VersionHistory
        slug="spring"
        expectedUpdatedAt="2026-11-21T10:00:00.000Z"
        dirty={props.dirty ?? false}
        onRolledBack={onRolledBack}
      />
    </QueryClientProvider>,
  );
  return { onRolledBack, user: userEvent.setup() };
}

const rows = async () => {
  const list = await screen.findByRole("list", { name: "Published versions" });
  return within(list).getAllByRole("listitem");
};

describe("VersionHistory", () => {
  it("lists the published versions, newest first, marking the current one", async () => {
    api.getFunnelVersions.mockResolvedValue(VERSIONS);
    renderHistory();
    const [v3, v2, v1] = await rows();
    expect(api.getFunnelVersions).toHaveBeenCalledWith("spring");
    expect(v3).toHaveTextContent("Version 3");
    expect(v3).toHaveTextContent("Current");
    expect(v3).toHaveTextContent("12 screens");
    expect(within(v3 as HTMLElement).queryByRole("button")).toBeNull();
    expect(v2).toHaveTextContent("1 screen");
    expect(v2).not.toHaveTextContent("Current");
    // The date it was published, in words.
    expect(within(v2 as HTMLElement).getByText(/10 Nov 2026|Nov 10, 2026/)).toBeInTheDocument();
    expect(
      within(v1 as HTMLElement).getByRole("button", { name: "Roll back to version 1" }),
    ).toBeEnabled();
  });

  it("rolls back after asking, with the state the editor loaded", async () => {
    api.getFunnelVersions.mockResolvedValue(VERSIONS);
    const rolledBack = { funnel: { version: 4 } } as AdminFunnelDetailResponse;
    api.rollbackFunnel.mockResolvedValue(rolledBack);
    const { onRolledBack, user } = renderHistory();
    const [, , v1] = await rows();
    await user.click(
      within(v1 as HTMLElement).getByRole("button", { name: "Roll back to version 1" }),
    );

    const dialog = screen.getByRole("dialog", { name: "Publish version 1 again?" });
    expect(dialog).toHaveAccessibleDescription(
      "Visitors will see version 1’s screens, published as a new version. Your saved draft is kept.",
    );
    expect(api.rollbackFunnel).not.toHaveBeenCalled();
    await user.click(within(dialog).getByRole("button", { name: "Publish version 1" }));
    expect(api.rollbackFunnel).toHaveBeenCalledWith("spring", 1, "2026-11-21T10:00:00.000Z");
    expect(onRolledBack).toHaveBeenCalledWith(rolledBack);
  });

  it("does nothing when the rollback is cancelled", async () => {
    api.getFunnelVersions.mockResolvedValue(VERSIONS);
    const { user } = renderHistory();
    const [, v2] = await rows();
    await user.click(
      within(v2 as HTMLElement).getByRole("button", { name: "Roll back to version 2" }),
    );
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(api.rollbackFunnel).not.toHaveBeenCalled();
  });

  it("shows why a rollback was refused", async () => {
    api.getFunnelVersions.mockResolvedValue(VERSIONS);
    api.rollbackFunnel.mockRejectedValue(
      new ApiClientError(409, "WRONG_STATE", "Version 2 has no sign-up screen."),
    );
    const { onRolledBack, user } = renderHistory();
    const [, v2] = await rows();
    await user.click(
      within(v2 as HTMLElement).getByRole("button", { name: "Roll back to version 2" }),
    );
    await user.click(screen.getByRole("button", { name: "Publish version 2" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Version 2 has no sign-up screen.");
    expect(onRolledBack).not.toHaveBeenCalled();
  });

  it("won't roll back over unsaved changes", async () => {
    api.getFunnelVersions.mockResolvedValue(VERSIONS);
    renderHistory({ dirty: true });
    const [, v2] = await rows();
    expect(
      within(v2 as HTMLElement).getByRole("button", { name: "Roll back to version 2" }),
    ).toBeDisabled();
    expect(screen.getByText("Save or undo your changes to roll back.")).toBeInTheDocument();
  });

  it("says so when nothing was published yet", async () => {
    api.getFunnelVersions.mockResolvedValue({ versions: [] });
    renderHistory();
    expect(await screen.findByText("Nothing published yet.")).toBeInTheDocument();
  });

  it("offers to try again when the list didn't load", async () => {
    api.getFunnelVersions.mockRejectedValueOnce(new Error("offline"));
    api.getFunnelVersions.mockResolvedValueOnce(VERSIONS);
    const { user } = renderHistory();
    await user.click(await screen.findByRole("button", { name: "Try again" }));
    expect(await rows()).toHaveLength(3);
  });
});
