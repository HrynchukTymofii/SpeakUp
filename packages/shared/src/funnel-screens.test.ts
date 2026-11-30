import { describe, expect, it } from "vitest";
import { DEFAULT_FUNNEL_DEFINITION } from "./funnel-default.js";
import type { FunnelStepDef } from "./funnel-definition.js";
import { toV2, type FunnelDefinitionV2 } from "./funnel-graph.js";
import {
  EditableFunnelDefinitionSchema,
  FUNNEL_SCREEN_LIBRARY,
  funnelFlowIssues,
  missingScreens,
  PublishableFunnelDefinitionSchema,
} from "./funnel-screens.js";

const screen = (id: string) => {
  const found = FUNNEL_SCREEN_LIBRARY.find((s) => s.id === id);
  if (!found) throw new Error(`no screen ${id}`);
  return found;
};
const order = (...ids: string[]): FunnelStepDef[] => ids.map(screen);
const list = (...ids: string[]) => ({ version: 1 as const, steps: order(...ids) });

const system = (template: "recording" | "auth_gate" | "paywall") =>
  ({ template, content: {} }) as const;

/**
 * `pain` routes by answer: "investors" goes through the recording, sign-up and the paywall;
 * "interviews" skips straight to an end screen, `done` (or, with "exercise", joins the first path).
 */
function forked(interviews: "done" | "exercise" = "done"): FunnelDefinitionV2 {
  const done = {
    template: "statement",
    content: { heading: "Thanks", body: "That's all." },
  } as const;
  return {
    version: 2,
    start: "pain",
    nodes: {
      pain: {
        template: "single_choice",
        content: {
          heading: "Pick one",
          question: { key: "pain" },
          routeByAnswer: true,
          options: [
            { id: "investors", value: "investors", label: "Investors" },
            { id: "interviews", value: "interviews", label: "Interviews" },
          ],
        },
      },
      exercise: system("recording"),
      auth: system("auth_gate"),
      paywall: system("paywall"),
      ...(interviews === "done" ? { done } : {}),
    },
    edges: [
      { from: "pain", exit: "investors", to: "exercise" },
      { from: "pain", exit: "interviews", to: interviews },
      { from: "exercise", exit: "next", to: "auth" },
      { from: "auth", exit: "next", to: "paywall" },
    ],
  };
}

const EMPTY_GRAPH: FunnelDefinitionV2 = { version: 2, start: "", nodes: {}, edges: [] };

describe("FUNNEL_SCREEN_LIBRARY", () => {
  it("has unique ids, so a screen can be added to a funnel at most once", () => {
    const ids = FUNNEL_SCREEN_LIBRARY.map((s) => s.id);
    expect(new Set(ids).size).toBe(ids.length);
  });
});

describe("funnelFlowIssues", () => {
  it("accepts the default funnel and a short one without the live screens", () => {
    expect(funnelFlowIssues(DEFAULT_FUNNEL_DEFINITION.steps)).toEqual([]);
    expect(funnelFlowIssues(order("goal", "reflection-1", "time"))).toEqual([]);
  });

  it("needs a recording before sign-up and results", () => {
    expect(funnelFlowIssues(order("goal", "auth", "results", "exercise"))).toEqual([
      { index: 1, message: expect.stringContaining("recording screen") },
      { index: 2, message: expect.stringContaining("recording screen") },
    ]);
  });

  it("needs sign-up before the paywall, and the paywall last", () => {
    expect(funnelFlowIssues(order("exercise", "paywall", "auth"))).toEqual([
      { index: 1, message: expect.stringContaining("sign-up screen") },
      { index: 1, message: expect.stringContaining("last screen") },
    ]);
  });
});

describe("EditableFunnelDefinitionSchema", () => {
  it("reports flow problems on the screen's path, next to schema problems", () => {
    const result = EditableFunnelDefinitionSchema.safeParse({
      version: 1,
      steps: order("results", "goal"),
    });
    expect(result.error?.issues.map((i) => i.path)).toEqual([["steps", 0]]);
  });

  it("accepts the default funnel", () => {
    expect(EditableFunnelDefinitionSchema.safeParse(DEFAULT_FUNNEL_DEFINITION).success).toBe(true);
  });
});

describe("EditableFunnelDefinitionSchema on drafts", () => {
  it("accepts an empty draft, so a new funnel can be saved before it has screens", () => {
    expect(EditableFunnelDefinitionSchema.safeParse({ version: 1, steps: [] }).success).toBe(true);
  });
});

describe("missingScreens", () => {
  it("requires a sign-up screen and suggests a paywall", () => {
    expect(missingScreens(list("goal", "exercise"))).toEqual([
      { type: "auth_gate", required: true, message: expect.stringContaining("sign-up"), paths: [] },
      { type: "paywall", required: false, message: expect.stringContaining("paywall"), paths: [] },
    ]);
    expect(missingScreens(list())).toHaveLength(2);
    expect(missingScreens(EMPTY_GRAPH)).toHaveLength(2);
  });

  it("finds nothing missing in the default funnel, as a list or a graph", () => {
    expect(missingScreens(DEFAULT_FUNNEL_DEFINITION)).toEqual([]);
    expect(missingScreens(toV2(DEFAULT_FUNNEL_DEFINITION))).toEqual([]);
    expect(missingScreens(forked("exercise"))).toEqual([]);
  });

  it("checks every path: names the paths that miss a screen the funnel has elsewhere", () => {
    expect(missingScreens(forked())).toEqual([
      {
        type: "auth_gate",
        required: true,
        message: expect.stringContaining("sign-up"),
        paths: [["pain", "done"]],
      },
      {
        type: "paywall",
        required: false,
        message: expect.stringContaining("paywall"),
        paths: [["pain", "done"]],
      },
    ]);
  });

  it("ends a path at an exit that isn't connected yet, and survives a loop", () => {
    const def = forked("exercise");
    const open = { ...def, edges: def.edges.filter((edge) => edge.exit !== "interviews") };
    expect(missingScreens(open).map(({ paths }) => paths)).toEqual([[["pain"]], [["pain"]]]);
    const loop = { ...open, edges: [...open.edges, { from: "auth", exit: "next", to: "pain" }] };
    expect(() => missingScreens(loop)).not.toThrow();
  });
});

describe("PublishableFunnelDefinitionSchema", () => {
  const publishable = (...ids: string[]) =>
    PublishableFunnelDefinitionSchema.safeParse({ version: 1, steps: order(...ids) });

  it("refuses an empty funnel and one without a sign-up screen", () => {
    expect(PublishableFunnelDefinitionSchema.safeParse({ version: 1, steps: [] }).success).toBe(
      false,
    );
    const result = publishable("goal", "exercise");
    expect(result.error?.issues.map((i) => i.message)).toEqual([
      expect.stringContaining("sign-up"),
    ]);
  });

  it("accepts a funnel without a paywall, and the default funnel", () => {
    expect(publishable("exercise", "auth").success).toBe(true);
    expect(PublishableFunnelDefinitionSchema.safeParse(DEFAULT_FUNNEL_DEFINITION).success).toBe(
      true,
    );
  });

  it("still refuses a broken order", () => {
    expect(publishable("auth", "exercise").success).toBe(false);
  });

  it("takes a graph: refuses it empty or with a path that skips sign-up", () => {
    expect(PublishableFunnelDefinitionSchema.safeParse(EMPTY_GRAPH).success).toBe(false);
    const result = PublishableFunnelDefinitionSchema.safeParse(forked());
    expect(result.error?.issues).toEqual([
      expect.objectContaining({ path: ["nodes"], message: expect.stringContaining("sign-up") }),
    ]);
    expect(PublishableFunnelDefinitionSchema.safeParse(forked("exercise")).success).toBe(true);
  });
});

describe("EditableFunnelDefinitionSchema on graphs", () => {
  it("accepts an empty graph and a graph that isn't publishable yet", () => {
    expect(EditableFunnelDefinitionSchema.safeParse(EMPTY_GRAPH).success).toBe(true);
    expect(EditableFunnelDefinitionSchema.safeParse(forked()).success).toBe(true);
  });

  it("saves a graph that breaks the graph rules, which publishing then refuses", () => {
    const def = forked();
    // Sign-up reached on one path without the recording before it (an order rule), and a screen
    // nothing leads to.
    const broken = {
      ...def,
      nodes: {
        ...def.nodes,
        stray: { template: "statement", content: { heading: "Hi", body: "B" } },
      },
      edges: [...def.edges, { from: "done", exit: "next", to: "auth" }],
    };
    expect(EditableFunnelDefinitionSchema.safeParse(broken).success).toBe(true);
    const result = PublishableFunnelDefinitionSchema.safeParse(broken);
    expect(result.error?.issues.map((i) => i.path)).toEqual(
      expect.arrayContaining([
        ["nodes", "auth"],
        ["nodes", "stray"],
      ]),
    );
  });

  it("refuses a graph with screens but no start", () => {
    expect(EditableFunnelDefinitionSchema.safeParse({ ...forked(), start: "" }).success).toBe(
      false,
    );
  });
});

describe("the email gate stands in for sign-up", () => {
  const graph = (gate: string): FunnelDefinitionV2 =>
    ({
      version: 2,
      start: "q",
      nodes: {
        q: {
          template: "single_choice",
          content: {
            heading: "Q",
            question: { key: "q" },
            options: [{ id: "a", value: "a", label: "A" }],
          },
        },
        gate: { template: gate, content: {} },
        paywall: { template: "paywall", content: {} },
      },
      edges: [
        { from: "q", exit: "next", to: "gate" },
        { from: "gate", exit: "next", to: "paywall" },
      ],
    }) as unknown as FunnelDefinitionV2;

  it("an email gate before the paywall can be published", () => {
    expect(missingScreens(graph("email_gate"))).toEqual([]);
    expect(PublishableFunnelDefinitionSchema.safeParse(graph("email_gate")).success).toBe(true);
  });
});
