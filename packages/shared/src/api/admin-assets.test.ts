import { describe, expect, it } from "vitest";
import { FUNNEL_ASSET_MAX_BYTES, FunnelAssetIdSchema, funnelAssetKind } from "../funnel-assets.js";
import { AdminAssetsQuerySchema, CreateAssetBodySchema } from "./admin-assets.js";

const MB = 1024 * 1024;

describe("CreateAssetBodySchema", () => {
  const body = { name: "coach.png", contentType: "image/png", sizeBytes: 200_000 };

  it("takes a PNG, JPEG or WebP image up to 5 MB and an MP4 or WebM video up to 50 MB", () => {
    for (const contentType of ["image/png", "image/jpeg", "image/webp"]) {
      expect(
        CreateAssetBodySchema.safeParse({ ...body, contentType, sizeBytes: 5 * MB }).success,
      ).toBe(true);
    }
    for (const contentType of ["video/mp4", "video/webm"]) {
      expect(
        CreateAssetBodySchema.safeParse({ ...body, contentType, sizeBytes: 50 * MB }).success,
      ).toBe(true);
    }
    expect(FUNNEL_ASSET_MAX_BYTES).toEqual({ image: 5 * MB, video: 50 * MB });
  });

  it("refuses a file over its kind's limit, an empty file and other types", () => {
    const refused = [
      { ...body, sizeBytes: 5 * MB + 1 },
      { ...body, contentType: "video/mp4", sizeBytes: 50 * MB + 1 },
      { ...body, sizeBytes: 0 },
      { ...body, contentType: "image/svg+xml" }, // can carry script
      { ...body, contentType: "image/gif" },
      { ...body, contentType: "video/quicktime" },
      { ...body, name: "   " },
      { ...body, name: "x".repeat(201) },
      { ...body, extra: true },
    ];
    for (const input of refused) expect(CreateAssetBodySchema.safeParse(input).success).toBe(false);
  });

  it("takes the measured size only as a pair of whole pixels", () => {
    expect(CreateAssetBodySchema.safeParse({ ...body, width: 1080, height: 1920 }).success).toBe(
      true,
    );
    for (const size of [
      { width: 1080 },
      { height: 10 },
      { width: 0, height: 10 },
      { width: 1.5, height: 2 },
    ]) {
      expect(CreateAssetBodySchema.safeParse({ ...body, ...size }).success).toBe(false);
    }
  });

  it("trims the name", () => {
    expect(CreateAssetBodySchema.parse({ ...body, name: "  coach.png " }).name).toBe("coach.png");
  });
});

describe("asset ids and kinds", () => {
  it("accepts a cuid and nothing that could leave the URL path", () => {
    expect(FunnelAssetIdSchema.safeParse("cmabc123def456ghi789jkl0m").success).toBe(true);
    for (const id of [
      "",
      "../x",
      "abc",
      "CMABC123DEF456GHI789JKL0M",
      "cmabc123def456ghi789jkl0m/x",
    ]) {
      expect(FunnelAssetIdSchema.safeParse(id).success).toBe(false);
    }
  });

  it("knows each type's kind", () => {
    expect(funnelAssetKind("image/webp")).toBe("image");
    expect(funnelAssetKind("video/webm")).toBe("video");
  });

  it("lists every kind, or one", () => {
    expect(AdminAssetsQuerySchema.parse({})).toEqual({});
    expect(AdminAssetsQuerySchema.parse({ kind: "video" })).toEqual({ kind: "video" });
    expect(AdminAssetsQuerySchema.safeParse({ kind: "audio" }).success).toBe(false);
  });
});
