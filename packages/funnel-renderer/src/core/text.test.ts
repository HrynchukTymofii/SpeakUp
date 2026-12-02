import { describe, expect, it } from "vitest";
import { BlockFunnelDefinitionSchema } from "./graph";
import { fillText, questionLabels, type TextContext } from "./text";

const ctx = (over: Partial<TextContext> = {}): TextContext => ({
  answers: {},
  appAnswers: {},
  labels: {},
  ...over,
});

describe("fillText", () => {
  it("fills {{q:key}} with the picked options' labels, several joined by commas", () => {
    const labels = { kind: { intro: "Introvert" }, hard: { a: "Calls", b: "Meetings" } };
    const filled = fillText("You: {{q:kind}}. Hard: {{q:hard}}.", {
      ...ctx({ labels }),
      answers: { kind: "intro", hard: ["a", "b"] },
    });
    expect(filled).toBe("You: Introvert. Hard: Calls, Meetings.");
  });

  it("uses the fallback, else nothing, for an unanswered question", () => {
    expect(fillText("For {{q:goal|your goal}}.", ctx())).toBe("For your goal.");
    expect(fillText("For {{q:goal}}.", ctx())).toBe("For .");
  });

  it("shows a typed answer as typed", () => {
    expect(fillText("Hi {{q:name}}", ctx({ answers: { name: "Ann" } }))).toBe("Hi Ann");
  });

  it("never fills placeholders inside a filled answer", () => {
    const answers = { name: "{{answer:goal}} {{date}}" };
    const filled = fillText("Hi {{q:name}}", {
      ...ctx({ answers, appAnswers: { goal: "pitching" } }),
      values: { date: "May 4" },
    });
    expect(filled).toBe("Hi {{answer:goal}} {{date}}");
  });

  it("fills {{answer:field}} with the app field's label, or its fallback", () => {
    expect(fillText("For {{answer:goal}}", ctx({ appAnswers: { goal: "pitching" } }))).toBe(
      "For Pitching (investors, clients, demo day)",
    );
    expect(fillText("For {{answer:goal|you}}", ctx())).toBe("For you");
  });

  it("fills {{date}}, {{days}} and {{count}} when the screen works them out", () => {
    const values = { date: "May 4", days: 12, count: 3 };
    expect(fillText("By {{date}}, in {{days}} days, {{count}} times", ctx({ values }))).toBe(
      "By May 4, in 12 days, 3 times",
    );
    expect(fillText("By {{date}}", ctx())).toBe("By {{date}}");
  });
});

describe("questionLabels", () => {
  it("reads option labels from block screens and template choices", () => {
    const def = BlockFunnelDefinitionSchema.parse({
      version: 2,
      start: "one",
      nodes: {
        one: {
          template: "blocks",
          content: {
            blocks: [
              {
                type: "options",
                id: "pick",
                mode: "single",
                autoAdvance: true,
                question: { key: "kind" },
                options: [{ id: "intro", value: "intro", label: "Introvert" }],
              },
            ],
          },
        },
        two: {
          template: "single_choice",
          content: {
            heading: "Goal?",
            question: { key: "goal" },
            options: [{ id: "pitching", value: "pitching", label: "Pitching" }],
          },
        },
      },
      edges: [{ from: "one", exit: "next", to: "two" }],
    });
    expect(questionLabels(def)).toEqual({
      kind: { intro: "Introvert" },
      goal: { pitching: "Pitching" },
    });
  });
});
