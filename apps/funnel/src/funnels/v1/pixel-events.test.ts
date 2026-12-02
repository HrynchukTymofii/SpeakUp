import { beforeEach, describe, expect, it, vi } from "vitest";
import type { PricePlan } from "@/services/types";

const tracking = vi.hoisted(() => ({ identify: vi.fn(), track: vi.fn() }));
vi.mock("@/services", () => ({ services: { tracking } }));

const { trackInitiateCheckout, trackLead } = await import("./pixel");

const st = { sessionId: "v1-session" };
const plan = {
  id: "w4",
  introAmount: 1999,
  currency: "usd",
} as PricePlan;

beforeEach(() => vi.clearAllMocks());

describe("v1 Meta Pixel events", () => {
  it("email submit sends Lead with eventId lead.<v1 sessionId> and the email", () => {
    trackLead(st, "ann@example.com");
    expect(tracking.identify).toHaveBeenCalledWith("ann@example.com");
    expect(tracking.track).toHaveBeenCalledTimes(1);
    expect(tracking.track).toHaveBeenCalledWith(
      "Lead",
      { content_name: "v1" },
      { eventId: "lead.v1-session", email: "ann@example.com" },
    );
  });

  it("opening checkout sends InitiateCheckout with value, currency and plan id", () => {
    trackInitiateCheckout(plan, { ...st, email: "ann@example.com" });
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
    expect(opts.eventId).toMatch(/^checkout\.v1-session\.\w+$/);
  });

  it("gives every checkout opening its own eventId, so Meta doesn't dedupe a second opening", () => {
    const now = vi.spyOn(Date, "now");
    now.mockReturnValueOnce(1_000).mockReturnValueOnce(2_000);
    trackInitiateCheckout(plan, { ...st, email: null });
    trackInitiateCheckout(plan, { ...st, email: null });
    now.mockRestore();
    const ids = tracking.track.mock.calls.map((c) => c[2].eventId);
    expect(new Set(ids).size).toBe(2);
    expect(tracking.track.mock.calls[0][2].email).toBeUndefined();
  });
});
