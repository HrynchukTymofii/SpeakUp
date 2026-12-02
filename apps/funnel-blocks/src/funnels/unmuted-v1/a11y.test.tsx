// @vitest-environment jsdom
import { BlockScreen } from "@speakup/funnel-renderer";
import { customBlocks } from "@speakup/funnel-renderer/custom";
import { blockVariantContent, isBlockScreen } from "@speakup/shared";
import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { UNMUTED_V1 } from "./definition";

afterEach(cleanup);

const screens = Object.entries(UNMUTED_V1.nodes).flatMap(([id, node]) =>
  isBlockScreen(node) ? [[id, node] as const] : [],
);

/** The name a group gets from aria-labelledby / aria-label (what a screen reader announces). */
function groupName(group: Element): string {
  const ids = group.getAttribute("aria-labelledby")?.split(" ") ?? [];
  const named = ids.map((id) => document.getElementById(id)?.textContent ?? "").join(" ");
  return (named || group.getAttribute("aria-label") || "").trim();
}

describe("Unmuted v1 block screens, accessibility", () => {
  it.each(screens)("%s: one h1, and every options group has a name", (id, node) => {
    const { container } = render(
      <BlockScreen
        nodeId={id}
        content={blockVariantContent(node, undefined)}
        answers={{}}
        setAnswer={vi.fn()}
        onSubmit={vi.fn()}
        fill={(t) => t}
        sessionId="session-12345"
        onEvent={vi.fn()}
        custom={customBlocks}
      />,
    );
    // The commit slides are a short animation of lines, no title (as in v1).
    if (id !== "commit") expect(container.querySelectorAll("h1")).toHaveLength(1);
    for (const group of container.querySelectorAll("[role=radiogroup], [role=group]")) {
      expect(groupName(group), `${id}: ${group.outerHTML.slice(0, 80)}`).not.toBe("");
    }
  });

  it("names the situation question by its title, not its lead-in", () => {
    const node = UNMUTED_V1.nodes["situation-man"];
    if (!node || !isBlockScreen(node)) throw new Error("situation-man is a block screen");
    render(
      <BlockScreen
        nodeId="situation-man"
        content={node.content}
        answers={{}}
        setAnswer={vi.fn()}
        onSubmit={vi.fn()}
        fill={(t) => t}
        sessionId="session-12345"
        onEvent={vi.fn()}
      />,
    );
    const group = document.querySelector("[role=radiogroup]");
    expect(group && groupName(group)).toBe("What was the situation?");
  });
});
