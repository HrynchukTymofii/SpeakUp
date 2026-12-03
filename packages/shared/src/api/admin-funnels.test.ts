import { describe, expect, it } from "vitest";
import { DEFAULT_FUNNEL_DEFINITION } from "../funnel-default.js";
import { toV2 } from "../funnel-graph.js";
import { DEFAULT_FUNNEL_THEME } from "../funnel-theme.js";
import {
  AdminFunnelDetailResponseSchema,
  AdminFunnelPresenceResponseSchema,
  AdminScreensResponseSchema,
  FUNNEL_PRESENCE_HEARTBEAT_MS,
  FUNNEL_PRESENCE_TTL_MS,
  FunnelPresenceBodySchema,
  ScreenStarParamsSchema,
  SaveFunnelDraftBodySchema,
} from "./admin-funnels.js";

const EXPECTED = "2026-11-01T10:00:00.000Z";
const EMPTY_GRAPH = { version: 2, start: "", nodes: {}, edges: [] };

describe("AdminFunnelDetailResponseSchema", () => {
  const funnel = {
    slug: "main",
    name: "Main",
    status: "live",
    version: 1,
    updatedAt: EXPECTED,
    hasDraft: true,
    sessions30d: { started: 0, signedUp: 0 },
  };

  it("carries v1 lists (from an API not yet updated) and v2 graphs, possibly empty", () => {
    for (const [definition, draft] of [
      [DEFAULT_FUNNEL_DEFINITION, { version: 1, steps: [] }],
      [toV2(DEFAULT_FUNNEL_DEFINITION), EMPTY_GRAPH],
      [EMPTY_GRAPH, null],
    ]) {
      const body = { funnel, definition, draft, draftInvalid: false };
      expect(AdminFunnelDetailResponseSchema.safeParse(body).success).toBe(true);
    }
  });
});

describe("SaveFunnelDraftBodySchema", () => {
  it("accepts a v1 list and a v2 graph", () => {
    for (const definition of [DEFAULT_FUNNEL_DEFINITION, toV2(DEFAULT_FUNNEL_DEFINITION)]) {
      const body = { definition, expectedUpdatedAt: EXPECTED };
      expect(SaveFunnelDraftBodySchema.safeParse(body).success).toBe(true);
    }
  });

  it("refuses a graph that breaks the graph rules", () => {
    const graph = toV2(DEFAULT_FUNNEL_DEFINITION);
    const looped = {
      ...graph,
      edges: [...graph.edges, { from: "paywall", exit: "next", to: graph.start }],
    };
    const body = { definition: looped, expectedUpdatedAt: EXPECTED };
    expect(SaveFunnelDraftBodySchema.safeParse(body).success).toBe(false);
  });
});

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

describe("AdminScreensResponseSchema", () => {
  const screen = {
    funnel: { slug: "main", name: "Main" },
    nodeId: "goal",
    node: { template: "statement", name: "Welcome", content: { heading: "Hi", body: "There" } },
    starred: true,
  };

  it("lists screens with the funnel each is in and whether it's starred", () => {
    expect(AdminScreensResponseSchema.safeParse({ screens: [screen] }).success).toBe(true);
  });

  it("may carry the screen's library label and its funnel's theme", () => {
    const body = { screens: [{ ...screen, label: "Welcome", theme: DEFAULT_FUNNEL_THEME }] };
    expect(AdminScreensResponseSchema.parse(body).screens[0]).toMatchObject({
      label: "Welcome",
      theme: DEFAULT_FUNNEL_THEME,
    });
    const badTheme = { screens: [{ ...screen, theme: { ...DEFAULT_FUNNEL_THEME, font: "x" } }] };
    expect(AdminScreensResponseSchema.safeParse(badTheme).success).toBe(false);
  });

  it("lists screens only: a union isn't one", () => {
    const union = {
      template: "union",
      content: {
        allOf: [
          { node: "a", option: "x" },
          { node: "b", option: "y" },
        ],
      },
    };
    const body = { screens: [{ ...screen, node: union }] };
    expect(AdminScreensResponseSchema.safeParse(body).success).toBe(false);
  });

  it("is strict: nothing else rides along", () => {
    const body = { screens: [{ ...screen, createdBy: "user_123" }] };
    expect(AdminScreensResponseSchema.safeParse(body).success).toBe(false);
  });
});

describe("ScreenStarParamsSchema", () => {
  it("names a screen by its funnel and node id", () => {
    expect(ScreenStarParamsSchema.safeParse({ slug: "main", nodeId: "goal-2" }).success).toBe(true);
    expect(ScreenStarParamsSchema.safeParse({ slug: "main", nodeId: "Goal" }).success).toBe(false);
  });
});
