import { describe, expect, it } from "vitest";
import { DEFAULT_FUNNEL_DEFINITION } from "../funnel-default.js";
import { FunnelSlugSchema } from "../funnel.js";
import { toV2 } from "../funnel-graph.js";
import { FunnelResponseReadSchema, FunnelResponseSchema, FunnelStatusSchema } from "./funnels.js";

describe("FunnelResponseSchema", () => {
  it("accepts a slug, a content revision and a valid v2 definition, not a v1 list", () => {
    const body = {
      funnel: { slug: "main", version: 3, definition: toV2(DEFAULT_FUNNEL_DEFINITION) },
    };
    expect(FunnelResponseSchema.safeParse(body).success).toBe(true);
    const v1 = { funnel: { slug: "main", version: 3, definition: DEFAULT_FUNNEL_DEFINITION } };
    expect(FunnelResponseSchema.safeParse(v1).success).toBe(false);
  });

  it("rejects an invalid definition", () => {
    const definition = { ...DEFAULT_FUNNEL_DEFINITION, steps: [] };
    expect(
      FunnelResponseSchema.safeParse({ funnel: { slug: "main", version: 1, definition } }).success,
    ).toBe(false);
  });

  it("rejects a version below 1 and a non-URL-safe slug", () => {
    const definition = toV2(DEFAULT_FUNNEL_DEFINITION);
    expect(
      FunnelResponseSchema.safeParse({ funnel: { slug: "main", version: 0, definition } }).success,
    ).toBe(false);
    expect(
      FunnelResponseSchema.safeParse({ funnel: { slug: "Main/x", version: 1, definition } })
        .success,
    ).toBe(false);
  });
});

describe("FunnelResponseReadSchema", () => {
  it("also reads a response from an API that still sends phase-2 (typed) nodes", () => {
    const phase2 = {
      version: 2,
      start: "mic",
      nodes: { mic: { type: "mic_permission" }, exercise: { type: "recording" } },
      edges: [{ from: "mic", exit: "next", to: "exercise" }],
    };
    const body = { funnel: { slug: "promo", version: 2, definition: phase2 } };
    expect(FunnelResponseSchema.safeParse(body).success).toBe(false);
    expect(FunnelResponseReadSchema.parse(body).funnel.definition.nodes.mic).toEqual({
      template: "mic_permission",
      content: {},
    });
  });
});

describe("FunnelSlugSchema", () => {
  it("accepts URL-safe slugs up to 64 characters", () => {
    expect(FunnelSlugSchema.safeParse("spring-promo-2").success).toBe(true);
    expect(FunnelSlugSchema.safeParse("a".repeat(64)).success).toBe(true);
    expect(FunnelSlugSchema.safeParse("a".repeat(65)).success).toBe(false);
    expect(FunnelSlugSchema.safeParse("../etc").success).toBe(false);
    expect(FunnelSlugSchema.safeParse("").success).toBe(false);
  });
});

describe("FunnelStatusSchema", () => {
  it("knows draft and live only", () => {
    expect(FunnelStatusSchema.options).toEqual(["draft", "live"]);
  });
});

describe("the sizes of a funnel's uploaded media (issue #72)", () => {
  const definition = toV2(DEFAULT_FUNNEL_DEFINITION);
  const ID = "cimage000000000000000001";

  it("come with the funnel when it uses any, and read as none from an API that sends none", () => {
    const assets = { [ID]: { kind: "image", width: 800, height: 600 } };
    const body = { funnel: { slug: "main", version: 3, definition, assets } };
    expect(FunnelResponseSchema.parse(body).funnel.assets).toEqual(assets);
    expect(
      FunnelResponseReadSchema.parse({ funnel: { slug: "main", version: 3, definition } }).funnel
        .assets,
    ).toEqual({});
  });

  it("may lack a size (an upload the editor couldn't measure)", () => {
    const assets = { [ID]: { kind: "video", width: null, height: null } };
    expect(
      FunnelResponseReadSchema.safeParse({
        funnel: { slug: "main", version: 3, definition, assets },
      }).success,
    ).toBe(true);
  });
});
