import { describe, expect, it } from "vitest";
import { DEFAULT_FUNNEL_DEFINITION } from "./funnel-default.js";
import { FunnelDefinitionSchema } from "./funnel-definition.js";
import { FUNNEL_OPTIONS } from "./funnel.js";
import {
  FUNNEL_MAX_NODES,
  FunnelDefinitionV2Schema,
  FunnelDraftDefinitionV2Schema,
  graphRuleIssues,
  pickVariant,
  ReadableFunnelDefinitionV2Schema,
  StoredFunnelDraftSchema,
  sessionAnswersSchema,
  StoredFunnelDefinitionSchema,
  toAppAnswers,
  toV2,
  withDefaultVariants,
  type FunnelDefinitionV2,
  type FunnelEdge,
} from "./funnel-graph.js";
import { nodeExits, type FunnelNodeDef } from "./funnel-templates.js";

/** The node ids met walking the "next" (or first) exit from `start` to the end. */
function chain(def: FunnelDefinitionV2): string[] {
  const ids: string[] = [];
  for (let id: string | undefined = def.start; id;) {
    ids.push(id);
    const from: string = id;
    id = def.edges.find((edge) => edge.from === from)?.to;
  }
  return ids;
}

const q = (key: string) => ({ key });
const choice = (key: string, values: string[], extra: object = {}): FunnelNodeDef => ({
  template: "single_choice",
  content: {
    question: q(key),
    heading: "Pick one",
    options: values.map((value) => ({ id: value, value, label: value })),
    ...extra,
  },
});
const screen = (template: "recording" | "auth_gate" | "paywall" | "mic_permission") =>
  ({ template, content: {} }) as const;
const statementNode = () =>
  ({ template: "statement", content: { heading: "Pitches", body: "Out loud." } }) as const;

/**
 * A small branching funnel: `pain` routes by answer to two different middles, which meet again
 * at the recording. Every rule below is broken by changing one thing in it.
 */
const branching = (): FunnelDefinitionV2 => ({
  version: 2,
  start: "pain",
  nodes: {
    pain: choice("pain", ["investors", "interviews"], {
      routeByAnswer: true,
      question: { key: "pain", savesTo: { field: "goal", map: { investors: "pitching" } } },
    }),
    pitch: statementNode(),
    interview: choice("interview-type", ["phone", "panel"]),
    exercise: screen("recording"),
    auth: screen("auth_gate"),
    paywall: screen("paywall"),
  },
  edges: [
    { from: "pain", exit: "investors", to: "pitch" },
    { from: "pain", exit: "interviews", to: "interview" },
    { from: "pitch", exit: "next", to: "exercise" },
    { from: "interview", exit: "next", to: "exercise" },
    { from: "exercise", exit: "next", to: "auth" },
    { from: "auth", exit: "next", to: "paywall" },
  ],
});

/** The issue messages of a definition that should fail. */
function issues(def: unknown): string[] {
  const parsed = FunnelDefinitionV2Schema.safeParse(def);
  if (parsed.success) return [];
  return parsed.error.issues.map((issue) => issue.message);
}

describe("toV2", () => {
  const v2 = toV2(DEFAULT_FUNNEL_DEFINITION);

  it("turns the default funnel into a valid chain with the same screens in the same order", () => {
    expect(FunnelDefinitionV2Schema.safeParse(v2).success).toBe(true);
    expect(chain(v2)).toEqual(DEFAULT_FUNNEL_DEFINITION.steps.map((step) => step.id));
    expect(v2.edges.every((edge) => edge.exit === "next")).toBe(true);
  });

  it("fills each screen's template with its copy; each question saves to the same app field", () => {
    expect(v2.nodes.goal).toEqual({
      template: "single_choice",
      content: {
        heading: "What do you most want to improve?",
        question: { key: "goal", savesTo: { field: "goal" } },
        options: FUNNEL_OPTIONS.goal.map((o) => ({ id: o.value, value: o.value, label: o.label })),
      },
    });
    expect(v2.nodes.situations?.content).toMatchObject({ subtitle: "Choose all that apply." });
    expect(v2.nodes["reflection-1"]).toEqual({
      template: "statement",
      content: { personalizer: "goalReflection", mascot: "happy" },
    });
    expect(v2.nodes["mini-lesson"]).toMatchObject({
      template: "video",
      content: { heading: "How we’ll measure your speaking", unlockAfterSec: 10 },
    });
    expect(v2.nodes.focus?.content).toMatchObject({ options: { provider: "focusFromTopIssues" } });
    expect(v2.nodes["plan-loader"]).toMatchObject({
      content: {
        heading: "Building your personal plan",
        questions: [
          {
            atPct: 30,
            heading: "Do you practice speaking out loud now?",
            question: { key: "practice-now", savesTo: { field: "practice-now" } },
          },
          { atPct: 65, question: { key: "reminders", savesTo: { field: "reminders" } } },
        ],
      },
    });
    expect(v2.nodes.mic).toEqual({ template: "mic_permission", content: {} });
    expect(v2.nodes.paywall).toEqual({ template: "paywall", content: {} });
  });

  it("keeps showIf rules", () => {
    const steps = DEFAULT_FUNNEL_DEFINITION.steps.map((step) =>
      step.id === "time"
        ? { ...step, showIf: { answer: "goal" as const, op: "equals" as const, value: "pitching" } }
        : step,
    );
    const converted = toV2(FunnelDefinitionSchema.parse({ version: 1, steps }));
    expect(converted.nodes.time?.showIf).toEqual({
      answer: "goal",
      op: "equals",
      value: "pitching",
    });
    expect(FunnelDefinitionV2Schema.safeParse(converted).success).toBe(true);
  });

  it("maps v1 answers onto the same app answers they were before", () => {
    const answers = {
      goal: "pitching",
      situations: ["calls", "groups"],
      "self-rating": 2,
      focus: "pace",
      reminders: "yes",
    };
    expect(toAppAnswers(v2, answers)).toEqual(answers);
    expect(sessionAnswersSchema(v2).safeParse(answers).success).toBe(true);
  });

  it("passes a v2 definition through, and both formats parse as stored definitions", () => {
    expect(toV2(branching())).toEqual(branching());
    expect(StoredFunnelDefinitionSchema.safeParse(DEFAULT_FUNNEL_DEFINITION).success).toBe(true);
    expect(StoredFunnelDefinitionSchema.safeParse(branching()).success).toBe(true);
  });

  it("reads a phase-2 graph (typed nodes) as the same screens in template nodes", () => {
    const phase2 = {
      version: 2,
      start: "pain",
      nodes: {
        pain: {
          type: "single_choice",
          title: "Pick one",
          options: [
            { value: "investors", label: "Investors" },
            { value: "interviews", label: "Interviews" },
          ],
          question: { key: "pain", savesTo: { field: "goal", map: { investors: "pitching" } } },
          routeByAnswer: true,
        },
        pitch: { type: "reflection", content: { title: "Pitches", body: "Out loud." } },
        interview: { type: "mic_permission", showIf: { answer: "goal", op: "notAnswered" } },
      },
      edges: [
        { from: "pain", exit: "investors", to: "pitch" },
        { from: "pain", exit: "interviews", to: "interview" },
      ],
    };
    expect(FunnelDefinitionV2Schema.safeParse(phase2).success).toBe(false);
    const read = ReadableFunnelDefinitionV2Schema.parse(phase2);
    expect(read.nodes.pain).toMatchObject({
      template: "single_choice",
      content: { heading: "Pick one", routeByAnswer: true },
    });
    expect(read.nodes.pitch).toEqual({
      template: "statement",
      content: { heading: "Pitches", body: "Out loud.", mascot: "happy" },
    });
    expect(read.nodes.interview).toEqual({
      template: "mic_permission",
      content: {},
      showIf: { answer: "goal", op: "notAnswered" },
    });
    expect(StoredFunnelDefinitionSchema.safeParse(phase2).success).toBe(true);
  });
});

describe("nodeExits", () => {
  it("routes a single choice by option only when asked to; the paywall has none", () => {
    expect(nodeExits(choice("a", ["x", "y"]))).toEqual(["next"]);
    expect(nodeExits(choice("a", ["x", "y"], { routeByAnswer: true }))).toEqual(["x", "y"]);
    expect(nodeExits(screen("paywall"))).toEqual([]);
    expect(nodeExits(screen("recording"))).toEqual(["next"]);
  });
});

describe("FunnelDefinitionV2Schema graph rules", () => {
  it("accepts a branching funnel", () => {
    expect(issues(branching())).toEqual([]);
  });

  it("needs the start node to exist", () => {
    expect(issues({ ...branching(), start: "nope" })).toContain('Start screen "nope" not found');
  });

  it("needs every node reachable from the start", () => {
    const def = branching();
    def.nodes.orphan = screen("mic_permission");
    def.edges.push({ from: "orphan", exit: "next", to: "exercise" });
    expect(issues(def)).toContain("Can't be reached from the start");
  });

  it("needs every exit connected (an end screen has none connected)", () => {
    const def = branching();
    def.edges = def.edges.filter((edge) => edge.exit !== "interviews");
    expect(issues(def)).toContain('Exit "interviews" goes nowhere');
  });

  it("allows one edge per exit, from a known exit, to a known node", () => {
    const twice = branching();
    twice.edges.push({ from: "exercise", exit: "next", to: "paywall" });
    expect(issues(twice)).toContain('Exit "next" has more than one edge');

    const unknownExit = branching();
    unknownExit.edges.push({ from: "exercise", exit: "later", to: "paywall" });
    expect(issues(unknownExit)).toContain('"exercise" has no exit "later"');

    const fromPaywall = branching();
    fromPaywall.edges.push({ from: "paywall", exit: "next", to: "auth" });
    expect(issues(fromPaywall)).toContain('"paywall" has no exit "next"');

    const dangling = branching();
    dangling.edges.push({ from: "pitch", exit: "next", to: "ghost" });
    expect(issues(dangling)).toContain('Screen "ghost" not found');
  });

  it("refuses cycles", () => {
    const def = branching();
    def.edges = def.edges.map((edge) => (edge.from === "pitch" ? { ...edge, to: "pain" } : edge));
    expect(issues(def)).toContain("The screens form a loop: a funnel only goes forward");
  });

  it("applies the order rules to every path, not just one", () => {
    // The pitch path skips the recording: sign-up must still come after one on every path.
    const def = branching();
    def.edges = def.edges.map((edge) => (edge.from === "pitch" ? { ...edge, to: "auth" } : edge));
    expect(issues(def)).toContain(
      "Needs the recording screen before it on every path: sign-up saves the recording made before it.",
    );
  });

  it("only lets showIf read app fields saved on every path before the screen", () => {
    const def = branching();
    // `goal` is saved by `pain`, which every path passes: fine.
    def.nodes.exercise = { ...screen("recording"), showIf: { answer: "goal", op: "answered" } };
    expect(issues(def)).toEqual([]);
    // Nothing saves `language` anywhere.
    def.nodes.auth = { ...screen("auth_gate"), showIf: { answer: "language", op: "answered" } };
    expect(issues(def)).toContain('"language" isn\'t saved on every path before this screen');
  });

  it("holds content variants' rules to the same every-path rule, and their ids unique", () => {
    const base = { id: "base", default: true as const, content: {} };
    const variant = (id: string, answer: "goal" | "language") => ({
      id,
      when: { answer, op: "answered" as const },
      content: { heading: "Changed" },
    });
    const def = branching();
    // `goal` is saved by `pain`, before `pitch` on every path into it.
    def.nodes.pitch = { ...statementNode(), variants: [variant("by-goal", "goal"), base] };
    expect(issues(def)).toEqual([]);

    def.nodes.pitch = {
      ...statementNode(),
      variants: [variant("by-language", "language"), base],
    };
    expect(issues(def)).toContain('"language" isn\'t saved on every path before this screen');

    // A screen's own answer isn't known while it shows.
    def.nodes.pitch = statementNode();
    def.nodes.pain = {
      ...branching().nodes.pain,
      variants: [variant("self", "goal"), base],
    } as FunnelNodeDef;
    expect(issues(def)).toContain('"goal" isn\'t saved on every path before this screen');

    const twice = branching();
    twice.nodes.pitch = {
      ...statementNode(),
      variants: [variant("same", "goal"), variant("same", "goal"), base],
    };
    expect(issues(twice)).toContain("Duplicate variant id");
  });

  it("asks each question key once and saves each app field at most once per path", () => {
    const sameKey = branching();
    sameKey.nodes.interview = choice("pain", ["phone", "panel"]);
    expect(issues(sameKey)).toContain('Question "pain" is asked by another screen too');

    // Two branches may each ask it (no path passes both), as long as it's the same kind of answer.
    const branches = branching();
    branches.nodes.pitch = choice("kind", ["calm"]);
    branches.nodes.interview = choice("kind", ["calm", "fast"]);
    expect(issues(branches)).toEqual([]);
    const answers = sessionAnswersSchema(branches);
    expect(answers.safeParse({ kind: "fast" }).success).toBe(true);
    expect(answers.safeParse({ kind: "slow" }).success).toBe(false);
    // Not as another kind of answer.
    branches.nodes.interview = {
      template: "slider",
      content: { heading: "How fast?", lowLabel: "Slow", highLabel: "Fast", question: q("kind") },
    };
    expect(issues(branches)).toContain('Question "kind" is asked by another screen too');

    // Nor saving to the app differently: answers are mapped by key alone (toAppAnswers without a
    // path), so every screen that asks it must save it the same way.
    const savesTo = { field: "focus", map: { calm: "pace" } };
    const savesAlike = branching();
    savesAlike.nodes.pitch = choice("kind", ["calm"], { question: { key: "kind", savesTo } });
    savesAlike.nodes.interview = choice("kind", ["calm", "fast"], {
      question: { key: "kind", savesTo: { field: "focus", map: { calm: "pace" } } },
    });
    expect(issues(savesAlike)).toEqual([]);
    const savesOnce = branching();
    savesOnce.nodes.pitch = choice("kind", ["calm"], { question: { key: "kind", savesTo } });
    savesOnce.nodes.interview = choice("kind", ["calm", "fast"]);
    expect(issues(savesOnce)).toContain(
      'Question "kind" saves to the app differently on another screen',
    );
    const savesOtherwise = branching();
    savesOtherwise.nodes.pitch = choice("kind", ["calm"], { question: { key: "kind", savesTo } });
    savesOtherwise.nodes.interview = choice("kind", ["calm", "fast"], {
      question: { key: "kind", savesTo: { field: "focus", map: { fast: "pace" } } },
    });
    expect(issues(savesOtherwise)).toContain(
      'Question "kind" saves to the app differently on another screen',
    );

    const sameField = branching();
    sameField.nodes.interview = choice("interview-type", ["meetings"], {
      question: { key: "interview-type", savesTo: { field: "goal" } },
    });
    expect(issues(sameField)).toContain('"goal" is already saved earlier on a path');
  });

  it("checks savesTo against the app field's values and kind", () => {
    const badValue = branching();
    badValue.nodes.pain = choice("pain", ["investors", "interviews"], {
      routeByAnswer: true,
      question: { key: "pain", savesTo: { field: "goal", map: { investors: "golf" } } },
    });
    expect(issues(badValue)).toContain('"golf" is not a goal answer');

    const unmappedIdentity = branching();
    unmappedIdentity.nodes.interview = choice("interview-type", ["phone"], {
      question: { key: "interview-type", savesTo: { field: "language" } },
    });
    expect(issues(unmappedIdentity)).toContain('"phone" is not a language answer');

    const wrongKind = branching();
    wrongKind.nodes.interview = choice("interview-type", ["phone"], {
      question: { key: "interview-type", savesTo: { field: "symptoms" } },
    });
    expect(issues(wrongKind)).toContain("A single choice can't save to symptoms");

    const unknownOption = branching();
    unknownOption.nodes.interview = choice("interview-type", ["phone"], {
      question: {
        key: "interview-type",
        savesTo: { field: "language", map: { fax: "native" } },
      },
    });
    expect(issues(unknownOption)).toContain('"fax" is not an option of this screen');
  });

  it("can't route by answer when the options come from a provider", () => {
    const def = branching();
    def.nodes.interview = {
      template: "single_choice",
      content: {
        question: q("interview-type"),
        heading: "Pick",
        options: { provider: "focusFromTopIssues" },
        routeByAnswer: true,
      },
    };
    expect(issues(def)).toContain("Options from a provider can't route by answer");
  });

  it("limits the number of screens", () => {
    const nodes: Record<string, FunnelNodeDef> = {};
    for (let i = 0; i <= FUNNEL_MAX_NODES; i++) nodes[`n${i}`] = screen("mic_permission");
    const def = { version: 2, start: "n0", nodes, edges: [] };
    expect(issues(def)).toContain(`A funnel has at most ${FUNNEL_MAX_NODES} screens`);
  });
});

describe("FunnelDraftDefinitionV2Schema", () => {
  it("accepts an empty graph (a new funnel), which visitors can't be served", () => {
    const empty = { version: 2, start: "", nodes: {}, edges: [] };
    expect(FunnelDraftDefinitionV2Schema.safeParse(empty).success).toBe(true);
    expect(FunnelDefinitionV2Schema.safeParse(empty).success).toBe(false);
    expect(FunnelDraftDefinitionV2Schema.safeParse(toV2({ version: 1, steps: [] })).success).toBe(
      true,
    );
  });

  it("holds a draft to its structure only, so a half-built graph can be saved", () => {
    const draft = (def: unknown) => FunnelDraftDefinitionV2Schema.safeParse(def).success;
    const served = (def: unknown) => FunnelDefinitionV2Schema.safeParse(def).success;
    expect(draft(branching())).toBe(true);

    // An exit not connected yet (the other is), a screen nothing leads to, a loop, a broken
    // order (a paywall before sign-up): work in progress, saved as it is, never served.
    const open = {
      ...branching(),
      edges: branching().edges.filter((e) => !(e.from === "pain" && e.exit === "interviews")),
    };
    const looped = {
      ...branching(),
      edges: branching().edges.map((e) => (e.from === "auth" ? { ...e, to: "pain" } : e)),
    };
    const misordered = {
      ...branching(),
      edges: [
        ...branching().edges.filter((e) => e.from !== "exercise" && e.from !== "auth"),
        { from: "exercise", exit: "next", to: "paywall" },
      ],
    };
    for (const halfBuilt of [open, looped, misordered]) {
      expect(draft(halfBuilt)).toBe(true);
      expect(served(halfBuilt)).toBe(false);
      expect(graphRuleIssues(halfBuilt).length).toBeGreaterThan(0);
    }
    expect(graphRuleIssues(branching())).toEqual([]);
    expect(graphRuleIssues(looped)).toEqual([
      { path: ["edges"], message: "The screens form a loop: a funnel only goes forward" },
    ]);

    // Structure still holds: a start among the screens, edges between real screens and exits,
    // one edge per exit, content that passes its template, valid group ids.
    expect(draft({ ...branching(), start: "" })).toBe(false);
    expect(draft({ ...branching(), start: "gone" })).toBe(false);
    const edges = branching().edges;
    expect(
      draft({ ...branching(), edges: [...edges, { from: "pain", exit: "x", to: "pitch" }] }),
    ).toBe(false);
    expect(
      draft({ ...branching(), edges: [...edges, { from: "pitch", exit: "next", to: "gone" }] }),
    ).toBe(false);
    expect(
      draft({ ...branching(), edges: [...edges, { from: "pitch", exit: "next", to: "auth" }] }),
    ).toBe(false);
    expect(
      draft({
        ...branching(),
        nodes: { ...branching().nodes, pitch: { template: "statement", content: {} } },
      }),
    ).toBe(false);
    expect(
      draft({
        ...branching(),
        nodes: { ...branching().nodes, pitch: { ...statementNode(), group: "A" } },
      }),
    ).toBe(false);
  });
});

describe("StoredFunnelDraftSchema", () => {
  it("reads a v1 list draft and a v2 graph draft, both possibly empty", () => {
    for (const draft of [
      { version: 1, steps: [] },
      DEFAULT_FUNNEL_DEFINITION,
      { version: 2, start: "", nodes: {}, edges: [] },
      branching(),
    ]) {
      expect(StoredFunnelDraftSchema.safeParse(draft).success).toBe(true);
    }
    expect(StoredFunnelDraftSchema.safeParse({ version: 3 }).success).toBe(false);
  });
});

describe("sessionAnswersSchema", () => {
  const schema = sessionAnswersSchema(branching());

  it("accepts the funnel's own questions and options", () => {
    expect(schema.safeParse({ pain: "investors", "interview-type": "panel" }).success).toBe(true);
  });

  it("rejects unknown keys and values that aren't the question's options", () => {
    expect(schema.safeParse({ goal: "pitching" }).success).toBe(false);
    expect(schema.safeParse({ pain: "pitching" }).success).toBe(false);
    expect(schema.safeParse({ pain: ["investors"] }).success).toBe(false);
  });

  it("checks a slider's range and a multi choice's options", () => {
    const v2 = toV2(DEFAULT_FUNNEL_DEFINITION);
    const answers = sessionAnswersSchema(v2);
    expect(answers.safeParse({ "self-rating": 5 }).success).toBe(true);
    expect(answers.safeParse({ "self-rating": 6 }).success).toBe(false);
    expect(answers.safeParse({ situations: ["calls", "nope"] }).success).toBe(false);
  });
});

describe("toAppAnswers", () => {
  it("copies only answers that save to an app field, through the option map", () => {
    expect(toAppAnswers(branching(), { pain: "investors", "interview-type": "panel" })).toEqual({
      goal: "pitching",
    });
    // `interviews` has no mapping: it stays funnel data.
    expect(toAppAnswers(branching(), { pain: "interviews" })).toEqual({});
  });
  it("given the visitor's path, copies only answers from screens on it", () => {
    // Both branches save the goal; the visitor answered one, went back and took the other.
    const def = branching();
    def.nodes.pain = choice("pain", ["investors", "interviews"], { routeByAnswer: true });
    def.nodes.pitch = choice("pitch-kind", ["investors", "demo-day"], {
      question: { key: "pitch-kind", savesTo: { field: "goal", map: { investors: "pitching" } } },
    });
    def.nodes.interview = choice("interview-type", ["panel"], {
      question: {
        key: "interview-type",
        savesTo: { field: "goal", map: { panel: "job-interviews" } },
      },
    });
    const answers = { pain: "interviews", "pitch-kind": "investors", "interview-type": "panel" };
    expect(toAppAnswers(def, answers, ["pain", "interview"])).toEqual({ goal: "job-interviews" });
    expect(toAppAnswers(def, answers, ["pain", "pitch"])).toEqual({ goal: "pitching" });
    expect(toAppAnswers(def, answers, [])).toEqual({});
    expect(FunnelDefinitionV2Schema.safeParse(def).success).toBe(true);
  });
});

const input = (node: string, option: string) => ({ node, option });
const union = (...allOf: { node: string; option: string }[]): FunnelNodeDef => ({
  template: "union",
  content: { allOf },
});
const stack = (...variants: { id: string; [key: string]: unknown }[]) =>
  ({
    template: "statement",
    content: { heading: "Base", body: "Base body" },
    variants: variants.map((v) => ({ content: { heading: v.id }, ...v })),
  }) as FunnelNodeDef;

/** Edges into `to` without the variation they targeted. */
const plainWiresTo = (def: FunnelDefinitionV2, to: string): FunnelEdge[] =>
  def.edges.map((e) => (e.to === to ? { from: e.from, exit: e.exit, to } : e));

/**
 * The mock-up's funnel: `hard` wires its options to variations of `why`; two unions pick a
 * variation of `plan` from answers on `hard` and `trips`; `plan-goal` is a phase-3 rule.
 */
const wired = (): FunnelDefinitionV2 => ({
  version: 2,
  start: "hard",
  nodes: {
    hard: choice("hard", ["pitch", "meet", "small"], {
      routeByAnswer: true,
      question: {
        key: "hard",
        savesTo: { field: "goal", map: { pitch: "pitching", meet: "meetings" } },
      },
    }),
    why: stack({ id: "why-pitch" }, { id: "why-def", default: true, content: {} }),
    trips: {
      template: "multi_choice",
      content: {
        heading: "What trips you up?",
        question: q("trips"),
        options: ["ums", "thread", "fast"].map((v) => ({ id: v, value: v, label: v })),
      },
    },
    plan: stack(
      { id: "plan-mu" },
      { id: "plan-pt" },
      { id: "plan-goal", when: { answer: "goal", op: "equals", value: "pitching" } },
      { id: "plan-def", default: true, content: {} },
    ),
    exercise: screen("recording"),
    auth: screen("auth_gate"),
    paywall: screen("paywall"),
    u1: union(input("hard", "meet"), input("trips", "ums")),
    u2: union(input("hard", "pitch"), input("trips", "thread")),
  },
  edges: [
    { from: "hard", exit: "pitch", to: "why", variant: "why-pitch" },
    { from: "hard", exit: "meet", to: "why" },
    { from: "hard", exit: "small", to: "why", variant: "why-def" },
    { from: "why", exit: "next", to: "trips" },
    { from: "trips", exit: "next", to: "plan" },
    { from: "plan", exit: "next", to: "exercise" },
    { from: "exercise", exit: "next", to: "auth" },
    { from: "auth", exit: "next", to: "paywall" },
    { from: "u1", exit: "out", to: "plan", variant: "plan-mu" },
    { from: "u2", exit: "out", to: "plan", variant: "plan-pt" },
  ],
});

const edgeOf = (def: FunnelDefinitionV2, from: string, exit: string): FunnelEdge => {
  const edge = def.edges.find((e) => e.from === from && e.exit === exit);
  if (!edge) throw new Error(`no edge ${from}:${exit}`);
  return edge;
};

describe("variation wires and union nodes", () => {
  it("accepts wires to variations and unions off the visitor's path", () => {
    expect(graphRuleIssues(wired())).toEqual([]);
    expect(FunnelDefinitionV2Schema.safeParse(wired()).success).toBe(true);
  });

  it("needs the variation a wire targets to exist", () => {
    const def = wired();
    def.edges = def.edges.map((e) =>
      e.from === "hard" && e.exit === "small" ? { ...e, variant: "gone" } : e,
    );
    expect(FunnelDraftDefinitionV2Schema.safeParse(def).success).toBe(true);
    expect(graphRuleIssues(def)).toEqual([
      { path: ["edges", 2, "variant"], message: 'Screen "why" has no variation "gone"' },
    ]);
    const malformed = { from: "hard", exit: "small", to: "why", variant: "Not an id" };
    expect(FunnelDraftDefinitionV2Schema.safeParse({ ...def, edges: [malformed] }).success).toBe(
      false,
    );
  });

  it("needs exactly one default variation per screen with variations", () => {
    const none = wired();
    none.nodes.why = stack({ id: "why-pitch" }, { id: "why-small" });
    none.edges = plainWiresTo(none, "why");
    // A phase-3 draft (rules, no default) still saves; it can't be published until it has one.
    expect(FunnelDraftDefinitionV2Schema.safeParse(none).success).toBe(true);
    expect(graphRuleIssues(none)).toEqual([
      { path: ["nodes", "why", "variants"], message: "Choose a default variation" },
    ]);

    const two = wired();
    two.nodes.why = stack(
      { id: "why-pitch", default: true, content: {} },
      { id: "why-def", default: true, content: {} },
    );
    const parsed = FunnelDraftDefinitionV2Schema.safeParse(two);
    expect(parsed.error?.issues.map((i) => i.message)).toEqual([
      "Only one variation can be the default",
    ]);
  });

  it("needs a union's inputs to be real options asked earlier on every path into its target", () => {
    const messages = (u: FunnelNodeDef, target = "plan") => {
      const def = wired();
      def.nodes.u1 = u;
      def.edges = def.edges.map((e) =>
        e.from === "u1" ? { from: "u1", exit: "out", to: target } : e,
      );
      return graphRuleIssues(def).map((issue) => issue.message);
    };
    expect(messages(union(input("gone", "x"), input("trips", "ums")))).toEqual([
      'Screen "gone" not found',
    ]);
    expect(messages(union(input("why", "x"), input("trips", "ums")))).toEqual([
      `"why" isn't a single or multiple choice`,
    ]);
    expect(messages(union(input("hard", "nope"), input("trips", "ums")))).toEqual([
      `"hard" has no option "nope"`,
    ]);
    // `trips` comes after `why`, so its answer isn't known when `why` shows.
    expect(messages(union(input("hard", "meet"), input("trips", "ums")), "why")).toEqual([
      `"trips" isn't asked on every path before "why"`,
    ]);

    const unwired = wired();
    unwired.edges = unwired.edges.filter((e) => e.from !== "u1");
    expect(graphRuleIssues(unwired)).toEqual([
      { path: ["nodes", "u1"], message: "Wire this union to a screen" },
    ]);
  });

  it("reads a phase-3 graph (rules, no default) with a default added, so it's still served", () => {
    const phase3 = wired();
    phase3.nodes.why = stack({
      id: "why-pitch",
      when: { answer: "goal", op: "equals", value: "pitching" },
    });
    phase3.edges = plainWiresTo(phase3, "why");
    const read = ReadableFunnelDefinitionV2Schema.parse(phase3);
    expect(read.nodes.why?.variants).toEqual([
      ...(phase3.nodes.why?.variants ?? []),
      { id: "default", default: true, content: {} },
    ]);
    expect(withDefaultVariants(phase3)).toEqual(read);
    // Nothing to add when a default is there already.
    expect(withDefaultVariants(wired())).toEqual(wired());
  });
});

describe("pickVariant", () => {
  const path = ["hard", "why", "trips", "plan"];
  const atPlan = (answers: Record<string, string | string[]>, def = wired(), at = path) =>
    pickVariant(def, "plan", { arrivedVia: edgeOf(def, "trips", "next"), answers, path: at })?.id;

  it("shows the variation the wire the visitor came through points at", () => {
    const def = wired();
    const at = (exit: string) =>
      pickVariant(def, "why", {
        arrivedVia: edgeOf(def, "hard", exit),
        answers: { hard: exit },
        path: ["hard", "why"],
      })?.id;
    expect(at("pitch")).toBe("why-pitch");
    expect(at("small")).toBe("why-def");
    // A wire to the screen itself: nothing else picks, so the default.
    expect(at("meet")).toBe("why-def");
  });

  it("otherwise shows the variation a union whose options were all picked points at", () => {
    expect(atPlan({ hard: "meet", trips: ["ums", "fast"] })).toBe("plan-mu");
    // A union beats a phase-3 rule (`pitch` saves goal "pitching", which plan-goal matches).
    expect(atPlan({ hard: "pitch", trips: ["thread"] })).toBe("plan-pt");
    // Only one of u2's options: the rule decides.
    expect(atPlan({ hard: "pitch", trips: ["fast"] })).toBe("plan-goal");
    // Nothing matches: the default.
    expect(atPlan({ hard: "small", trips: ["fast"] })).toBe("plan-def");
  });

  it("only counts options picked on the visitor's path", () => {
    // `meet` was answered on a screen the visitor went back from.
    expect(atPlan({ hard: "meet", trips: ["ums"] }, wired(), ["trips", "plan"])).toBe("plan-def");
  });

  it("prefers the union with the most inputs, then the variation higher in the stack", () => {
    const def = wired();
    def.nodes.u3 = union(input("hard", "meet"), input("trips", "ums"), input("trips", "fast"));
    def.edges.push({ from: "u3", exit: "out", to: "plan", variant: "plan-pt" });
    expect(graphRuleIssues(def)).toEqual([]);
    expect(atPlan({ hard: "meet", trips: ["ums", "fast"] }, def)).toBe("plan-pt");
    expect(atPlan({ hard: "meet", trips: ["ums"] }, def)).toBe("plan-mu");

    // Same number of inputs: the variation higher in the stack, whatever order the unions are in.
    const tie = wired();
    tie.nodes = { u0: union(input("hard", "meet"), input("trips", "ums")), ...tie.nodes };
    tie.edges.unshift({ from: "u0", exit: "out", to: "plan", variant: "plan-pt" });
    expect(atPlan({ hard: "meet", trips: ["ums"] }, tie)).toBe("plan-mu");
  });

  it("lets a wire to a variation win over unions", () => {
    const def = wired();
    const via = { from: "trips", exit: "next", to: "plan", variant: "plan-pt" };
    def.edges = def.edges.map((e) => (e.from === "trips" ? via : e));
    const answers = { hard: "meet", trips: ["ums"] };
    expect(pickVariant(def, "plan", { arrivedVia: via, answers, path })?.id).toBe("plan-pt");
    // Without knowing the wire (a deep link, say), the union decides.
    expect(pickVariant(def, "plan", { answers, path })?.id).toBe("plan-mu");
  });

  it("picks nothing for a screen without variations, or a phase-3 one when no rule matches", () => {
    const def = wired();
    expect(pickVariant(def, "trips", { answers: {}, path })).toBeUndefined();
    expect(pickVariant(def, "gone", { answers: {}, path })).toBeUndefined();
    def.nodes.why = stack({
      id: "why-pitch",
      when: { answer: "goal", op: "equals", value: "pitching" },
    });
    expect(pickVariant(def, "why", { answers: { hard: "pitch" }, path })?.id).toBe("why-pitch");
    expect(pickVariant(def, "why", { answers: { hard: "meet" }, path })).toBeUndefined();
  });
});
