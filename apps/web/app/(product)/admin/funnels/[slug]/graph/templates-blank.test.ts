// @vitest-environment jsdom
import {
  FUNNEL_TEMPLATE_IDS,
  FunnelNodeSchema,
  funnelQuestions,
  type FunnelDefinitionV2,
} from "@speakup/shared";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { testFunnel } from "./graph-test-funnel";
import { COLUMN_GAP, withLayout } from "./model";
import { TemplatePicker, blankNode } from "./template-picker";
import { TEMPLATE_INFO } from "./templates";

const EMPTY: FunnelDefinitionV2 = { version: 2, start: "", nodes: {}, edges: [] };

function setup(selectedId: string | null, definition: FunnelDefinitionV2 = testFunnel()) {
  const onChange = vi.fn<(def: FunnelDefinitionV2) => void>();
  const onSelect = vi.fn<(id: string | null) => void>();
  render(
    <TemplatePicker
      definition={definition}
      onChange={onChange}
      selectedId={selectedId}
      onSelect={onSelect}
    />,
  );
  const last = () => onChange.mock.lastCall?.[0];
  return { onChange, onSelect, last, user: userEvent.setup() };
}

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

describe("TemplatePicker", () => {
  it("offers a blank screen of every template", () => {
    setup(null);
    for (const template of FUNNEL_TEMPLATE_IDS) {
      expect(
        screen.getByRole("button", { name: `Add “${TEMPLATE_INFO[template].name}”` }),
      ).toBeInTheDocument();
    }
  });

  it("puts the new screen after the selected one, in its place in the chain", async () => {
    const { last, onSelect, user } = setup("intro");
    await user.click(screen.getByRole("button", { name: "Add “Statement”" }));
    const next = last();
    expect(next?.nodes.statement).toMatchObject({
      template: "statement",
      content: blankNode(testFunnel(), "statement").content,
    });
    // intro → new screen → where intro led before.
    expect(next?.edges).toContainEqual({ from: "intro", exit: "next", to: "statement" });
    expect(next?.edges).toContainEqual({ from: "statement", exit: "next", to: "lesson" });
    expect(next?.edges).not.toContainEqual({ from: "intro", exit: "next", to: "lesson" });
    // One column right of the selected screen.
    const intro = withLayout(testFunnel()).nodes.intro?.position;
    expect(next?.nodes.statement?.position?.x).toBe((intro?.x ?? 0) + COLUMN_GAP);
    expect(onSelect).toHaveBeenLastCalledWith("statement");
  });

  it("leaves a routing screen's exits as they are", async () => {
    const { last, user } = setup("where");
    await user.click(screen.getByRole("button", { name: "Add “Question, one answer”" }));
    expect(last()?.edges).toEqual(testFunnel().edges);
    expect(last()?.nodes).toHaveProperty(["single-choice"]);
  });

  it("starts an empty funnel with the new screen", async () => {
    const { last, onSelect, user } = setup(null, EMPTY);
    await user.click(screen.getByRole("button", { name: "Add “Question, one answer”" }));
    // Screen ids are URL segments: hyphens, not underscores.
    expect(last()?.start).toBe("single-choice");
    expect(onSelect).toHaveBeenLastCalledWith("single-choice");
  });
});
