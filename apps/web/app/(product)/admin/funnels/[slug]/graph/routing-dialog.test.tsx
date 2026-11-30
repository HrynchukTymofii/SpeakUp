// @vitest-environment jsdom
import type { FunnelDefinitionV2, FunnelNodeDef } from "@speakup/shared";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { RoutingDialog } from "./routing-dialog";

// jsdom has no showModal()/close(): these only toggle `open`.
beforeAll(() => {
  const proto = HTMLDialogElement.prototype;
  proto.showModal ??= function (this: HTMLDialogElement) {
    this.setAttribute("open", "");
  };
  proto.close ??= function (this: HTMLDialogElement) {
    this.removeAttribute("open");
  };
});

const statement = (heading: string): FunnelNodeDef => ({
  template: "statement",
  content: { heading, body: "Body" },
});

function withNode(node: FunnelNodeDef): FunnelDefinitionV2 {
  return {
    version: 2,
    start: "a",
    nodes: { a: statement("A"), logic: node, b: statement("B"), c: statement("C") },
    edges: [
      { from: "a", exit: "next", to: "logic" },
      { from: "logic", exit: "rule-1", to: "b" },
      { from: "logic", exit: "else", to: "c" },
    ],
  };
}

/** The dialog over a definition held in state, as the editor holds it. */
function host(start: FunnelDefinitionV2) {
  const onChange = vi.fn<(def: FunnelDefinitionV2) => void>();
  function Host() {
    const [def, setDef] = useState(start);
    return (
      <RoutingDialog
        definition={def}
        onChange={(next) => {
          onChange(next);
          setDef(next);
        }}
        nodeId="logic"
        onClose={() => {}}
      />
    );
  }
  render(<Host />);
  const last = () => onChange.mock.lastCall?.[0].nodes.logic;
  return { onChange, last, user: userEvent.setup() };
}

describe("RoutingDialog: a router", () => {
  const router = withNode({
    template: "router",
    content: { rules: [{ id: "rule-1", when: { answer: "goal", op: "answered" } }] },
  });

  it("edits a rule's condition: the answer, the test and the values", async () => {
    const { last, user } = host(router);
    const dialog = screen.getByRole("dialog", { name: "Router" });
    await user.selectOptions(
      within(dialog).getByRole("combobox", { name: "Condition 1: answer" }),
      "Daily time",
    );
    await user.selectOptions(
      within(dialog).getByRole("combobox", { name: "Condition 1: test" }),
      "is one of",
    );
    const values = within(dialog).getByRole("group", { name: "Condition 1: values" });
    const boxes = within(values).getAllByRole("checkbox");
    // The first value is picked, and can't be unpicked while it's the only one.
    expect(boxes[0]).toBeChecked();
    expect(boxes[0]).toBeDisabled();
    await user.click(boxes[1] as HTMLElement);
    const node = last();
    expect(node?.template === "router" && node.content.rules[0]?.when).toMatchObject({
      answer: "time",
      op: "in",
    });
    expect(node?.template === "router" && node.content.rules[0]?.when).toHaveProperty(
      "values",
      expect.arrayContaining([expect.any(String), expect.any(String)]),
    );
  });

  it("names a rule for the board, adds conditions (all/any) and rules, keeping wires", async () => {
    const { onChange, last, user } = host(router);
    await user.type(screen.getByRole("textbox", { name: "Name on the board" }), "Has a goal");
    await user.click(screen.getByRole("button", { name: "Add condition" }));
    await user.selectOptions(screen.getByRole("combobox", { name: "Visitors match" }), "any");
    await user.click(screen.getByRole("button", { name: "Add rule" }));
    const node = last();
    expect(node?.template === "router" && node.content.rules).toEqual([
      {
        id: "rule-1",
        label: "Has a goal",
        when: {
          any: [
            { answer: "goal", op: "answered" },
            { answer: "goal", op: "answered" },
          ],
        },
      },
      { id: "rule-2", when: { answer: "goal", op: "answered" } },
    ]);
    expect(onChange.mock.lastCall?.[0].edges).toContainEqual({
      from: "logic",
      exit: "rule-1",
      to: "b",
    });
  });

  it("removes a rule and its wire; the last rule can't be removed", async () => {
    const two = withNode({
      template: "router",
      content: {
        rules: [
          { id: "rule-1", when: { answer: "goal", op: "answered" } },
          { id: "rule-2", when: { answer: "time", op: "answered" } },
        ],
      },
    });
    const { onChange, user } = host(two);
    await user.click(screen.getByRole("button", { name: "Remove rule 1" }));
    const next = onChange.mock.lastCall?.[0];
    expect(next?.edges.some((e) => e.from === "logic" && e.exit === "rule-1")).toBe(false);
    expect(screen.getByRole("button", { name: "Remove rule 1" })).toBeDisabled();
  });
});

describe("RoutingDialog: an A/B split", () => {
  const split = (): FunnelDefinitionV2 => ({
    ...withNode({
      template: "split",
      content: {
        branches: [
          { id: "a", label: "Weekly", weight: 50 },
          { id: "b", label: "Monthly", weight: 50 },
        ],
      },
    }),
    edges: [
      { from: "a", exit: "next", to: "logic" },
      { from: "logic", exit: "a", to: "b" },
      { from: "logic", exit: "b", to: "c" },
    ],
  });

  it("applies new shares only once they add up to 100%", async () => {
    const { onChange, last, user } = host(split());
    const dialog = screen.getByRole("dialog", { name: "A/B split" });
    const first = within(dialog).getByRole("spinbutton", {
      name: "Branch 1 share of visitors (%)",
    });
    await user.clear(first);
    await user.type(first, "70");
    expect(onChange).not.toHaveBeenCalled();
    expect(within(dialog).getByText(/Total: 120%/)).toHaveClass("text-danger");
    const second = within(dialog).getByRole("spinbutton", {
      name: "Branch 2 share of visitors (%)",
    });
    await user.clear(second);
    await user.type(second, "30");
    const node = last();
    expect(node?.template === "split" && node.content.branches.map((b) => b.weight)).toEqual([
      70, 30,
    ]);
  });

  it("adds a branch with no visitors yet, splits evenly, and keeps two at least", async () => {
    const { last, user } = host(split());
    await user.click(screen.getByRole("button", { name: "Add branch" }));
    let node = last();
    expect(node?.template === "split" && node.content.branches[2]).toEqual({
      id: "c",
      label: "C",
      weight: 0,
    });
    await user.click(screen.getByRole("button", { name: "Split evenly" }));
    node = last();
    expect(node?.template === "split" && node.content.branches.map((b) => b.weight)).toEqual([
      34, 33, 33,
    ]);
    await user.click(screen.getByRole("button", { name: "Remove branch 3" }));
    expect(screen.getByRole("button", { name: "Remove branch 1" })).toBeDisabled();
  });

  it("refuses a branch without a name", async () => {
    const { onChange, user } = host(split());
    await user.clear(screen.getByRole("textbox", { name: "Branch 1 name" }));
    expect(onChange).not.toHaveBeenCalled();
    expect(screen.getByRole("alert")).toBeInTheDocument();
  });
});
