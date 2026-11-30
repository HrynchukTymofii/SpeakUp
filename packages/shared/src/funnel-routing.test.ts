import { describe, expect, it } from "vitest";
import {
  FunnelDefinitionV2Schema,
  graphRuleIssues,
  type FunnelDefinitionV2,
} from "./funnel-graph.js";
import {
  assignSplits,
  graphHops,
  pickSplitBranch,
  routerExit,
  splitExit,
} from "./funnel-routing.js";
import { SessionSplitsSchema, UpdateFunnelSessionBodySchema } from "./funnel.js";
import {
  ELSE_EXIT,
  FunnelNodeSchema,
  isScreenNode,
  nodeExits,
  type FunnelNodeDef,
  type FunnelRouterNodeDef,
  type FunnelSplitNodeDef,
} from "./funnel-templates.js";

const router = (
  rules: FunnelRouterNodeDef["content"]["rules"] = [
    { id: "pitching", when: { answer: "goal", op: "equals", value: "pitching" } },
  ],
): FunnelRouterNodeDef => ({ template: "router", content: { rules } });

const goal = (): FunnelNodeDef => ({
  template: "single_choice",
  content: {
    heading: "Your goal?",
    question: { key: "goal", savesTo: { field: "goal" } },
    options: [
      { id: "pitching", value: "pitching", label: "Pitching" },
      { id: "job-interviews", value: "job-interviews", label: "Interviews" },
    ],
  },
});
const statement = (heading: string): FunnelNodeDef => ({
  template: "statement",
  content: { heading, body: "Body" },
});
const system = (template: "recording" | "auth_gate" | "paywall"): FunnelNodeDef =>
  ({ template, content: {} }) as FunnelNodeDef;

/** goal → route → (pitch | other) → recording → auth → paywall. */
const routed = (): FunnelDefinitionV2 => ({
  version: 2,
  start: "goal",
  nodes: {
    goal: goal(),
    route: router(),
    pitch: statement("Pitches"),
    other: statement("Everything else"),
    rec: system("recording"),
    auth: system("auth_gate"),
    paywall: system("paywall"),
  },
  edges: [
    { from: "goal", exit: "next", to: "route" },
    { from: "route", exit: "pitching", to: "pitch" },
    { from: "route", exit: ELSE_EXIT, to: "other" },
    { from: "pitch", exit: "next", to: "rec" },
    { from: "other", exit: "next", to: "rec" },
    { from: "rec", exit: "next", to: "auth" },
    { from: "auth", exit: "next", to: "paywall" },
  ],
});

const messages = (def: FunnelDefinitionV2) => graphRuleIssues(def).map((i) => i.message);

describe("router node", () => {
  it("has one exit per rule, then else, and isn't a screen", () => {
    const node = router([
      { id: "a", when: { answer: "goal", op: "answered" } },
      { id: "b", when: { answer: "time", op: "notAnswered" }, label: "No time yet" },
    ]);
    expect(FunnelNodeSchema.parse(node)).toEqual(node);
    expect(nodeExits(node)).toEqual(["a", "b", ELSE_EXIT]);
    expect(isScreenNode(node)).toBe(false);
    expect(isScreenNode(goal())).toBe(true);
  });

  it("needs 1–8 rules with unique ids, none called else", () => {
    const when = { answer: "goal", op: "answered" } as const;
    const ok = (rules: unknown[]) =>
      FunnelNodeSchema.safeParse({ template: "router", content: { rules } }).success;
    expect(ok([])).toBe(false);
    expect(ok(Array.from({ length: 9 }, (_, i) => ({ id: `r${i}`, when })))).toBe(false);
    expect(ok(Array.from({ length: 8 }, (_, i) => ({ id: `r${i}`, when })))).toBe(true);
    expect(
      ok([
        { id: "a", when },
        { id: "a", when },
      ]),
    ).toBe(false);
    expect(ok([{ id: ELSE_EXIT, when }])).toBe(false);
    expect(ok([{ id: "Not An Id", when }])).toBe(false);
    // No screen fields on a router.
    expect(
      FunnelNodeSchema.safeParse({ ...router(), showIf: when }).success ||
        FunnelNodeSchema.safeParse({ ...router(), variants: [] }).success,
    ).toBe(false);
  });

  it("takes the first rule that matches, else else", () => {
    const node = router([
      { id: "pitch", when: { answer: "goal", op: "equals", value: "pitching" } },
      { id: "any", when: { answer: "goal", op: "answered" } },
    ]);
    expect(routerExit(node, { goal: "pitching" })).toBe("pitch");
    expect(routerExit(node, { goal: "job-interviews" })).toBe("any");
    expect(routerExit(node, {})).toBe(ELSE_EXIT);
  });

  it("is accepted in a published graph, also chained to another router", () => {
    expect(FunnelDefinitionV2Schema.safeParse(routed()).success).toBe(true);
    const def = routed();
    def.nodes.again = router([
      { id: "pitching", when: { answer: "goal", op: "equals", value: "pitching" } },
    ]);
    def.edges = def.edges.map((e) =>
      e.from === "route" && e.exit === "else" ? { ...e, to: "again" } : e,
    );
    def.edges.push(
      { from: "again", exit: "pitching", to: "pitch" },
      { from: "again", exit: ELSE_EXIT, to: "other" },
    );
    expect(messages(def)).toEqual([]);
  });

  it("only reads app fields saved on every path before it", () => {
    const def = routed();
    def.start = "route";
    def.edges = def.edges.filter((e) => e.from !== "goal");
    def.nodes.other = goal(); // goal is asked, but only after the router
    delete def.nodes.goal;
    expect(messages(def)).toContain('"goal" isn\'t saved on every path before this router');
  });

  it("needs every exit wired, even when none is", () => {
    // "other" also follows "pitch", so it stays reachable: only the router is reported.
    const one = routed();
    one.edges = one.edges.filter((e) => !(e.from === "route" && e.exit === ELSE_EXIT));
    expect(messages(one)).toContain('Exit "else" goes nowhere');
    const none = routed();
    none.edges = none.edges.filter((e) => e.from !== "route");
    expect(messages(none)).toEqual(
      expect.arrayContaining(['Exit "pitching" goes nowhere', 'Exit "else" goes nowhere']),
    );
  });

  it("must be reachable, and can't sit on a loop", () => {
    const def = routed();
    def.nodes.lost = router();
    def.edges.push(
      { from: "lost", exit: "pitching", to: "pitch" },
      { from: "lost", exit: "else", to: "other" },
    );
    expect(messages(def)).toContain("Can't be reached from the start");

    const loop = routed();
    loop.nodes.back = router();
    loop.edges = loop.edges.map((e) =>
      e.from === "route" && e.exit === "else" ? { ...e, to: "back" } : e,
    );
    loop.edges.push(
      { from: "back", exit: "pitching", to: "route" },
      { from: "back", exit: "else", to: "other" },
    );
    expect(messages(loop)).toEqual(["The screens form a loop: a funnel only goes forward"]);
  });
});

const split = (
  branches: FunnelSplitNodeDef["content"]["branches"] = [
    { id: "a", label: "Weekly", weight: 50 },
    { id: "b", label: "Monthly", weight: 50 },
  ],
): FunnelSplitNodeDef => ({ template: "split", content: { branches } });

/** goal → test (split) → (pitch | other) → recording → auth → paywall. */
const tested = (): FunnelDefinitionV2 => {
  const def = routed();
  def.nodes.test = split();
  delete def.nodes.route;
  def.edges = def.edges
    .filter((e) => e.from !== "route")
    .map((e) => (e.to === "route" ? { ...e, to: "test" } : e));
  def.edges.push(
    { from: "test", exit: "a", to: "pitch" },
    { from: "test", exit: "b", to: "other" },
  );
  return def;
};

describe("split node", () => {
  it("has one exit per branch and isn't a screen", () => {
    expect(FunnelNodeSchema.parse(split())).toEqual(split());
    expect(nodeExits(split())).toEqual(["a", "b"]);
    expect(isScreenNode(split())).toBe(false);
  });

  it("needs 2–4 branches, unique ids, whole weights from 0 to 100 that add up to 100", () => {
    const ok = (branches: unknown[]) =>
      FunnelNodeSchema.safeParse({ template: "split", content: { branches } }).success;
    const b = (id: string, weight: number) => ({ id, label: id.toUpperCase(), weight });
    expect(ok([b("a", 100)])).toBe(false);
    expect(ok([b("a", 25), b("b", 25), b("c", 25), b("d", 25)])).toBe(true);
    expect(ok([b("a", 20), b("b", 20), b("c", 20), b("d", 20), b("e", 20)])).toBe(false);
    expect(ok([b("a", 50), b("b", 40)])).toBe(false);
    expect(ok([b("a", 100), b("b", 0)])).toBe(true);
    expect(ok([b("a", 50.5), b("b", 49.5)])).toBe(false);
    expect(ok([b("a", 50), b("a", 50)])).toBe(false);
    expect(ok([{ id: "a", label: "", weight: 50 }, b("b", 50)])).toBe(false);
  });

  it("picks a branch by weight from a roll of 0–99; a branch weighted 0 never", () => {
    const node = split([
      { id: "a", label: "A", weight: 20 },
      { id: "off", label: "Paused", weight: 0 },
      { id: "b", label: "B", weight: 80 },
    ]);
    expect(pickSplitBranch(node, 0)).toBe("a");
    expect(pickSplitBranch(node, 19)).toBe("a");
    expect(pickSplitBranch(node, 20)).toBe("b");
    expect(pickSplitBranch(node, 99)).toBe("b");
  });

  it("follows the session's assignment, else (offline, an old session) the first branch", () => {
    expect(splitExit(split(), "test", { test: "b" })).toBe("b");
    expect(splitExit(split(), "test", { test: "gone" })).toBe("a");
    expect(splitExit(split(), "test", {})).toBe("a");
  });

  it("assigns every split of a graph once, keeping assignments that still fit", () => {
    const def = tested();
    def.nodes.second = split([
      { id: "x", label: "X", weight: 10 },
      { id: "y", label: "Y", weight: 90 },
    ]);
    const rolls = [99, 5];
    const roll = () => rolls.shift() ?? 0;
    expect(assignSplits(def, {}, roll)).toEqual({ test: "b", second: "x" });
    // Kept as they are; a stale or unknown entry is dropped or replaced.
    expect(assignSplits(def, { test: "a", second: "x" }, () => 99)).toEqual({
      test: "a",
      second: "x",
    });
    expect(assignSplits(def, { test: "zzz", gone: "a" }, () => 0)).toEqual({
      test: "a",
      second: "x",
    });
  });

  it("reads stored assignments leniently: anything that isn't one is left out", () => {
    expect(SessionSplitsSchema.parse({ test: "a" })).toEqual({ test: "a" });
    expect(SessionSplitsSchema.safeParse({ test: 1 }).success).toBe(false);
  });

  it("is accepted in a published graph when every branch is wired", () => {
    expect(messages(tested())).toEqual([]);
    const def = tested();
    def.edges = def.edges.filter((e) => !(e.from === "test" && e.exit === "b"));
    expect(messages(def)).toContain('Exit "b" goes nowhere');
  });
});

describe("hops", () => {
  it("keeps only the start into the start node and real wires of the graph", () => {
    const def = tested();
    const start = { from: null, exit: null, to: "goal" };
    const wire = { from: "test", exit: "a", to: "pitch" };
    expect(
      graphHops(def, [
        start,
        wire,
        { from: null, exit: null, to: "pitch" },
        { from: "test", exit: null, to: "pitch" },
        { from: "test", exit: "b", to: "pitch" },
      ]),
    ).toEqual([start, wire]);
  });

  it("are optional in the session PATCH (older builds), at most 20, ids only", () => {
    const hop = { from: "a", exit: "next", to: "b" };
    const body = (hops?: unknown) => UpdateFunnelSessionBodySchema.safeParse({ answers: {}, hops });
    expect(body().success).toBe(true);
    expect(body(Array.from({ length: 20 }, () => hop)).success).toBe(true);
    expect(body(Array.from({ length: 21 }, () => hop)).success).toBe(false);
    expect(body([{ ...hop, to: "<script>" }]).success).toBe(false);
    expect(body([{ ...hop, extra: 1 }]).success).toBe(false);
  });
});
