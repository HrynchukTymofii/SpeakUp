// @vitest-environment jsdom
import type { FunnelDefinitionV2 } from "@speakup/shared";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { FunnelCanvas } from "./funnel-canvas";
import { stubFlowLayout } from "./flow-test-dom";
import { withLayout } from "./model";

stubFlowLayout();

/**
 * `pain` routes by answer: "Investors" → `pitch`, "Interviews" → `interview`. `pitch` goes on to
 * the paywall; `interview`'s Continue isn't connected yet. No positions (a converted v1 chain).
 */
function funnel(): FunnelDefinitionV2 {
  return {
    version: 2,
    start: "pain",
    nodes: {
      pain: {
        template: "single_choice",
        content: {
          heading: "What's hard?",
          question: { key: "pain", savesTo: { field: "goal", map: { investors: "pitching" } } },
          routeByAnswer: true,
          options: [
            { id: "investors", value: "investors", label: "Investors" },
            { id: "interviews", value: "interviews", label: "Interviews" },
          ],
        },
      },
      pitch: {
        template: "statement",
        content: { heading: "Pitches", body: "We'll practise pitches." },
        variants: [
          { id: "calm", when: { answer: "goal", op: "answered" }, content: { body: "x" } },
        ],
      },
      interview: { template: "statement", content: { heading: "Interviews", body: "Body" } },
      paywall: { template: "paywall", content: {} },
    },
    edges: [
      { from: "pain", exit: "investors", to: "pitch" },
      { from: "pain", exit: "interviews", to: "interview" },
      { from: "pitch", exit: "next", to: "paywall" },
    ],
  };
}

function setup(selectedId: string | null = null, definition = funnel()) {
  const onChange = vi.fn<(def: FunnelDefinitionV2) => void>();
  const onSelect = vi.fn<(id: string | null) => void>();
  render(
    <div style={{ width: 1000, height: 700 }}>
      <FunnelCanvas
        definition={definition}
        onChange={onChange}
        selectedId={selectedId}
        onSelect={onSelect}
      />
    </div>,
  );
  return { onChange, onSelect, user: userEvent.setup() };
}

/** A screen's card: its accessible name starts with its title (edges mention titles too). */
const card = (title: string) =>
  screen.findByRole("group", { name: (name) => name.startsWith(`${title}, `) });

describe("FunnelCanvas", () => {
  it("draws a card per screen, with what the screen does", async () => {
    setup();
    expect(screen.getByRole("application", { name: "Funnel canvas" })).toBeInTheDocument();
    const pain = await card("What's hard?");
    expect(within(pain).getByText("Question, one answer")).toBeInTheDocument();
    expect(within(pain).getByText("Start")).toBeInTheDocument();
    // The app field the answer fills.
    expect(within(pain).getByText("→ Goal")).toBeInTheDocument();
    expect(within(await card("Pitches")).getByText("1 variant")).toBeInTheDocument();
    expect(await card("Interviews")).toBeInTheDocument();
    const paywall = await card("Paywall");
    expect(within(paywall).getByText("Ends the funnel")).toBeInTheDocument();
    expect(within(paywall).queryByText("Start")).not.toBeInTheDocument();
  });

  it("has a labelled handle per exit, and one to connect into each screen", async () => {
    setup();
    const pain = await card("What's hard?");
    expect(within(pain).getByRole("button", { name: "Connect exit “Investors”" })).toBeVisible();
    expect(within(pain).getByRole("button", { name: "Connect exit “Interviews”" })).toBeVisible();
    expect(within(pain).getByText("Investors")).toBeInTheDocument();
    const pitch = await card("Pitches");
    expect(within(pitch).getByRole("button", { name: "Connect exit “Continue”" })).toBeVisible();
    expect(within(pitch).getByRole("button", { name: "Connect to “Pitches”" })).toBeVisible();
    // Nobody gets past the paywall: no exit to connect.
    const paywall = await card("Paywall");
    expect(within(paywall).queryByRole("button", { name: /Connect exit/ })).toBeNull();
  });

  it("draws an edge per connected exit, named for where it goes", async () => {
    setup();
    await card("Pitches");
    expect(
      screen.getByRole("group", { name: "“Investors” on What's hard? leads to Pitches" }),
    ).toBeInTheDocument();
    expect(screen.getAllByRole("group", { name: /leads to/ })).toHaveLength(3);
  });

  it("connects an exit to a screen, by clicking or with the keyboard", async () => {
    const { onChange, user } = setup();
    const interview = await card("Interviews");
    await user.click(within(interview).getByRole("button", { name: "Connect exit “Continue”" }));
    await user.click(screen.getByRole("button", { name: "Connect to “Paywall”" }));
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange.mock.lastCall?.[0].edges).toContainEqual({
      from: "interview",
      exit: "next",
      to: "paywall",
    });

    onChange.mockClear();
    within(interview).getByRole("button", { name: "Connect exit “Continue”" }).focus();
    await user.keyboard("{Enter}");
    screen.getByRole("button", { name: "Connect to “Pitches”" }).focus();
    await user.keyboard("{Enter}");
    expect(onChange.mock.lastCall?.[0].edges).toContainEqual({
      from: "interview",
      exit: "next",
      to: "pitch",
    });
  });

  it("refuses a connection that would close a loop", async () => {
    const { onChange, user } = setup();
    const pitch = await card("Pitches");
    await user.click(within(pitch).getByRole("button", { name: "Connect exit “Continue”" }));
    await user.click(screen.getByRole("button", { name: "Connect to “What's hard?”" }));
    expect(onChange).not.toHaveBeenCalled();
  });

  // A mouse press on a card starts React Flow's drag (d3-drag), which needs a real window behind
  // the event; Enter is the same selection without it.
  it("selects a screen with Enter", async () => {
    const { onSelect, user } = setup();
    (await card("Pitches")).focus();
    await user.keyboard("{Enter}");
    expect(onSelect).toHaveBeenLastCalledWith("pitch");
  });

  it("removes the selected screen with Delete", async () => {
    const { onChange, onSelect, user } = setup("interview");
    (await card("Interviews")).focus();
    await user.keyboard("{Delete}");
    const next = onChange.mock.lastCall?.[0];
    expect(next && Object.keys(next.nodes)).toEqual(["pain", "pitch", "paywall"]);
    expect(next?.edges).not.toContainEqual(expect.objectContaining({ to: "interview" }));
    expect(onSelect).toHaveBeenLastCalledWith(null);
  });

  it("removes a selected edge with Delete", async () => {
    const { onChange, user } = setup();
    await card("Pitches");
    screen.getByRole("group", { name: "“Continue” on Pitches leads to Paywall" }).focus();
    await user.keyboard("{Enter}");
    await user.keyboard("{Delete}");
    const next = onChange.mock.lastCall?.[0];
    expect(next?.edges).toEqual([
      { from: "pain", exit: "investors", to: "pitch" },
      { from: "pain", exit: "interviews", to: "interview" },
    ]);
    expect(next && Object.keys(next.nodes)).toHaveLength(4);
  });

  it("saves positions when a screen is moved", async () => {
    // The parent keeps the definition, as the editor page will.
    function Host({ onChange }: { onChange: (def: FunnelDefinitionV2) => void }) {
      const [def, setDef] = useState(funnel);
      return (
        <FunnelCanvas
          definition={def}
          onChange={(next) => {
            setDef(next);
            onChange(next);
          }}
          selectedId="pitch"
          onSelect={() => {}}
        />
      );
    }
    const onChange = vi.fn<(def: FunnelDefinitionV2) => void>();
    render(<Host onChange={onChange} />);
    const user = userEvent.setup();
    (await card("Pitches")).focus();
    await user.keyboard("{ArrowDown}");
    const next = onChange.mock.lastCall?.[0];
    // Every screen now has a position (the layout is saved with the move), pitch a step lower.
    const laidOut = withLayout(funnel());
    expect(next?.nodes.interview?.position).toEqual(laidOut.nodes.interview?.position);
    expect(next?.nodes.paywall?.position).toEqual(laidOut.nodes.paywall?.position);
    const from = laidOut.nodes.pitch?.position ?? { x: 0, y: 0 };
    expect(next?.nodes.pitch?.position).toEqual({ x: from.x, y: from.y + 5 });
  });
});
