import { describe, expect, it } from "vitest";
import {
  AdminFunnelPresenceResponseSchema,
  FUNNEL_PRESENCE_HEARTBEAT_MS,
  FUNNEL_PRESENCE_TTL_MS,
  FunnelPresenceBodySchema,
} from "./admin-funnels.js";

describe("AdminFunnelPresenceResponseSchema", () => {
  it("accepts funnels with named editors", () => {
    const body = { funnels: [{ slug: "main", editors: [{ name: "Tim", isYou: false }] }] };
    expect(AdminFunnelPresenceResponseSchema.safeParse(body).success).toBe(true);
  });

  it("rejects an editor carrying a Clerk user id", () => {
    const editor = { name: "Tim", isYou: false, clerkUserId: "user_123" };
    const body = { funnels: [{ slug: "main", editors: [editor] }] };
    expect(AdminFunnelPresenceResponseSchema.safeParse(body).success).toBe(false);
  });

  it("rejects a funnel with nobody editing it", () => {
    const body = { funnels: [{ slug: "main", editors: [] }] };
    expect(AdminFunnelPresenceResponseSchema.safeParse(body).success).toBe(false);
  });
});

describe("FunnelPresenceBodySchema", () => {
  it("accepts an empty body", () => {
    expect(FunnelPresenceBodySchema.safeParse({}).success).toBe(true);
  });

  it("rejects a name sent by the client", () => {
    expect(FunnelPresenceBodySchema.safeParse({ name: "Someone else" }).success).toBe(false);
  });
});

describe("funnel presence timing", () => {
  it("keeps an editor listed through more than two missed heartbeats", () => {
    expect(FUNNEL_PRESENCE_TTL_MS).toBeGreaterThan(2 * FUNNEL_PRESENCE_HEARTBEAT_MS);
  });
});
