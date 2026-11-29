// @vitest-environment jsdom
import {
  DEFAULT_FUNNEL_DEFINITION,
  FUNNEL_PRESENCE_HEARTBEAT_MS,
  type AdminFunnelDetailResponse,
} from "@speakup/shared";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiClientError } from "@/lib/api";
import { FunnelEditor } from "./funnel-editor";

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

const DETAIL: AdminFunnelDetailResponse = {
  funnel: {
    slug: "spring",
    name: "Spring",
    status: "live",
    version: 2,
    updatedAt: "2026-11-02T10:00:00.000Z",
    hasDraft: false,
    sessions30d: { started: 0, signedUp: 0 },
  },
  definition: { version: 1, steps: DEFAULT_FUNNEL_DEFINITION.steps.slice(0, 2) },
  draft: null,
  draftInvalid: false,
};

/** The window's width as `matchMedia('(min-width: 1024px)')` reports it. */
let wide = true;

beforeEach(() => {
  wide = true;
  window.matchMedia = vi.fn((query: string) => ({
    matches: query === "(min-width: 1024px)" ? wide : false,
    media: query,
    onchange: null,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    addListener: vi.fn(),
    removeListener: vi.fn(),
    dispatchEvent: vi.fn(),
  }));
  // Only the heartbeat's interval is faked: promises and React Query's timeouts run as usual.
  vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockImplementation(() => 1376);
  api.getAdminFunnel.mockResolvedValue(DETAIL);
  api.heartbeatFunnelPresence.mockResolvedValue(undefined);
  api.leaveFunnelPresence.mockResolvedValue(undefined);
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.resetAllMocks();
  // @ts-expect-error jsdom has no matchMedia: put it back the way it was.
  delete window.matchMedia;
});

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

const loaded = () => screen.findByRole("heading", { name: "Screens, in order" });
const nextBeat = () => act(() => vi.advanceTimersByTimeAsync(FUNNEL_PRESENCE_HEARTBEAT_MS));

describe("funnel editor presence", () => {
  it("sends a heartbeat once the funnel loads, then every 30 s", async () => {
    renderEditor();
    await loaded();
    expect(api.heartbeatFunnelPresence).toHaveBeenCalledTimes(1);
    expect(api.heartbeatFunnelPresence).toHaveBeenCalledWith("spring");

    await nextBeat();
    expect(api.heartbeatFunnelPresence).toHaveBeenCalledTimes(2);
    await nextBeat();
    expect(api.heartbeatFunnelPresence).toHaveBeenCalledTimes(3);
    expect(api.leaveFunnelPresence).not.toHaveBeenCalled();
  });

  it("sends a heartbeat when the tab becomes visible again or comes back from the cache", async () => {
    renderEditor();
    await loaded();

    vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden");
    act(() => void document.dispatchEvent(new Event("visibilitychange")));
    expect(api.heartbeatFunnelPresence).toHaveBeenCalledTimes(1);
    vi.spyOn(document, "visibilityState", "get").mockReturnValue("visible");
    act(() => void document.dispatchEvent(new Event("visibilitychange")));
    expect(api.heartbeatFunnelPresence).toHaveBeenCalledTimes(2);

    act(() => void window.dispatchEvent(new PageTransitionEvent("pageshow", { persisted: false })));
    expect(api.heartbeatFunnelPresence).toHaveBeenCalledTimes(2);
    act(() => void window.dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true })));
    expect(api.heartbeatFunnelPresence).toHaveBeenCalledTimes(3);
  });

  it("leaves when the editor unmounts, and stops the heartbeat", async () => {
    const { unmount } = renderEditor();
    await loaded();
    unmount();
    expect(api.leaveFunnelPresence).toHaveBeenCalledTimes(1);
    expect(api.leaveFunnelPresence).toHaveBeenCalledWith("spring");

    await nextBeat();
    expect(api.heartbeatFunnelPresence).toHaveBeenCalledTimes(1);
  });

  it("sends a keepalive leave on pagehide, synchronously", async () => {
    renderEditor();
    await loaded();
    window.dispatchEvent(new PageTransitionEvent("pagehide"));
    expect(api.leaveFunnelPresence).toHaveBeenCalledWith("spring", { keepalive: true });
  });

  it("sends nothing when the funnel fails to load", async () => {
    api.getAdminFunnel.mockRejectedValue(new ApiClientError(404, "NOT_FOUND", "Funnel not found"));
    renderEditor();
    await screen.findByRole("heading", { name: "There’s no funnel at this link" });
    await nextBeat();
    expect(api.heartbeatFunnelPresence).not.toHaveBeenCalled();
    expect(api.leaveFunnelPresence).not.toHaveBeenCalled();
  });

  it("sends nothing below 1024 px, where the editor isn't shown", async () => {
    wide = false;
    renderEditor();
    await loaded();
    await nextBeat();
    expect(api.heartbeatFunnelPresence).not.toHaveBeenCalled();
  });

  it("shows nothing when a heartbeat fails, and keeps trying", async () => {
    api.heartbeatFunnelPresence.mockRejectedValue(new ApiClientError(500, "INTERNAL", "Boom"));
    renderEditor();
    await loaded();
    const before = document.body.innerHTML;

    await nextBeat();
    expect(api.heartbeatFunnelPresence).toHaveBeenCalledTimes(2);
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.queryByText(/went wrong|Boom/)).not.toBeInTheDocument();
    expect(document.body.innerHTML).toBe(before);
  });

  it("stops after a 403 or 404: asking again won't change it", async () => {
    api.heartbeatFunnelPresence.mockRejectedValue(
      new ApiClientError(403, "FORBIDDEN", "Admins only"),
    );
    renderEditor();
    await loaded();
    await nextBeat();
    await nextBeat();
    expect(api.heartbeatFunnelPresence).toHaveBeenCalledTimes(1);
  });
});
