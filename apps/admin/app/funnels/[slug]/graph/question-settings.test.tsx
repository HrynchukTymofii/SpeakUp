// @vitest-environment jsdom
import type { FunnelDefinitionV2 } from "@speakup/shared";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { testFunnel } from "./graph-test-funnel";
import { QuestionSettings } from "./question-settings";

function setup(selectedId: string | null, definition: FunnelDefinitionV2 = testFunnel()) {
  const onChange = vi.fn<(def: FunnelDefinitionV2) => void>();
  function Host() {
    const [def, setDef] = useState(definition);
    return (
      <QuestionSettings
        definition={def}
        onChange={(next) => {
          setDef(next);
          onChange(next);
        }}
        selectedId={selectedId}
        onSelect={() => {}}
      />
    );
  }
  render(<Host />);
  const last = () => onChange.mock.lastCall?.[0];
  return { onChange, last, user: userEvent.setup() };
}

/** The mapping table's select for one option ("Pitching" → …). */
const mapping = (option: string) =>
  within(screen.getByRole("table", { name: "Saved as" })).getByRole("combobox", {
    name: `“${option}” saves`,
  });

describe("QuestionSettings", () => {
  it("says when a screen asks nothing", () => {
    setup("intro");
    expect(screen.getByText("This screen asks no question.")).toBeInTheDocument();
  });

  it("edits the question key, and checks it", async () => {
    const { onChange, last, user } = setup("goal");
    const key = screen.getByRole("textbox", { name: "Question key" });
    await user.clear(key);
    await user.type(key, "aim");
    expect(last()?.nodes.goal?.content).toMatchObject({ question: { key: "aim" } });

    onChange.mockClear();
    await user.type(key, " X");
    expect(key).toHaveAccessibleDescription("Use lowercase letters, digits and -");
    expect(onChange).not.toHaveBeenCalled();
  });

  it("shows when another screen asks the same question", async () => {
    // The later screen in the definition is the one that asks it again.
    const { user } = setup("where");
    const key = screen.getByRole("textbox", { name: "Question key" });
    await user.clear(key);
    await user.type(key, "goal");
    expect(key).toHaveAccessibleDescription('Question "goal" is asked by another screen too');
  });

  it("maps each option to the app field's values", async () => {
    const { last, user } = setup("goal");
    const savesTo = screen.getByRole("combobox", { name: "Saves to" });
    expect(savesTo).toHaveValue("goal");
    // A single answer can only fill a field that holds one.
    expect(within(savesTo).queryByRole("option", { name: "Situations" })).toBeNull();
    expect(mapping("Pitching")).toHaveDisplayValue("Pitching (investors, clients, demo day)");

    // user-event matches an option by value or by its HTML, where "&" is escaped.
    await user.selectOptions(mapping("Pitching"), "presentations");
    expect(last()?.nodes.goal?.content).toMatchObject({
      question: {
        key: "goal",
        savesTo: { field: "goal", map: { pitching: "presentations", meetings: "meetings" } },
      },
    });
    await user.selectOptions(mapping("Meetings"), "Not saved");
    expect(last()?.nodes.goal?.content).toMatchObject({
      question: { savesTo: { field: "goal", map: { pitching: "presentations" } } },
    });

    await user.selectOptions(savesTo, "Nothing (funnel only)");
    expect(last()?.nodes.goal?.content).toMatchObject({ question: { key: "goal" } });
    expect(last()?.nodes.goal?.content).not.toHaveProperty("question.savesTo");
    expect(screen.queryByRole("table", { name: "Saved as" })).toBeNull();
  });

  it("saves only the options a newly chosen field can hold", async () => {
    const { last, user } = setup("where");
    await user.selectOptions(screen.getByRole("combobox", { name: "Saves to" }), "Situations");
    // "calls" is a situations answer; "talks" and "chats" aren't, until they're mapped.
    expect(last()?.nodes.where?.content).toMatchObject({
      question: { savesTo: { field: "situations", map: { calls: "calls" } } },
    });
    expect(mapping("Talks")).toHaveDisplayValue("Not saved");
    await user.selectOptions(mapping("Talks"), "Speaking to a group");
    expect(last()?.nodes.where?.content).toMatchObject({
      question: { savesTo: { field: "situations", map: { calls: "calls", talks: "groups" } } },
    });
  });

  it("turns routing by answer on and off, keeping where the screen led", async () => {
    const { last, user } = setup("goal");
    const toggle = screen.getByRole("checkbox", { name: "Route by answer" });
    expect(toggle).not.toBeChecked();

    await user.click(toggle);
    expect(last()?.nodes.goal?.content).toMatchObject({ routeByAnswer: true });
    // Each option's exit leads where Continue led, until it's connected elsewhere.
    const fromGoal = (def?: FunnelDefinitionV2) => def?.edges.filter((e) => e.from === "goal");
    expect(fromGoal(last())).toEqual([
      { from: "goal", exit: "pitching", to: "where" },
      { from: "goal", exit: "meetings", to: "where" },
    ]);

    await user.click(toggle);
    expect(last()?.nodes.goal?.content).not.toHaveProperty("routeByAnswer");
    expect(fromGoal(last())).toEqual([{ from: "goal", exit: "next", to: "where" }]);
  });

  it("edits the rules of a multiple choice that routes by the pick", async () => {
    const { onChange, last, user } = setup("where");
    expect(screen.getByRole("radio", { name: "Route by the pick" })).toBeChecked();
    const rule1 = screen.getByRole("group", { name: "Rule 1" });
    await user.click(within(rule1).getByRole("checkbox", { name: "Talks" }));
    expect(last()?.nodes.where?.content).toMatchObject({
      route: { rules: [{ exit: "route", when: ["calls"] }] },
    });

    await user.click(screen.getByRole("button", { name: "Add rule" }));
    const rule2 = screen.getByRole("group", { name: "Rule 2" });
    await user.click(within(rule2).getByRole("checkbox", { name: "Chats" }));
    expect(last()?.nodes.where?.content).toMatchObject({
      route: {
        rules: [
          { exit: "route", when: ["calls"] },
          { exit: "route-2", when: ["talks", "chats"] },
        ],
      },
    });

    // A rule must name an option.
    onChange.mockClear();
    await user.click(within(rule1).getByRole("checkbox", { name: "Calls" }));
    expect(within(rule1).getByText("Pick at least one option")).toBeInTheDocument();
    expect(onChange).not.toHaveBeenCalled();

    await user.click(within(rule2).getByRole("button", { name: "Remove rule 2" }));
    expect(screen.queryByRole("group", { name: "Rule 2" })).toBeNull();
  });

  it("switches a multiple choice to pick, then Continue", async () => {
    const { last, user } = setup("where");
    await user.click(screen.getByRole("radio", { name: "Pick, then Continue" }));
    expect(last()?.nodes.where?.content).not.toHaveProperty("route");
    // Continue leads where Else led.
    expect(last()?.edges.filter((e) => e.from === "where")).toEqual([
      { from: "where", exit: "next", to: "intro" },
    ]);

    await user.click(screen.getByRole("radio", { name: "Route by the pick" }));
    expect(last()?.nodes.where?.content).toMatchObject({
      route: { rules: [{ exit: "route", when: ["calls"] }] },
    });
    expect(last()?.edges.filter((e) => e.from === "where")).toEqual([
      { from: "where", exit: "else", to: "intro" },
    ]);
  });

  it("edits the questions a loader asks", async () => {
    const { last, user } = setup("plan");
    const first = screen.getByRole("group", { name: "Question 1" });
    const at = within(first).getByRole("spinbutton", { name: "Asks at (% loaded)" });
    await user.clear(at);
    await user.type(at, "70");
    expect(last()?.nodes.plan?.content).toMatchObject({
      questions: [{ atPct: 70, heading: "Practise now?", question: { key: "now" } }],
    });
    await user.selectOptions(
      within(first).getByRole("combobox", { name: "Saves to" }),
      "Practice now",
    );
    expect(last()?.nodes.plan?.content).toMatchObject({
      questions: [{ question: { key: "now", savesTo: { field: "practice-now" } } }],
    });

    await user.click(screen.getByRole("button", { name: "Add question" }));
    expect(last()?.nodes.plan?.content).toMatchObject({
      questions: [{ question: { key: "now" } }, { question: { key: "question" } }],
    });
    await user.click(screen.getByRole("button", { name: "Remove question 1" }));
    expect(last()?.nodes.plan?.content).toMatchObject({
      questions: [{ question: { key: "question" } }],
    });
  });
});
