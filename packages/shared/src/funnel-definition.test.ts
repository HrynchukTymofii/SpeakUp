import { describe, expect, it } from "vitest";
import {
  FUNNEL_RULE_MAX_NODES,
  FunnelDefinitionSchema,
  FunnelDraftDefinitionSchema,
  FunnelRuleSchema,
  TemplateTextSchema,
  type FunnelDefinition,
} from "./funnel-definition.js";
import { DEFAULT_FUNNEL_DEFINITION } from "./funnel-default.js";

/** One step of every type, shaped like today's web config (apps/web/funnel/config.ts). */
const everyStepType = (): FunnelDefinition => ({
  version: 1,
  steps: [
    {
      id: "goal",
      type: "single_choice",
      answerKey: "goal",
      title: "What do you most want to improve?",
      options: [
        { value: "pitching", label: "Pitching" },
        { value: "meetings", label: "Meetings" },
      ],
    },
    {
      id: "situations",
      type: "multi_choice",
      answerKey: "situations",
      title: "When do you feel least confident speaking?",
      subtitle: "Choose all that apply.",
      options: [{ value: "calls", label: "On calls" }],
      showIf: { answer: "goal", op: "equals", value: "meetings" },
    },
    { id: "reflection-1", type: "reflection", content: { personalizer: "goalReflection" } },
    {
      id: "reflection-custom",
      type: "reflection",
      content: { title: "Nice, {{answer:goal|let’s go}}!", body: "Plain body." },
    },
    {
      id: "self-rating",
      type: "slider",
      answerKey: "self-rating",
      title: "How would you rate your speaking confidence today?",
      lowLabel: "Not confident",
      highLabel: "Very confident",
    },
    {
      id: "mini-lesson",
      type: "video_lesson",
      title: "How we’ll measure your speaking",
      takeaways: ["Pace and pauses"],
      unlockAfterSec: 10,
    },
    { id: "mic", type: "mic_permission" },
    { id: "exercise", type: "recording" },
    { id: "auth", type: "auth_gate" },
    { id: "results", type: "results" },
    {
      id: "focus",
      type: "single_choice",
      answerKey: "focus",
      title: "What should we work on first?",
      options: { provider: "focusFromTopIssues" },
    },
    {
      id: "plan-loader",
      type: "loader_with_questions",
      title: "Building your personal plan",
      checklist: ["Analyzing your recording"],
      durationMs: 12_000,
      questions: [
        { atPct: 30, answerKey: "practice-now", title: "Do you practice out loud now?" },
        { atPct: 65, answerKey: "reminders", title: "Would reminders help?" },
      ],
    },
    {
      id: "plan",
      type: "plan_summary",
      showIf: {
        all: [
          { answer: "self-rating", op: "in", values: [1, 2] },
          { not: { answer: "situations", op: "includes", value: "calls" } },
          {
            any: [
              { answer: "reminders", op: "answered" },
              { answer: "focus", op: "notAnswered" },
            ],
          },
        ],
      },
    },
    { id: "paywall", type: "paywall" },
  ],
});

const withStep = (step: unknown) => ({ version: 1, steps: [step] });
/** A loader that asks `reminders`, so later steps may refer to it. */
const askReminders = {
  id: "l",
  type: "loader_with_questions",
  title: "t",
  checklist: [],
  durationMs: 1000,
  questions: [{ atPct: 50, answerKey: "reminders", title: "q" }],
};
const ok = (value: unknown) => FunnelDefinitionSchema.safeParse(value).success;

describe("FunnelDefinitionSchema", () => {
  it("accepts a definition with every step type", () => {
    const def = everyStepType();
    const parsed = FunnelDefinitionSchema.parse(def);
    expect(parsed).toEqual(def);
    expect(new Set(parsed.steps.map((s) => s.type)).size).toBe(12);
  });

  it("accepts the bundled default funnel unchanged", () => {
    expect(FunnelDefinitionSchema.parse(DEFAULT_FUNNEL_DEFINITION)).toEqual(
      DEFAULT_FUNNEL_DEFINITION,
    );
  });

  it("rejects a version other than 1 and an empty step list", () => {
    expect(ok({ ...everyStepType(), version: 2 })).toBe(false);
    expect(ok({ version: 1, steps: [] })).toBe(false);
  });

  it("rejects unknown step types and unknown keys", () => {
    expect(ok(withStep({ id: "x", type: "carousel" }))).toBe(false);
    expect(ok(withStep({ id: "x", type: "paywall", price: 10 }))).toBe(false);
    expect(ok({ ...everyStepType(), extra: true })).toBe(false);
  });

  it("rejects duplicate and non-URL-safe step ids", () => {
    expect(ok(withStep({ id: "../x", type: "paywall" }))).toBe(false);
    expect(ok(withStep({ id: "Goal", type: "paywall" }))).toBe(false);
    expect(
      ok({
        version: 1,
        steps: [
          { id: "x", type: "paywall" },
          { id: "x", type: "results" },
        ],
      }),
    ).toBe(false);
  });

  it("rejects unknown personalizers and options providers", () => {
    expect(ok(withStep({ id: "r", type: "reflection", content: { personalizer: "eval" } }))).toBe(
      false,
    );
    expect(
      ok(
        withStep({
          id: "focus",
          type: "single_choice",
          answerKey: "focus",
          title: "t",
          options: { provider: "fetchFromUrl" },
        }),
      ),
    ).toBe(false);
  });

  it("rejects option values the key doesn't allow, and repeated values", () => {
    const single = (options: unknown) =>
      withStep({ id: "goal", type: "single_choice", answerKey: "goal", title: "t", options });
    expect(ok(single([{ value: "world-domination", label: "World domination" }]))).toBe(false);
    expect(
      ok(
        single([
          { value: "pitching", label: "A" },
          { value: "pitching", label: "B" },
        ]),
      ),
    ).toBe(false);
    expect(
      ok(
        withStep({
          id: "s",
          type: "multi_choice",
          answerKey: "symptoms",
          title: "t",
          options: [{ value: "meetings", label: "In meetings" }], // a situations value
        }),
      ),
    ).toBe(false);
  });

  it("rejects placeholders and braces in option labels, which are shown as plain text", () => {
    const labelled = (label: string) =>
      withStep({
        id: "goal",
        type: "single_choice",
        answerKey: "goal",
        title: "t",
        options: [{ value: "pitching", label }],
      });
    expect(ok(labelled("Pitching (investors)"))).toBe(true);
    expect(ok(labelled("Pitching {{answer:goal}}"))).toBe(false);
    expect(ok(labelled("Pitching {{"))).toBe(false);
    expect(ok(labelled("Pitching }}"))).toBe(false);
  });

  it("rejects the focusFromTopIssues provider on a key other than focus", () => {
    expect(
      ok(
        withStep({
          id: "goal",
          type: "single_choice",
          answerKey: "goal",
          title: "t",
          options: { provider: "focusFromTopIssues" },
        }),
      ),
    ).toBe(false);
  });

  it("rejects an answer key collected by two steps or loader questions", () => {
    const def = everyStepType();
    def.steps.push({
      id: "goal-again",
      type: "single_choice",
      answerKey: "goal",
      title: "t",
      options: [{ value: "pitching", label: "Pitching" }],
    });
    expect(ok(def)).toBe(false);

    const loaderTwice = everyStepType();
    loaderTwice.steps.push({
      id: "loader-2",
      type: "loader_with_questions",
      title: "t",
      checklist: [],
      durationMs: 1000,
      questions: [{ atPct: 50, answerKey: "reminders", title: "Again?" }],
    });
    expect(ok(loaderTwice)).toBe(false);
  });

  it("rejects a showIf on an answer no earlier step collects", () => {
    const issues = (def: unknown) =>
      FunnelDefinitionSchema.safeParse(def).error?.issues.map((i) => [i.path, i.message]);
    const goal = {
      id: "goal",
      type: "single_choice",
      answerKey: "goal",
      title: "t",
      options: [{ value: "pitching", label: "Pitching" }],
    };
    const paywall = (showIf: unknown) => ({ id: "paywall", type: "paywall", showIf });
    const notAskedYet = (i: number, key: string) => [
      ["steps", i, "showIf"],
      `"${key}" isn't asked before this step`,
    ];

    // Asked only by a later step.
    expect(
      issues({ version: 1, steps: [paywall({ answer: "goal", op: "answered" }), goal] }),
    ).toEqual([notAskedYet(0, "goal")]);
    // Asked by the step itself.
    expect(issues(withStep({ ...goal, showIf: { answer: "goal", op: "notAnswered" } }))).toEqual([
      notAskedYet(0, "goal"),
    ]);
    // A loader can't refer to its own questions.
    expect(
      issues(withStep({ ...askReminders, showIf: { answer: "reminders", op: "answered" } })),
    ).toEqual([notAskedYet(0, "reminders")]);
    // Never asked, nested inside all / not.
    expect(
      issues({
        version: 1,
        steps: [
          goal,
          paywall({
            all: [
              { answer: "goal", op: "answered" },
              { not: { answer: "time", op: "equals", value: "5" } },
            ],
          }),
        ],
      }),
    ).toEqual([notAskedYet(1, "time")]);
  });

  it("accepts a showIf on an answer collected earlier", () => {
    expect(
      ok({
        version: 1,
        steps: [
          askReminders,
          {
            id: "paywall",
            type: "paywall",
            showIf: { any: [{ not: { answer: "reminders", op: "equals", value: "no" } }] },
          },
        ],
      }),
    ).toBe(true);
    expect(ok(everyStepType())).toBe(true);
  });

  it("rejects bad numbers on timed steps", () => {
    const loader = (atPct: number, durationMs = 1000) =>
      withStep({
        id: "l",
        type: "loader_with_questions",
        title: "t",
        checklist: [],
        durationMs,
        questions: [{ atPct, answerKey: "reminders", title: "q" }],
      });
    expect(ok(loader(50))).toBe(true);
    expect(ok(loader(0))).toBe(false);
    expect(ok(loader(100))).toBe(false);
    expect(ok(loader(50, 0))).toBe(false);
    expect(
      ok(
        withStep({ id: "v", type: "video_lesson", title: "t", takeaways: [], unlockAfterSec: 1.5 }),
      ),
    ).toBe(false);
  });

  it("caps the loader at 60 s and the lesson unlock at 10 min", () => {
    const loader = (durationMs: number) =>
      withStep({
        id: "l",
        type: "loader_with_questions",
        title: "t",
        checklist: [],
        durationMs,
        questions: [],
      });
    const lesson = (unlockAfterSec: number) =>
      withStep({ id: "v", type: "video_lesson", title: "t", takeaways: [], unlockAfterSec });
    expect(ok(loader(60_000))).toBe(true);
    expect(ok(loader(60_001))).toBe(false);
    expect(ok(lesson(600))).toBe(true);
    expect(ok(lesson(601))).toBe(false);
  });
});

describe("FunnelDraftDefinitionSchema", () => {
  it("accepts an empty funnel, which the served schema still refuses", () => {
    expect(FunnelDraftDefinitionSchema.safeParse({ version: 1, steps: [] }).success).toBe(true);
    expect(ok({ version: 1, steps: [] })).toBe(false);
  });

  it("applies the same rules as the served schema", () => {
    const step = { id: "auth", type: "auth_gate" };
    expect(
      FunnelDraftDefinitionSchema.safeParse({ version: 1, steps: [step, step] }).error?.issues,
    ).toEqual([
      expect.objectContaining({ path: ["steps", 1, "id"], message: "Duplicate step id" }),
    ]);
    expect(FunnelDraftDefinitionSchema.safeParse(everyStepType()).success).toBe(true);
  });
});

describe("FunnelRuleSchema", () => {
  const rule = (value: unknown) => FunnelRuleSchema.safeParse(value).success;

  it("accepts every operator", () => {
    expect(rule({ answer: "goal", op: "notEquals", value: "pitching" })).toBe(true);
    expect(rule({ answer: "time", op: "in", values: ["5", "10"] })).toBe(true);
    expect(rule({ answer: "situations", op: "includes", value: "calls" })).toBe(true);
    expect(rule({ answer: "focus", op: "answered" })).toBe(true);
  });

  it("rejects rules on unknown keys or with values the key doesn't allow", () => {
    expect(rule({ answer: "email", op: "answered" })).toBe(false);
    expect(rule({ answer: "goal", op: "equals", value: "world-domination" })).toBe(false);
    expect(rule({ answer: "self-rating", op: "in", values: [3, 9] })).toBe(false);
    expect(rule({ answer: "symptoms", op: "includes", value: "pitching" })).toBe(false);
    // `includes` is for multi-select answers; `equals` is for single answers.
    expect(rule({ answer: "goal", op: "includes", value: "pitching" })).toBe(false);
    expect(rule({ answer: "symptoms", op: "equals", value: "fillers" })).toBe(false);
    expect(rule({ answer: "goal", op: "matches", value: ".*" })).toBe(false);
  });

  it("rejects a disallowed rule value inside a step's showIf", () => {
    // A step collecting `reminders` comes first, so only the value can be what's wrong.
    const def = (value: string) => ({
      version: 1,
      steps: [
        askReminders,
        { id: "x", type: "paywall", showIf: { not: { answer: "reminders", op: "equals", value } } },
      ],
    });
    expect(ok(def("no"))).toBe(true);
    expect(ok(def("maybe"))).toBe(false);
  });

  it("allows nesting up to 5 levels, not deeper", () => {
    const leaf = { answer: "goal", op: "answered" };
    const nest = (levels: number): unknown => (levels === 1 ? leaf : { not: nest(levels - 1) });
    expect(rule(nest(5))).toBe(true);
    expect(rule(nest(6))).toBe(false);
    expect(rule({ all: [leaf, { any: [{ not: { all: [{ not: leaf }] } }] }] })).toBe(false);
  });

  it("rejects a very deep rule without throwing", () => {
    let deep: unknown = { answer: "goal", op: "answered" };
    for (let i = 0; i < 10_000; i++) deep = { not: deep };
    const result = FunnelRuleSchema.safeParse(deep);
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.message).toBe("Rules can nest at most 5 levels");
  });

  it(`rejects a rule with more than ${FUNNEL_RULE_MAX_NODES} nodes`, () => {
    const leaf = { answer: "goal", op: "answered" };
    // 1 + 20 + 400 nodes, 3 levels deep: within every list and depth limit, but too big.
    const wide = { all: Array.from({ length: 20 }, () => ({ any: Array(20).fill(leaf) })) };
    const result = FunnelRuleSchema.safeParse(wide);
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.message).toBe(
      `Rules can have at most ${FUNNEL_RULE_MAX_NODES} parts`,
    );
    // Exactly the cap is fine: 1 + 9 × (1 + 10) = 100 nodes.
    const fits = { all: Array.from({ length: 9 }, () => ({ any: Array(10).fill(leaf) })) };
    expect(rule(fits)).toBe(true);
  });
});

describe("TemplateTextSchema", () => {
  const text = (value: string) => TemplateTextSchema.safeParse(value).success;

  it("accepts plain text and answer placeholders with optional fallbacks", () => {
    expect(text("Hello there")).toBe(true);
    expect(text("Your goal: {{answer:goal}}")).toBe(true);
    expect(text("{{answer:self-rating|3}} out of 5, {{answer:practice-now|no}}")).toBe(true);
  });

  it("rejects unknown keys and any other {{…}} form", () => {
    expect(text("{{answer:email}}")).toBe(false);
    expect(text("{{user.name}}")).toBe(false);
    expect(text("{{ answer:goal }}")).toBe(false);
    expect(text("Broken {{answer:goal")).toBe(false);
    expect(text("")).toBe(false);
  });

  it("accepts any question's answer and the computed values", () => {
    expect(text("People aged {{q:age}} or {{q:big-moment|your day}}")).toBe(true);
    expect(text("{{count}} times, {{days}} days")).toBe(true);
    expect(text("{{q:Age}}")).toBe(false);
    expect(text("{{total}}")).toBe(false);
  });
});
