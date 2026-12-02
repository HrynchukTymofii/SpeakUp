import { beforeEach, describe, expect, it, vi } from "vitest";
import type { PricePlan } from "@/services/types";

const tracking = vi.hoisted(() => ({ identify: vi.fn(), track: vi.fn(), event: vi.fn() }));
vi.mock("@/services", () => ({ services: { tracking } }));

const { ANALYTICS_FUNNEL, trackInitiateCheckout, trackLead, trackSystem } = await import("./pixel");

const plan = { id: "w4", introAmount: 1999, currency: "usd" } as PricePlan;

beforeEach(() => vi.clearAllMocks());

describe("Meta Pixel events of the system screens", () => {
  it("email submit sends Lead with eventId lead.<session id> and the email", () => {
    trackLead("player-session", "ann@example.com");
    expect(tracking.identify).toHaveBeenCalledWith("ann@example.com");
    expect(tracking.track).toHaveBeenCalledWith(
      "Lead",
      { content_name: "v1" },
      { eventId: "lead.player-session", email: "ann@example.com" },
    );
  });

  it("opening checkout sends InitiateCheckout with the player's session id in its eventId", () => {
    trackInitiateCheckout(plan, { sessionId: "player-session", email: "ann@example.com" });
    expect(tracking.track).toHaveBeenCalledTimes(1);
    const [name, data, opts] = tracking.track.mock.calls[0];
    expect(name).toBe("InitiateCheckout");
    expect(data).toEqual({
      value: 19.99,
      currency: "USD",
      content_ids: ["w4"],
      content_type: "product",
      num_items: 1,
    });
    expect(opts.email).toBe("ann@example.com");
    expect(opts.eventId).toMatch(/^checkout\.player-session\.\w+$/);
  });

  it("gives every checkout opening its own eventId, so Meta doesn't dedupe a second opening", () => {
    const now = vi.spyOn(Date, "now");
    now.mockReturnValueOnce(1_000).mockReturnValueOnce(2_000);
    trackInitiateCheckout(plan, { sessionId: "s1", email: null });
    trackInitiateCheckout(plan, { sessionId: "s1", email: null });
    now.mockRestore();
    const ids = tracking.track.mock.calls.map((c) => c[2].eventId);
    expect(new Set(ids).size).toBe(2);
    expect(tracking.track.mock.calls[0][2].email).toBeUndefined();
  });

  it("tags the system screens' product events with the same funnel as the player's", () => {
    expect(ANALYTICS_FUNNEL).toBe("v1-blocks");
    trackSystem("v1_paywall_viewed", { plan: "w4" });
    expect(tracking.event).toHaveBeenCalledWith("v1_paywall_viewed", {
      plan: "w4",
      funnel: "v1-blocks",
    });
  });
});
