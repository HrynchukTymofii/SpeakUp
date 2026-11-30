import { describe, expect, it } from "vitest";
import {
  FunnelDefinitionV2Schema,
  graphRuleIssues,
  type FunnelDefinitionV2,
} from "./funnel-graph.js";
import { routerExit } from "./funnel-routing.js";
import {
  ELSE_EXIT,
  FunnelNodeSchema,
  isScreenNode,
  nodeExits,
  type FunnelNodeDef,
  type FunnelRouterNodeDef,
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
