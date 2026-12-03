import {
  FunnelDefinitionSchema,
  FunnelDefinitionV2Schema,
  isBlockScreen,
  isScreenNode,
} from "@speakup/shared";
import { describe, expect, it } from "vitest";
import { FUNNEL_DEFINITION, FUNNEL_GRAPH, FUNNEL_STEPS } from "./config";
import {
  arrivedVia,
  canOpen,
  contextOf,
  furthestAllowed,
  isStepDone,
  matchesRule,
  nextNode,
  nodeOf,
  pathAt,
  previousNode,
  progressOf,
  sectionProgressOf,
  resolvePath,
  shownVariant,
  startNode,
  awaitsDraws,
  walkFrom,
  type EngineState,
} from "./engine";
import { funnelExerciseKey } from "./query-keys";
import {
  buildPlan,
  focusOptions,
  goalReflection,
  OPTIONS_PROVIDERS,
  PERSONALIZERS,
  renderText,
  symptomReflection,
} from "./personalize";
import type { FunnelContext, FunnelGraph } from "./types";

const empty: EngineState = {
  answers: {},
  topIssues: [],
  completed: [],
  attemptId: null,
  claimed: false,
  path: [],
};
const indexOf = (id: string) => FUNNEL_STEPS.findIndex((s) => s.id === id);
const step = (id: string) => {
  const found = FUNNEL_STEPS.find((s) => s.id === id);
  if (!found) throw new Error(`no step ${id}`);
  return found;
};
const furthestId = (state: EngineState) =>
  furthestAllowed(FUNNEL_GRAPH, state, resolvePath(FUNNEL_GRAPH, state))?.id;

describe("funnel config", () => {
  it("has unique, URL-safe step ids and the SPEC's 18 steps", () => {
    const ids = FUNNEL_STEPS.map((s) => s.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids.every((id) => /^[a-z0-9-]+$/.test(id))).toBe(true);
    expect(ids).toHaveLength(18);
    expect(ids[0]).toBe("goal");
    expect(ids.at(-1)).toBe("paywall");
  });

  it("step ids are exactly the current funnel, in order", () => {
    // Ids are URLs (/start/<id>) and analytics step names: moving the definition must keep them.
    expect(FUNNEL_STEPS.map((s) => s.id)).toEqual([
      "goal",
      "situations",
      "reflection-1",
      "language",
      "symptoms",
      "reflection-2",
      "self-rating",
      "time",
      "mini-lesson",
      "mic",
      "exercise",
      "auth",
      "results",
      "deadline",
      "focus",
      "plan-loader",
      "plan",
      "paywall",
    ]);
  });

  it("FUNNEL_DEFINITION parses with FunnelDefinitionSchema, and as a v2 graph", () => {
    const parsed = FunnelDefinitionSchema.safeParse(FUNNEL_DEFINITION);
    expect(parsed.error?.issues ?? []).toEqual([]);
    expect(FunnelDefinitionV2Schema.safeParse(FUNNEL_GRAPH).success).toBe(true);
  });

  it("FUNNEL_DEFINITION survives a JSON round trip unchanged", () => {
    // Stored definitions are JSON: a function or undefined-only field would be lost here.
    expect(JSON.parse(JSON.stringify(FUNNEL_DEFINITION))).toEqual(FUNNEL_DEFINITION);
  });
});

describe("guard on the default funnel (a v1 list converted to a chain)", () => {
  it("a new visitor can only open the first step", () => {
    expect(furthestId(empty)).toBe("goal");
  });

  it("moves forward as answers and completed steps accumulate", () => {
    const state = { ...empty, answers: { goal: "presentations", situations: ["meetings"] } };
    expect(furthestId(state)).toBe("reflection-1");
  });

  it("results need a claimed attempt: recorded but not signed up stops at auth", () => {
    const beforeExercise = FUNNEL_STEPS.slice(0, indexOf("exercise")).map((s) => s.id);
    const state: EngineState = {
      ...empty,
      answers: {
        goal: "presentations",
        situations: ["meetings"],
        language: "fluent",
        symptoms: ["fillers"],
        "self-rating": 3,
        time: "10",
      },
      completed: [...beforeExercise, "exercise"],
      attemptId: "att_1",
    };
    expect(furthestId(state)).toBe("auth");
    expect(furthestId({ ...state, claimed: true })).toBe("results");
  });

  it("an empty multi-choice answer doesn't count as answered", () => {
    expect(furthestId({ ...empty, answers: { goal: "meetings", situations: [] } })).toBe(
      "situations",
    );
  });
});

/**
 * `pain` routes by answer: investors → `pitch`, interviews → `interview`; both meet at `tip`,
 * which only shows for pitchers (showIf on the goal that `pain` saves to).
 */
const BRANCHING: FunnelGraph = {
  version: 2,
  start: "pain",
  nodes: {
    pain: {
      template: "single_choice",
      content: {
        heading: "What's hardest?",
        routeByAnswer: true,
        options: [
          { id: "investors", value: "investors", label: "Investors" },
          { id: "interviews", value: "interviews", label: "Interviews" },
        ],
        question: { key: "pain", savesTo: { field: "goal", map: { investors: "pitching" } } },
      },
    },
    pitch: { template: "statement", content: { heading: "Pitches", body: "Out loud." } },
    interview: {
      template: "multi_choice",
      content: {
        heading: "Which ones?",
        options: [{ id: "panel", value: "panel", label: "Panel" }],
        question: { key: "kind" },
      },
    },
    tip: {
      template: "statement",
      content: { heading: "Tip", body: "Breathe." },
      showIf: { answer: "goal", op: "equals", value: "pitching" },
    },
    exercise: { template: "recording", content: {} },
    auth: { template: "auth_gate", content: {} },
    paywall: { template: "paywall", content: {} },
  },
  edges: [
    { from: "pain", exit: "investors", to: "pitch" },
    { from: "pain", exit: "interviews", to: "interview" },
    { from: "pitch", exit: "next", to: "tip" },
    { from: "interview", exit: "next", to: "tip" },
    { from: "tip", exit: "next", to: "exercise" },
    { from: "exercise", exit: "next", to: "auth" },
    { from: "auth", exit: "next", to: "paywall" },
  ],
};

const node = (id: string) => {
  const found = BRANCHING.nodes[id];
  if (!found || !isScreenNode(found) || isBlockScreen(found)) throw new Error(`no screen ${id}`);
  return { ...found, id };
};

describe("engine on a branching graph", () => {
  it("is a valid graph (the fixture itself)", () => {
    expect(FunnelDefinitionV2Schema.safeParse(BRANCHING).error?.issues ?? []).toEqual([]);
  });

  it("follows the edge of the exit the answer took", () => {
    const investor = { ...empty, answers: { pain: "investors" } };
    const interviewee = { ...empty, answers: { pain: "interviews" } };
    expect(nextNode(BRANCHING, "pain", investor)?.id).toBe("pitch");
    expect(nextNode(BRANCHING, "pain", interviewee)?.id).toBe("interview");
  });

  it("skips a node whose showIf is false, through its next exit", () => {
    const investor = { ...empty, answers: { pain: "investors" } };
    const interviewee = { ...empty, answers: { pain: "interviews", kind: ["panel"] } };
    expect(nextNode(BRANCHING, "pitch", investor)?.id).toBe("tip");
    expect(nextNode(BRANCHING, "interview", interviewee)?.id).toBe("exercise");
    expect(nextNode(BRANCHING, "auth", interviewee)?.id).toBe("paywall");
    expect(nextNode(BRANCHING, "paywall", interviewee)).toBeUndefined();
  });

  it("guards deep links: only nodes on the path, or the next one once the last is done", () => {
    const state = { ...empty, answers: { pain: "interviews" }, path: ["pain"] };
    expect(canOpen(BRANCHING, state, state.path, "pain")).toBe(true);
    expect(canOpen(BRANCHING, state, state.path, "interview")).toBe(true);
    // The other branch, and anything further down, can't be opened.
    expect(canOpen(BRANCHING, state, state.path, "pitch")).toBe(false);
    expect(canOpen(BRANCHING, state, state.path, "exercise")).toBe(false);
    // Not done yet: the next node is closed too.
    const fresh = { ...empty, path: ["pain"] };
    expect(canOpen(BRANCHING, fresh, fresh.path, "interview")).toBe(false);
    expect(furthestAllowed(BRANCHING, fresh, fresh.path)?.id).toBe("pain");
  });

  it("back walks the path, and re-answering takes the other branch", () => {
    const path = ["pain", "interview"];
    expect(previousNode(BRANCHING, path, "interview")?.id).toBe("pain");
    expect(previousNode(BRANCHING, path, "pain")).toBeUndefined();
    // Back on `pain` cuts the path there; a new answer opens the other branch.
    const back = pathAt(path, "pain");
    expect(back).toEqual(["pain"]);
    const changed = { ...empty, answers: { pain: "investors" }, path: back };
    expect(furthestAllowed(BRANCHING, changed, back)?.id).toBe("pitch");
    expect(pathAt(back, "pitch")).toEqual(["pain", "pitch"]);
  });

  it("rebuilds a missing or stale path from the answers", () => {
    const state = { ...empty, answers: { pain: "investors" }, path: ["gone"] };
    expect(resolvePath(BRANCHING, state)).toEqual(["pain", "pitch"]);
  });

  it("progress counts the path against the longest remaining path", () => {
    const ctx = contextOf(BRANCHING, { ...empty, answers: { pain: "investors" } });
    // pain → (pitch | interview) → tip → exercise → auth: 5 progress screens at most.
    expect(progressOf(BRANCHING, [], node("pain"), ctx)).toBeCloseTo(1 / 5);
    expect(progressOf(BRANCHING, ["pain", "pitch"], node("pitch"), ctx)).toBeCloseTo(2 / 5);
    const toAuth = ["pain", "pitch", "tip", "exercise", "auth"];
    expect(progressOf(BRANCHING, toAuth, node("auth"), ctx)).toBe(1);
    expect(progressOf(BRANCHING, [], node("paywall"), ctx)).toBe(1);
  });
});

/**
 * Both branches save the goal: `pain` routes to a pitching question or an interview question,
 * then `tip` shows only for pitching. Interview comes first in `nodes`, so an answer left on the
 * pitch branch would win if answers off the path counted.
 */
const choice = (key: string, value: string, goal: string) => ({
  template: "single_choice" as const,
  content: {
    heading: "Pick one",
    options: [{ id: value, value, label: value }],
    question: { key, savesTo: { field: "goal" as const, map: { [value]: goal } } },
  },
});
const TWO_GOALS: FunnelGraph = {
  version: 2,
  start: "pain",
  nodes: {
    pain: {
      template: "single_choice",
      content: {
        heading: "What's hard?",
        routeByAnswer: true,
        options: [
          { id: "investors", value: "investors", label: "Investors" },
          { id: "interviews", value: "interviews", label: "Interviews" },
        ],
        question: { key: "pain" },
      },
    },
    "interview-q": choice("interview-kind", "panel", "job-interviews"),
    "pitch-q": choice("pitch-kind", "demo", "pitching"),
    tip: {
      template: "statement",
      content: { heading: "Tip", body: "Breathe." },
      showIf: { answer: "goal", op: "equals", value: "pitching" },
    },
    exercise: { template: "recording", content: {} },
  },
  edges: [
    { from: "pain", exit: "investors", to: "pitch-q" },
    { from: "pain", exit: "interviews", to: "interview-q" },
    { from: "pitch-q", exit: "next", to: "tip" },
    { from: "interview-q", exit: "next", to: "tip" },
    { from: "tip", exit: "next", to: "exercise" },
  ],
};

describe("engine: answers come from the visitor's path", () => {
  // Answered the pitch branch, went back to `pain` and took the interview branch.
  const switched: EngineState = {
    ...empty,
    answers: { pain: "interviews", "pitch-kind": "demo", "interview-kind": "panel" },
    path: ["pain", "interview-q"],
  };

  it("is a valid graph (the fixture itself)", () => {
    expect(FunnelDefinitionV2Schema.safeParse(TWO_GOALS).error?.issues ?? []).toEqual([]);
  });

  it("reads app fields only from screens on the path", () => {
    expect(contextOf(TWO_GOALS, switched).answers).toEqual({ goal: "job-interviews" });
    // The tip is for pitching only: skipped on the interview branch.
    expect(nextNode(TWO_GOALS, "interview-q", switched)?.id).toBe("exercise");
    const pitching = { ...switched, answers: { ...switched.answers, pain: "investors" } };
    const onPitch = { ...pitching, path: ["pain", "pitch-q"] };
    expect(nextNode(TWO_GOALS, "pitch-q", onPitch)?.id).toBe("tip");
  });

  it("rebuilds a lost path with the answers along it", () => {
    const lost = { ...switched, path: ["gone"] };
    expect(resolvePath(TWO_GOALS, lost)).toEqual(["pain", "interview-q", "exercise"]);
  });

  it("treats a routing answer that isn't one of its options as unanswered", () => {
    // E.g. an answer kept from another version of the funnel.
    const stale = { ...empty, answers: { pain: "presentations" }, path: ["pain"] };
    const pain = nodeOf(TWO_GOALS, "pain");
    if (!pain) throw new Error("fixture");
    expect(isStepDone(pain, stale)).toBe(false);
    expect(furthestAllowed(TWO_GOALS, stale, stale.path)?.id).toBe("pain");
    expect(resolvePath(TWO_GOALS, { ...stale, path: [] })).toEqual(["pain"]);
  });
});

describe("engine on a looped graph (a half-built draft)", () => {
  // Each question leads on or back to the start: a loop at every step, which only a draft can
  // hold. The longest remaining path must not go round the loop.
  const LOOPED: FunnelGraph = (() => {
    const ids = Array.from({ length: 40 }, (_, i) => `s${i}`);
    const nodes: FunnelGraph["nodes"] = {};
    for (const id of ids) {
      nodes[id] = {
        template: "single_choice",
        content: {
          heading: id,
          question: { key: id },
          routeByAnswer: true,
          options: [
            { id: "on", value: "on", label: "On" },
            { id: "back", value: "back", label: "Back" },
          ],
        },
      };
    }
    const edges = ids.flatMap((id, i) => [
      { from: id, exit: "on", to: ids[i + 1] ?? "s0" },
      { from: id, exit: "back", to: "s0" },
    ]);
    return { version: 2, start: "s0", nodes, edges };
  })();

  it("finds the progress and the path without hanging", () => {
    const ctx = contextOf(LOOPED, { answers: {}, topIssues: [] });
    const at = nodeOf(LOOPED, "s0");
    if (!at) throw new Error("s0");
    const started = Date.now();
    const value = progressOf(LOOPED, ["s0"], at, ctx);
    expect(Date.now() - started).toBeLessThan(1000);
    // The longest way on without going round: the 39 screens after s0, so 1 of 40.
    expect(value).toBeCloseTo(1 / 40, 6);
    const state = { ...empty, answers: { s0: "on", s1: "on", s2: "back" }, path: [] };
    expect(resolvePath(LOOPED, state)).toEqual(["s0", "s1", "s2"]);
  });
});

describe("progressOf on the default funnel", () => {
  it("grows step by step and is full on the paywall", () => {
    const ctx = contextOf(FUNNEL_GRAPH, empty);
    const ids = FUNNEL_STEPS.map((s) => s.id);
    const at = (id: string) =>
      progressOf(FUNNEL_GRAPH, ids.slice(0, indexOf(id) + 1), step(id), ctx);
    expect(at("goal")).toBeCloseTo(1 / 17);
    expect(at("exercise")).toBeGreaterThan(at("goal"));
    expect(at("plan")).toBe(1);
    expect(at("paywall")).toBe(1);
  });
});

describe("personalize", () => {
  it("reflection 1 follows the goal, with a fallback", () => {
    expect(goalReflection({ goal: "job-interviews" }).title).toMatch(/Interviews reward/);
    expect(goalReflection({}).title).toMatch(/skill/);
    expect(goalReflection({ goal: "pitching" }).title).toMatch(/pitch/);
  });

  it("reflection 2 follows the FIRST selected symptom", () => {
    expect(symptomReflection({ symptoms: ["too-fast", "fillers"] }).title).toMatch(/Speeding up/);
    expect(symptomReflection({ symptoms: ["fillers"] }).title).toMatch(/Filler words/);
    expect(symptomReflection({}).title).toMatch(/Nerves/);
  });

  it("focus options = top 2 issues from the result + overall confidence", () => {
    expect(focusOptions(["fillers", "pace", "pauses"]).map((o) => o.value)).toEqual([
      "fillers",
      "pace",
      "confidence",
    ]);
    expect(focusOptions(["unknown-category"]).map((o) => o.value)).toEqual([
      "pace",
      "fillers",
      "confidence",
    ]);
  });

  it("builds a 4-week plan from goal, focus and time — without promised outcomes", () => {
    const plan = buildPlan({ goal: "job-interviews", focus: "fillers", time: "15" });
    expect(plan.headline).toBe("Your 4-week plan for job interviews");
    expect(plan.minutesPerDay).toBe("15");
    expect(plan.weeks).toHaveLength(4);
    expect(plan.weeks[0]?.title).toMatch(/filler words/);
    expect(JSON.stringify(plan)).not.toMatch(/\d+ ?%/); // no invented statistics
    expect(buildPlan({}).headline).toBe("Your 4-week speaking plan");
  });
});

describe("funnelExerciseKey", () => {
  it("depends on the goal, so changing the goal fetches the matching speaking check", () => {
    // The server picks the check (and records the attempt) by goal; a cached question from
    // another goal would show one question but record against another.
    expect(funnelExerciseKey("pitching")).not.toEqual(funnelExerciseKey("job-interviews"));
    expect(funnelExerciseKey(undefined)).toEqual(funnelExerciseKey(undefined));
  });
});

describe("matchesRule", () => {
  const ctx = (answers: FunnelContext["answers"]): FunnelContext => ({
    answers,
    questionAnswers: {},
    topIssues: [],
  });
  const pitching = ctx({ goal: "pitching", symptoms: ["fillers", "quiet"], "self-rating": 2 });

  it("no rule means visible", () => {
    expect(matchesRule(undefined, ctx({}))).toBe(true);
  });

  it("equals / notEquals / in compare a single answer", () => {
    expect(matchesRule({ answer: "goal", op: "equals", value: "pitching" }, pitching)).toBe(true);
    expect(matchesRule({ answer: "goal", op: "equals", value: "meetings" }, pitching)).toBe(false);
    expect(matchesRule({ answer: "self-rating", op: "equals", value: 2 }, pitching)).toBe(true);
    expect(matchesRule({ answer: "goal", op: "notEquals", value: "meetings" }, pitching)).toBe(
      true,
    );
    expect(matchesRule({ answer: "goal", op: "notEquals", value: "pitching" }, pitching)).toBe(
      false,
    );
    // Unanswered is "not equal" to anything.
    expect(matchesRule({ answer: "time", op: "notEquals", value: "5" }, pitching)).toBe(true);
    expect(
      matchesRule({ answer: "goal", op: "in", values: ["meetings", "pitching"] }, pitching),
    ).toBe(true);
    expect(matchesRule({ answer: "goal", op: "in", values: ["meetings"] }, pitching)).toBe(false);
    expect(matchesRule({ answer: "time", op: "in", values: ["5"] }, pitching)).toBe(false);
  });

  it("includes checks a multi answer", () => {
    expect(matchesRule({ answer: "symptoms", op: "includes", value: "quiet" }, pitching)).toBe(
      true,
    );
    expect(matchesRule({ answer: "symptoms", op: "includes", value: "repeat" }, pitching)).toBe(
      false,
    );
    expect(matchesRule({ answer: "situations", op: "includes", value: "calls" }, pitching)).toBe(
      false,
    );
  });

  it("answered / notAnswered", () => {
    expect(matchesRule({ answer: "goal", op: "answered" }, pitching)).toBe(true);
    expect(matchesRule({ answer: "time", op: "answered" }, pitching)).toBe(false);
    expect(matchesRule({ answer: "time", op: "notAnswered" }, pitching)).toBe(true);
    // An emptied multi answer counts as not answered.
    expect(matchesRule({ answer: "situations", op: "answered" }, ctx({ situations: [] }))).toBe(
      false,
    );
  });

  it("all / any / not combine rules", () => {
    const isPitching = { answer: "goal", op: "equals", value: "pitching" } as const;
    const hasTime = { answer: "time", op: "answered" } as const;
    expect(matchesRule({ all: [isPitching, hasTime] }, pitching)).toBe(false);
    expect(matchesRule({ all: [isPitching, { not: hasTime }] }, pitching)).toBe(true);
    expect(matchesRule({ any: [hasTime, isPitching] }, pitching)).toBe(true);
    expect(matchesRule({ any: [hasTime, { not: isPitching }] }, pitching)).toBe(false);
    expect(matchesRule({ not: isPitching }, pitching)).toBe(false);
  });
});

describe("renderText", () => {
  it("returns text without placeholders unchanged", () => {
    const text = "Speaking with confidence is a skill.";
    expect(renderText(text, { goal: "pitching" })).toBe(text);
  });

  it("inserts the selected option's label", () => {
    expect(renderText("Goal: {{answer:goal}}.", { goal: "meetings" })).toBe(
      "Goal: Meetings & calls at work.",
    );
    expect(renderText("You said {{answer:self-rating}}/5", { "self-rating": 3 })).toBe(
      "You said 3/5",
    );
    expect(renderText("{{answer:reminders}}", { reminders: "yes" })).toBe("Yes");
  });

  it("joins the labels of a multi answer", () => {
    expect(renderText("{{answer:situations}}", { situations: ["meetings", "calls"] })).toBe(
      "In meetings, On calls / video",
    );
  });

  it("uses the fallback when unanswered, or nothing without one", () => {
    expect(renderText("For {{answer:goal|your goal}}.", {})).toBe("For your goal.");
    expect(renderText("For {{answer:goal}}.", {})).toBe("For .");
    expect(renderText("{{answer:situations|anywhere}}", { situations: [] })).toBe("anywhere");
  });
});

describe("registries", () => {
  it("PERSONALIZERS match the reflection functions", () => {
    const ctx: FunnelContext = {
      answers: { goal: "pitching", symptoms: ["quiet"] },
      questionAnswers: {},
      topIssues: [],
    };
    expect(PERSONALIZERS.goalReflection(ctx)).toEqual(goalReflection(ctx.answers));
    expect(PERSONALIZERS.symptomReflection(ctx)).toEqual(symptomReflection(ctx.answers));
  });

  it("OPTIONS_PROVIDERS.focusFromTopIssues = focusOptions(topIssues)", () => {
    const ctx: FunnelContext = { answers: {}, questionAnswers: {}, topIssues: ["pauses", "voice"] };
    expect(OPTIONS_PROVIDERS.focusFromTopIssues(ctx)).toEqual(focusOptions(ctx.topIssues));
  });
});

/** `kinds` routes by the pick: any team setting → `team`, anything else → `solo`. */
const ROUTED: FunnelGraph = {
  version: 2,
  start: "kinds",
  nodes: {
    kinds: {
      template: "multi_choice",
      content: {
        heading: "When is it hardest?",
        question: { key: "kinds" },
        options: [
          { id: "calls", value: "calls", label: "Calls" },
          { id: "standups", value: "standups", label: "Stand-ups" },
          { id: "reviews", value: "reviews", label: "Reviews" },
        ],
        route: { rules: [{ exit: "team", when: ["standups", "reviews"] }] },
      },
    },
    team: { template: "statement", content: { heading: "Teams", body: "Together." } },
    solo: { template: "statement", content: { heading: "Solo", body: "Alone." } },
    exercise: { template: "recording", content: {} },
  },
  edges: [
    { from: "kinds", exit: "team", to: "team" },
    { from: "kinds", exit: "else", to: "solo" },
    { from: "team", exit: "next", to: "exercise" },
    { from: "solo", exit: "next", to: "exercise" },
  ],
};

describe("engine on a multiple choice that routes by the pick", () => {
  it("is a valid graph (the fixture itself)", () => {
    expect(FunnelDefinitionV2Schema.safeParse(ROUTED).error?.issues ?? []).toEqual([]);
  });

  it("goes where the first matching rule says, else to the else exit", () => {
    const pick = (kinds: string[]) => nextNode(ROUTED, "kinds", { ...empty, answers: { kinds } });
    expect(pick(["calls", "reviews"])?.id).toBe("team");
    expect(pick(["calls"])?.id).toBe("solo");
  });

  it("passes a skipped routing screen through else", () => {
    const kinds = ROUTED.nodes.kinds;
    if (!kinds || !isScreenNode(kinds)) throw new Error("fixture");
    const skipped: FunnelGraph = {
      ...ROUTED,
      nodes: { ...ROUTED.nodes, kinds: { ...kinds, showIf: { answer: "goal", op: "answered" } } },
    };
    expect(startNode(skipped, empty)?.id).toBe("solo");
  });
});

/**
 * The editor mock-up's funnel: `hard` wires its options to variations of `why`; unions pick a
 * variation of `plan` from the options picked on `hard` and `trips`.
 */
const option = (id: string) => ({ id, value: id, label: id });
const union = (target: string, variant: string, ...picks: [string, string][]) => ({
  node: {
    template: "union" as const,
    content: { allOf: picks.map(([node, opt]) => ({ node, option: opt })) },
  },
  edge: { from: "", exit: "out", to: target, variant },
});
const UNIONS = {
  "u-mu": union("plan", "plan-mu", ["hard", "meet"], ["trips", "ums"]),
  "u-pt": union("plan", "plan-pt", ["hard", "meet"], ["trips", "ums"], ["trips", "fast"]),
  // Same number of inputs, both met by pitch + thread: plan-mu is higher in the stack.
  "u-tie-pt": union("plan", "plan-pt", ["hard", "pitch"], ["trips", "thread"]),
  "u-tie-mu": union("plan", "plan-mu", ["hard", "pitch"], ["trips", "thread"]),
};
const WIRED: FunnelGraph = {
  version: 2,
  start: "hard",
  nodes: {
    hard: {
      template: "single_choice",
      content: {
        heading: "What's hard?",
        routeByAnswer: true,
        options: ["pitch", "meet", "small"].map(option),
        question: { key: "hard" },
      },
    },
    why: {
      template: "statement",
      content: { heading: "Why", body: "Because." },
      variants: [
        { id: "why-pitch", content: { heading: "Pitches" } },
        { id: "why-def", default: true, content: {} },
      ],
    },
    trips: {
      template: "multi_choice",
      content: {
        heading: "What trips you up?",
        options: ["ums", "thread", "fast"].map(option),
        question: { key: "trips" },
      },
    },
    plan: {
      template: "statement",
      content: { heading: "Plan", body: "Your plan." },
      variants: [
        { id: "plan-mu", content: { heading: "Meetings without ums" } },
        { id: "plan-pt", content: { heading: "A pitch you won't lose" } },
        { id: "plan-def", default: true, content: {} },
      ],
    },
    exercise: { template: "recording", content: {} },
    auth: { template: "auth_gate", content: {} },
    paywall: { template: "paywall", content: {} },
    ...Object.fromEntries(Object.entries(UNIONS).map(([id, u]) => [id, u.node])),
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
    ...Object.entries(UNIONS).map(([id, u]) => ({ ...u.edge, from: id })),
  ],
};

describe("engine: variations picked by wires and unions", () => {
  const at = (answers: EngineState["answers"], path: string[], graph = WIRED) =>
    shownVariant(graph, { ...empty, answers }, path);

  it("is a valid graph (the fixture itself)", () => {
    expect(FunnelDefinitionV2Schema.safeParse(WIRED).error?.issues ?? []).toEqual([]);
  });

  it("shows the variation the wire the visitor arrived through points at", () => {
    expect(arrivedVia(WIRED, { ...empty, answers: { hard: "pitch" } }, ["hard", "why"])).toEqual({
      from: "hard",
      exit: "pitch",
      to: "why",
      variant: "why-pitch",
    });
    expect(at({ hard: "pitch" }, ["hard", "why"])).toBe("why-pitch");
    expect(at({ hard: "small" }, ["hard", "why"])).toBe("why-def");
    // The start was reached through no wire.
    expect(arrivedVia(WIRED, empty, ["hard"])).toBeUndefined();
  });

  it("shows the default when nothing picks a variation", () => {
    // `meet` wires to the screen itself, and no union holds yet.
    expect(at({ hard: "meet" }, ["hard", "why"])).toBe("why-def");
    expect(at({ hard: "small", trips: ["fast"] }, ["hard", "why", "trips", "plan"])).toBe(
      "plan-def",
    );
  });

  it("shows the variation of the union whose options were all picked on the path", () => {
    const path = ["hard", "why", "trips", "plan"];
    expect(at({ hard: "meet", trips: ["ums"] }, path)).toBe("plan-mu");
    // An answer left on a screen the visitor went back from doesn't count.
    expect(at({ hard: "meet", trips: ["ums"] }, ["trips", "plan"])).toBe("plan-def");
  });

  it("prefers the union with the most inputs, then the variation higher in the stack", () => {
    const path = ["hard", "why", "trips", "plan"];
    expect(at({ hard: "meet", trips: ["ums", "fast"] }, path)).toBe("plan-pt");
    expect(at({ hard: "pitch", trips: ["thread"] }, path)).toBe("plan-mu");
  });

  it("passes straight through a union it's led to, which never shows or counts", () => {
    // `trips` leads into a union, which leads on to `plan`: the visitor never stops on it.
    const graph: FunnelGraph = {
      ...WIRED,
      nodes: {
        ...WIRED.nodes,
        gate: {
          template: "union",
          content: {
            allOf: [
              { node: "hard", option: "small" },
              { node: "trips", option: "fast" },
            ],
          },
        },
      },
      edges: [
        ...WIRED.edges.filter((e) => !(e.from === "trips" && e.exit === "next")),
        { from: "trips", exit: "next", to: "gate" },
        { from: "gate", exit: "out", to: "plan", variant: "plan-pt" },
      ],
    };
    const path = ["hard", "why", "trips"];
    const state = { ...empty, answers: { hard: "small", trips: ["fast"] } };
    expect(nextNode(graph, "trips", { ...state, path })?.id).toBe("plan");
    expect(nodeOf(graph, "gate")).toBeUndefined();
    // Its variation shows only when it holds, like any union's.
    expect(arrivedVia(graph, state, [...path, "plan"])).toEqual({
      from: "trips",
      exit: "next",
      to: "gate",
    });
    expect(shownVariant(graph, state, [...path, "plan"])).toBe("plan-pt");
    const ums = { ...state, answers: { hard: "small", trips: ["ums"] } };
    expect(nextNode(graph, "trips", { ...ums, path })?.id).toBe("plan");
    expect(shownVariant(graph, ums, [...path, "plan"])).toBe("plan-def");

    const plan = nodeOf(graph, "plan");
    if (!plan) throw new Error("fixture");
    // hard, why, trips, plan, exercise, auth: the union isn't one of them.
    expect(progressOf(graph, [...path, "plan"], plan, contextOf(graph, state))).toBeCloseTo(4 / 6);
  });
});

/**
 * `goal` saves the app's goal; `route` (a router) sends pitching to `pitch` (its "short"
 * variation) and everyone else to `general`.
 */
const ROUTER: FunnelGraph = {
  version: 2,
  start: "goal",
  nodes: {
    goal: {
      template: "single_choice",
      content: {
        heading: "Your goal?",
        question: { key: "goal", savesTo: { field: "goal" } },
        options: [
          { id: "pitching", value: "pitching", label: "Pitching" },
          { id: "job-interviews", value: "job-interviews", label: "Interviews" },
        ],
      },
    },
    route: {
      template: "router",
      content: {
        rules: [{ id: "pitch", when: { answer: "goal", op: "equals", value: "pitching" } }],
      },
    },
    pitch: {
      template: "statement",
      content: { heading: "Pitches", body: "Out loud." },
      variants: [
        { id: "base", default: true, content: {} },
        { id: "short", content: { heading: "Pitch it" } },
      ],
    },
    general: { template: "statement", content: { heading: "Speaking", body: "Every day." } },
    exercise: { template: "recording", content: {} },
  },
  edges: [
    { from: "goal", exit: "next", to: "route" },
    { from: "route", exit: "pitch", to: "pitch", variant: "short" },
    { from: "route", exit: "else", to: "general" },
    { from: "pitch", exit: "next", to: "exercise" },
    { from: "general", exit: "next", to: "exercise" },
  ],
};

describe("engine on a graph with a block screen (not playable here)", () => {
  const withBlocks: FunnelGraph = {
    ...BRANCHING,
    nodes: {
      ...BRANCHING.nodes,
      pitch: {
        template: "blocks",
        content: {
          blocks: [
            { type: "heading", id: "title", text: "Pitches" },
            { type: "button", id: "go", label: "Continue", action: { type: "next" } },
          ],
        },
      },
    },
  };

  it("never shows it: the walk ends where it would be", () => {
    expect(nodeOf(withBlocks, "pitch")).toBeUndefined();
    const pitching = { ...empty, answers: { pain: "investors" } };
    expect(nextNode(withBlocks, "pain", pitching)).toBeUndefined();
    expect(nextNode(withBlocks, "pain", { ...empty, answers: { pain: "interviews" } })?.id).toBe(
      "interview",
    );
  });
});

describe("engine through a router", () => {
  it("is a valid graph (the fixture itself)", () => {
    expect(FunnelDefinitionV2Schema.safeParse(ROUTER).error?.issues ?? []).toEqual([]);
  });

  it("goes where the first matching rule leads, else through else, and never shows the router", () => {
    const pitcher = { ...empty, answers: { goal: "pitching" }, path: ["goal"] };
    const other = { ...empty, answers: { goal: "job-interviews" }, path: ["goal"] };
    expect(nextNode(ROUTER, "goal", pitcher)?.id).toBe("pitch");
    expect(nextNode(ROUTER, "goal", other)?.id).toBe("general");
    expect(nodeOf(ROUTER, "route")).toBeUndefined();
    expect(canOpen(ROUTER, pitcher, ["goal"], "route")).toBe(false);
  });

  it("counts the wire out of the router as the way in, so it can show a variation", () => {
    const state = { ...empty, answers: { goal: "pitching" } };
    expect(arrivedVia(ROUTER, state, ["goal", "pitch"])).toEqual({
      from: "route",
      exit: "pitch",
      to: "pitch",
      variant: "short",
    });
    expect(shownVariant(ROUTER, state, ["goal", "pitch"])).toBe("short");
  });

  it("starts the funnel through a router at the start", () => {
    const graph: FunnelGraph = {
      ...ROUTER,
      start: "route",
      edges: ROUTER.edges.filter((e) => e.from !== "goal"),
    };
    expect(startNode(graph, empty)?.id).toBe("general");
  });
});

describe("engine through an A/B split", () => {
  /** ROUTER with its router swapped for a 50/50 split between the same two screens. */
  const SPLIT: FunnelGraph = {
    ...ROUTER,
    nodes: {
      ...ROUTER.nodes,
      route: {
        template: "split",
        content: {
          branches: [
            { id: "a", label: "Pitch copy", weight: 50 },
            { id: "b", label: "General copy", weight: 50 },
          ],
        },
      },
    },
    edges: [
      ...ROUTER.edges.filter((e) => e.from !== "route"),
      { from: "route", exit: "a", to: "pitch", variant: "short" },
      { from: "route", exit: "b", to: "general" },
    ],
  };

  it("is a valid graph (the fixture itself)", () => {
    expect(FunnelDefinitionV2Schema.safeParse(SPLIT).error?.issues ?? []).toEqual([]);
  });

  it("follows the branch the session drew, whatever the answers", () => {
    const state = { ...empty, answers: { goal: "pitching" }, path: ["goal"] };
    expect(nextNode(SPLIT, "goal", { ...state, splits: { route: "b" } })?.id).toBe("general");
    expect(nextNode(SPLIT, "goal", { ...state, splits: { route: "a" } })?.id).toBe("pitch");
    expect(shownVariant(SPLIT, { ...state, splits: { route: "a" } }, ["goal", "pitch"])).toBe(
      "short",
    );
  });

  it("goes nowhere through a split while the session's draws aren't known yet", () => {
    const state = { ...empty, answers: { goal: "pitching" }, path: ["goal"], splits: null };
    expect(nextNode(SPLIT, "goal", state)).toBeUndefined();
    expect(awaitsDraws(SPLIT, "goal", state)).toBe(true);
    expect(walkFrom(SPLIT, "goal", state)).toEqual([]);
    const atStart: FunnelGraph = {
      ...SPLIT,
      start: "route",
      edges: SPLIT.edges.filter((e) => e.from !== "goal"),
    };
    expect(startNode(atStart, { ...empty, splits: null })).toBeUndefined();
    expect(awaitsDraws(atStart, undefined, { ...empty, splits: null })).toBe(true);
    // Known draws, or a walk that meets no split, never wait.
    expect(awaitsDraws(SPLIT, "goal", { ...state, splits: { route: "b" } })).toBe(false);
    expect(awaitsDraws(SPLIT, "pitch", { ...state, path: ["goal", "pitch"] })).toBe(false);
  });

  it("takes the first branch when nothing was drawn (offline): it never draws by itself", () => {
    const state = { ...empty, answers: { goal: "job-interviews" }, path: ["goal"] };
    expect(nextNode(SPLIT, "goal", state)?.id).toBe("pitch");
    expect(nextNode(SPLIT, "goal", { ...state, splits: { route: "gone" } })?.id).toBe("pitch");
  });
});

describe("walkFrom (the wires reported for the funnel insights)", () => {
  it("from the start: the start hop, then through a router at the start", () => {
    const graph: FunnelGraph = {
      ...ROUTER,
      start: "route",
      edges: ROUTER.edges.filter((e) => e.from !== "goal"),
    };
    expect(walkFrom(graph, undefined, empty)).toEqual([
      { from: null, exit: null, to: "route" },
      { from: "route", exit: "else", to: "general" },
    ]);
    expect(walkFrom(ROUTER, undefined, empty)).toEqual([{ from: null, exit: null, to: "goal" }]);
  });

  it("from a screen: its exit's wire, then on through a router to the next screen", () => {
    const state = { ...empty, answers: { goal: "pitching" }, path: ["goal"] };
    expect(walkFrom(ROUTER, "goal", state)).toEqual([
      { from: "goal", exit: "next", to: "route" },
      { from: "route", exit: "pitch", to: "pitch" },
    ]);
  });

  it("through skipped screens and unions; nothing past the end", () => {
    const investor = { ...empty, answers: { pain: "interviews" }, path: ["pain"] };
    // interview → tip (skipped: not pitching) → exercise
    expect(walkFrom(BRANCHING, "interview", { ...investor, path: ["pain", "interview"] })).toEqual([
      { from: "interview", exit: "next", to: "tip" },
      { from: "tip", exit: "next", to: "exercise" },
    ]);
    expect(walkFrom(BRANCHING, "paywall", investor)).toEqual([]);
  });
});

describe("sectionProgressOf", () => {
  const screen = (section?: string) =>
    ({
      template: "statement",
      content: { heading: "H", body: "B" },
      ...(section ? { section } : {}),
    }) as const;
  // You (a, b) → Sound (c, d, e) → plan (no section).
  const graph = FunnelDefinitionV2Schema.parse({
    version: 2,
    start: "a",
    nodes: {
      a: screen("You"),
      b: screen("You"),
      c: screen("How you sound"),
      d: screen("How you sound"),
      e: screen("How you sound"),
      plan: { template: "plan_summary", content: {} },
    },
    edges: [
      { from: "a", exit: "next", to: "b" },
      { from: "b", exit: "next", to: "c" },
      { from: "c", exit: "next", to: "d" },
      { from: "d", exit: "next", to: "e" },
      { from: "e", exit: "next", to: "plan" },
    ],
  }) as FunnelGraph;
  const at = (path: string[]) => {
    const id = path.at(-1) ?? "";
    const current = nodeOf(graph, id);
    if (!current) throw new Error(id);
    return sectionProgressOf(graph, path, current, contextOf(graph, { ...empty, path }));
  };

  it("lists the sections in the order the funnel reaches them", () => {
    expect(at(["a"])?.sections).toEqual(["You", "How you sound"]);
  });

  it("fills the current section by its own screens", () => {
    expect(at(["a"])).toMatchObject({ index: 0, value: 1 / 2 });
    expect(at(["a", "b", "c"])).toMatchObject({ index: 1, value: 1 / 3 });
    expect(at(["a", "b", "c", "d", "e"])).toMatchObject({ index: 1, value: 1 });
  });

  it("is null on a screen without a section, so the plain bar is drawn", () => {
    expect(at(["a", "b", "c", "d", "e", "plan"])).toBeNull();
  });
});
