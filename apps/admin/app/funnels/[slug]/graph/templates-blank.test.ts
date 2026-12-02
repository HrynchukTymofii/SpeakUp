import {
  FUNNEL_TEMPLATE_IDS,
  FunnelNodeSchema,
  funnelQuestions,
  type FunnelDefinitionV2,
} from "@speakup/shared";
import { describe, expect, it } from "vitest";
import { testFunnel } from "./graph-test-funnel";
import { COLUMN_GAP, withLayout } from "./model";
import { blankBlockScreen, blankNode, insertAfter } from "./templates-blank";

const EMPTY: FunnelDefinitionV2 = { version: 2, start: "", nodes: {}, edges: [] };

describe("blankNode", () => {
  it("is a valid screen of every template", () => {
    for (const template of FUNNEL_TEMPLATE_IDS) {
      const node = blankNode(testFunnel(), template);
      expect(node.template).toBe(template);
      expect(FunnelNodeSchema.safeParse(node).success, template).toBe(true);
    }
  });

  it("asks a question no screen of the funnel asks yet", () => {
    const def = testFunnel();
    const taken = funnelQuestions(def).map((info) => info.question.key);
    const node = blankNode(def, "single_choice");
    expect(node.template === "single_choice" && node.content.question.key).toBe("question");
    expect(taken).not.toContain("question");
  });
});

describe("blankBlockScreen", () => {
  it("is a valid block screen: a heading and a Continue button", () => {
    const node = blankBlockScreen();
    expect(FunnelNodeSchema.safeParse(node).success).toBe(true);
    expect(node.content.blocks.map((block) => block.type)).toEqual(["heading", "button"]);
    // It leaves by Continue, so it goes in a chain like any screen.
    const { def } = insertAfter(testFunnel(), node, "intro");
    expect(def.edges).toContainEqual({ from: "intro", exit: "next", to: "blocks" });
    expect(def.edges).toContainEqual({ from: "blocks", exit: "next", to: "lesson" });
  });
});

describe("insertAfter", () => {
  it("puts the new screen after the selected one, in its place in the chain", () => {
    const { def: next, id } = insertAfter(
      testFunnel(),
      blankNode(testFunnel(), "statement"),
      "intro",
    );
    expect(id).toBe("statement");
    // intro → new screen → where intro led before.
    expect(next.edges).toContainEqual({ from: "intro", exit: "next", to: "statement" });
    expect(next.edges).toContainEqual({ from: "statement", exit: "next", to: "lesson" });
    expect(next.edges).not.toContainEqual({ from: "intro", exit: "next", to: "lesson" });
    // One column right of the selected screen.
    const intro = withLayout(testFunnel()).nodes.intro?.position;
    expect(next.nodes.statement?.position?.x).toBe((intro?.x ?? 0) + COLUMN_GAP);
  });

  it("leaves a routing screen's exits as they are", () => {
    const { def } = insertAfter(testFunnel(), blankNode(testFunnel(), "single_choice"), "where");
    expect(def.edges).toEqual(testFunnel().edges);
    expect(def.nodes).toHaveProperty(["single-choice"]);
  });

  it("starts an empty funnel with the new screen", () => {
    const { def, id } = insertAfter(EMPTY, blankNode(EMPTY, "single_choice"), null);
    // Screen ids are URL segments: hyphens, not underscores.
    expect(id).toBe("single-choice");
    expect(def.start).toBe("single-choice");
  });
});
