import { beforeEach, describe, expect, it, vi } from "vitest";

const tracking = vi.hoisted(() => ({ event: vi.fn(), track: vi.fn(), identify: vi.fn() }));
const visitor = vi.hoisted(() => {
  const v = {
    state: { funnelStarted: false, email: null as string | null },
    update: vi.fn((fn: (s: typeof v.state) => typeof v.state) => void (v.state = fn(v.state))),
  };
  return v;
});
vi.mock("@/services", () => ({ services: { tracking } }));
vi.mock("@/lib/store", () => ({ update: visitor.update, getState: () => visitor.state }));

const { onPlayerEvent, onLead } = await import("./events");

beforeEach(() => {
  tracking.event.mockClear();
  tracking.track.mockClear();
  tracking.identify.mockClear();
  visitor.update.mockClear();
  visitor.state = { funnelStarted: false, email: null };
});

describe("Unmuted v1 player events", () => {
  it("reports each screen view as v1 does, tagged as the blocks funnel", () => {
    onPlayerEvent({ type: "screen_viewed", nodeId: "age-man", variantId: undefined });
    expect(tracking.event).toHaveBeenCalledWith("v1_screen_viewed", {
      screen_id: "age-man",
      variant: null,
      funnel: "v1-blocks",
    });
  });

  it("starts the funnel on the first gender pick and reports answers", () => {
    onPlayerEvent({ type: "answer", nodeId: "hero", key: "gender", value: "woman" });
    expect(tracking.event).toHaveBeenCalledWith("v1_funnel_started", {
      gender: "woman",
      funnel: "v1-blocks",
    });
    onPlayerEvent({ type: "answer", nodeId: "quiet", key: "quiet-count", value: "lots" });
    expect(tracking.event).toHaveBeenCalledWith("v1_answer", {
      screen_id: "quiet",
      key: "quiet-count",
      value: "lots",
      funnel: "v1-blocks",
    });
  });
});

describe("funnel start", () => {
  it("is sent once a visit: hero, Back, the other gender sends one", () => {
    onPlayerEvent({ type: "answer", nodeId: "hero", key: "gender", value: "man" });
    onPlayerEvent({ type: "screen_viewed", nodeId: "age-man", variantId: undefined });
    onPlayerEvent({ type: "screen_viewed", nodeId: "hero", variantId: undefined });
    onPlayerEvent({ type: "answer", nodeId: "hero", key: "gender", value: "woman" });
    const started = tracking.event.mock.calls.filter(([name]) => name === "v1_funnel_started");
    expect(started).toEqual([["v1_funnel_started", { gender: "man", funnel: "v1-blocks" }]]);
  });
});

describe("Unmuted v1 lead", () => {
  it("fixes a domain typo, keeps the email for checkout and sends one Lead per session", () => {
    onLead("Ana@Gmial.com", "session-1");
    expect(visitor.update).toHaveBeenCalledTimes(1);
    const next = visitor.update.mock.calls[0][0]({ funnelStarted: false, email: null });
    expect(next.email).toBe("ana@gmail.com");
    expect(tracking.event).toHaveBeenCalledWith("v1_email_submitted", {
      domain: "gmail.com",
      funnel: "v1-blocks",
    });
    expect(tracking.track).toHaveBeenCalledWith(
      "Lead",
      expect.anything(),
      expect.objectContaining({ eventId: "lead.session-1", email: "ana@gmail.com" }),
    );
  });
});
