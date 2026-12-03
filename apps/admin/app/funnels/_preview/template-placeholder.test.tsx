// @vitest-environment jsdom
import { isScreenNode, type FunnelScreenNodeDef } from "@speakup/shared";
import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { testFunnel } from "../[slug]/graph/graph-test-funnel";
import { TemplatePlaceholder } from "./template-placeholder";

/** A screen of the editor tests' funnel. */
function node(id: string): FunnelScreenNodeDef {
  const found = testFunnel().nodes[id];
  if (!found || !isScreenNode(found)) throw new Error(`no screen ${id}`);
  return found;
}

describe("TemplatePlaceholder", () => {
  it("draws a template screen as a placeholder with its template name, heading and option labels", () => {
    render(<TemplatePlaceholder node={node("where")} />);
    const card = screen.getByTestId("template-placeholder");
    expect(within(card).getByText("Question, several answers")).toBeInTheDocument();
    expect(within(card).getByRole("heading", { name: "Where is it hard?" })).toBeInTheDocument();
    expect(
      within(within(card).getByRole("list", { name: "Answers" }))
        .getAllByRole("listitem")
        .map((item) => item.textContent),
    ).toEqual(["Calls", "Talks", "Chats"]);
  });

  it("shows a variation's copy and leaves out what the screen doesn't have", () => {
    render(<TemplatePlaceholder node={node("intro")} variantId="pitch" />);
    expect(screen.getByRole("heading", { name: "Pitch time" })).toBeInTheDocument();
    expect(screen.queryByRole("list", { name: "Answers" })).toBeNull();
  });

  it("names a screen without a heading by what it does", () => {
    render(<TemplatePlaceholder node={node("paywall")} />);
    expect(screen.getAllByText("Paywall").length).toBeGreaterThan(0);
  });
});
