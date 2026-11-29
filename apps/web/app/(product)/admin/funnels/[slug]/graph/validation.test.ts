import type { FunnelDefinitionV2, FunnelNodeDef } from "@speakup/shared";
import { describe, expect, it, vi } from "vitest";
import { canvasProblems } from "./validation";

// validation.ts reads the inspector's slots; the inspector's paywall plans field loads lib/api,
// which validates the public env on import.
vi.hoisted(() => {
  process.env.NEXT_PUBLIC_API_URL ??= "http://localhost:4000";
});

const statement = (heading: string): FunnelNodeDef => ({
  template: "statement",
  content: { heading, body: "Body" },
});

/**
 * After the recording, `pain` routes by answer: "Investors" → `pitch` → sign-up → paywall;
 * "Interviews" → `interview`, which ends the funnel. So one path misses sign-up and the paywall.
 */
function funnel(): FunnelDefinitionV2 {
  return {
    version: 2,
    start: "record",
    nodes: {
      record: { template: "recording", content: {} },
      pain: {
        template: "single_choice",
        content: {
          heading: "What's hard?",
          question: { key: "pain" },
          routeByAnswer: true,
          options: [
            { id: "investors", value: "investors", label: "Investors" },
            { id: "interviews", value: "interviews", label: "Interviews" },
          ],
        },
      },
      pitch: statement("Pitches"),
      interview: statement("Interviews"),
      signup: { template: "auth_gate", content: {} },
      paywall: { template: "paywall", content: {} },
    },
    edges: [
      { from: "record", exit: "next", to: "pain" },
      { from: "pain", exit: "investors", to: "pitch" },
      { from: "pain", exit: "interviews", to: "interview" },
      { from: "pitch", exit: "next", to: "signup" },
      { from: "signup", exit: "next", to: "paywall" },
    ],
  };
}

describe("canvasProblems", () => {
  it("finds nothing wrong with a funnel whose every path has sign-up and a paywall", () => {
    const def = funnel();
    def.edges.push({ from: "interview", exit: "next", to: "signup" });
    const problems = canvasProblems(def);
    expect(problems.list).toEqual([]);
    expect(problems.byNode.size).toBe(0);
    expect(problems.byEdge.size).toBe(0);
  });

  it("marks the end of a path without sign-up, and its edges, as blocking publish", () => {
    const { list, byNode, byEdge } = canvasProblems(funnel());
    expect(list.filter((p) => p.blocks === "publish")).toEqual([
      expect.objectContaining({
        nodeId: "interview",
        message:
          "This path never reaches a sign-up screen: Record the speaking check → What's hard? → Interviews",
      }),
    ]);
    // The same path has no paywall either: a suggestion.
    expect(byNode.get("interview")).toEqual([
      { blocks: "publish", message: "A path ends here without a sign-up screen" },
      { blocks: null, message: "A path ends here without a paywall" },
    ]);
    expect(byEdge.get("pain:interviews")?.map((m) => m.blocks)).toEqual(["publish", null]);
    expect(byEdge.has("pain:investors")).toBe(false);
  });

  it("only suggests a paywall where a path has none", () => {
    const def = funnel();
    // Interviews get a sign-up screen of their own, and the funnel ends there.
    def.nodes.signup2 = { template: "auth_gate", content: {} };
    def.edges.push({ from: "interview", exit: "next", to: "signup2" });
    const { list, byNode, byEdge } = canvasProblems(def);
    expect(list.map((p) => [p.blocks, p.nodeId, p.message])).toEqual([
      [
        null,
        "signup2",
        "This path has no paywall: Record the speaking check → What's hard? → Interviews → Create an account",
      ],
    ]);
    expect(byNode.get("signup2")).toEqual([
      { blocks: null, message: "A path ends here without a paywall" },
    ]);
    expect(byEdge.get("interview:next")).toEqual([
      { blocks: null, message: "On a path without a paywall" },
    ]);
    expect(byEdge.has("pitch:next")).toBe(false);
  });

  it("puts the graph rules on the screen they're about, as blocking publish (a draft saves)", () => {
    const def = funnel();
    def.nodes.lost = statement("Lost");
    // A paywall without sign-up before it.
    def.nodes.checkout = { template: "paywall", content: {} };
    def.edges.push({ from: "interview", exit: "next", to: "checkout" });
    const { list, byNode } = canvasProblems(def);
    expect(byNode.get("lost")).toEqual([
      expect.objectContaining({ blocks: "publish", message: "Can't be reached from the start" }),
    ]);
    expect(byNode.get("checkout")?.[0]).toMatchObject({ blocks: "publish" });
    expect(byNode.get("checkout")?.[0]?.message).toMatch(/^Needs the sign-up screen before it/);
    expect(list.every((p) => p.blocks !== "save")).toBe(true);
  });

  it("names the field when a problem is inside a screen's content", () => {
    const def = funnel();
    def.nodes.pitch = statement("");
    const pitch = canvasProblems(def).byNode.get("pitch");
    expect(pitch?.[0]).toMatchObject({ blocks: "save", message: "Heading: Can't be empty" });
    // Problems that block saving come first in the list.
    expect(canvasProblems(def).list[0]?.blocks).toBe("save");
  });

  it("marks every edge of a loop, and lists the loop once for the whole funnel", () => {
    const def = funnel();
    def.edges.push({ from: "interview", exit: "next", to: "pain" });
    const { list, byEdge } = canvasProblems(def);
    const loop = list.filter((p) => p.message.includes("loop"));
    expect(loop).toEqual([expect.objectContaining({ nodeId: undefined, blocks: "publish" })]);
    expect(byEdge.get("interview:next")?.[0]?.blocks).toBe("publish");
    expect(byEdge.get("pain:interviews")?.[0]?.blocks).toBe("publish");
    expect(byEdge.has("pitch:next")).toBe(false);
  });

  it("lists a missing start and the missing screens for the whole funnel", () => {
    const def: FunnelDefinitionV2 = {
      version: 2,
      start: "",
      nodes: { intro: statement("Hi") },
      edges: [],
    };
    const { list } = canvasProblems(def);
    expect(list.map((p) => [p.blocks, p.nodeId])).toEqual([
      ["save", undefined],
      ["publish", undefined],
      [null, undefined],
    ]);
    expect(list[0]?.message).toBe("Choose a start screen");
    expect(list[1]?.message).toMatch(/^No sign-up screen/);
  });

  it("says nothing about an empty funnel but what it still needs", () => {
    const empty: FunnelDefinitionV2 = { version: 2, start: "", nodes: {}, edges: [] };
    expect(canvasProblems(empty).list.map((p) => p.blocks)).toEqual(["publish", null]);
  });
});
