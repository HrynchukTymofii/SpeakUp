import { describe, expect, it } from "vitest";
import { funnelAssetRefs } from "./funnel-assets.js";
import type { FunnelDefinitionV2 } from "./funnel-graph.js";

const IMG = "cimage000000000000000001";
const IMG2 = "cimage000000000000000002";
const VID = "cvideo000000000000000001";

describe("funnelAssetRefs", () => {
  it("lists every uploaded asset a graph uses, once, with the kind its slot needs", () => {
    const graph = {
      version: 2,
      start: "a",
      nodes: {
        a: {
          template: "single_choice",
          content: {
            heading: "Pick",
            question: { key: "goal" },
            options: [{ id: "x", value: "x", label: "X" }],
            image: { asset: IMG, alt: "" },
          },
        },
        b: {
          template: "statement",
          content: {
            heading: "H",
            body: "B",
            image: { src: "/funnel/site.png", alt: "" },
            video: { asset: VID, poster: IMG2, alt: "" },
          },
          variants: [
            { id: "base", default: true, content: {} },
            { id: "v", content: { image: { asset: IMG, alt: "again" } } },
          ],
        },
        c: { template: "auth_gate", content: {} },
      },
      edges: [],
    } as unknown as FunnelDefinitionV2;
    expect(funnelAssetRefs(graph)).toEqual([
      { id: IMG, kind: "image" },
      { id: VID, kind: "video" },
      { id: IMG2, kind: "image" },
    ]);
  });

  it("keeps both uses of an id slotted as two kinds, for the API to refuse", () => {
    const graph = {
      version: 2,
      start: "b",
      nodes: {
        b: {
          template: "statement",
          content: { heading: "H", body: "B", video: { asset: VID, poster: VID, alt: "" } },
        },
      },
      edges: [],
    } as unknown as FunnelDefinitionV2;
    expect(funnelAssetRefs(graph)).toEqual([
      { id: VID, kind: "video" },
      { id: VID, kind: "image" },
    ]);
  });

  it("is empty for a graph without uploads", () => {
    const graph = { version: 2, start: "", nodes: {}, edges: [] } as FunnelDefinitionV2;
    expect(funnelAssetRefs(graph)).toEqual([]);
  });
});

describe("funnelAssetRefs and photo cards", () => {
  it("lists the images on a choice's options", () => {
    const graph = {
      version: 2,
      start: "a",
      nodes: {
        a: {
          template: "single_choice",
          content: {
            heading: "How old are you?",
            question: { key: "age" },
            options: [
              { id: "x", value: "x", label: "18–24", image: { asset: IMG2, alt: "" } },
              { id: "y", value: "y", label: "25–34", image: { src: "/funnel/y.png", alt: "" } },
            ],
          },
        },
      },
      edges: [],
    } as unknown as FunnelDefinitionV2;
    expect(funnelAssetRefs(graph)).toEqual([{ id: IMG2, kind: "image" }]);
  });
});
