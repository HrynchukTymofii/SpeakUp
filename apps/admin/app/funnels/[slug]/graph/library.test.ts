import {
  FunnelDraftDefinitionV2Schema,
  funnelQuestions,
  isScreenNode,
  type AdminScreen,
  type FunnelScreenNodeDef,
} from "@speakup/shared";
import { describe, expect, it } from "vitest";
import { blockFunnel } from "./block-test-funnel";
import { testFunnel } from "./graph-test-funnel";
import { copyScreen, filterScreens, screenKey, screenName } from "./library";
import { nodeTitle } from "./templates";

const keys = (node: FunnelScreenNodeDef) =>
  funnelQuestions({ version: 2, start: "x", nodes: { x: node }, edges: [] }).map(
    (q) => q.question.key,
  );

function node(id: string): FunnelScreenNodeDef {
  const found = testFunnel().nodes[id];
  if (!found || !isScreenNode(found)) throw new Error(id);
  return found;
}

describe("copyScreen", () => {
  it("gives the copy's questions keys the funnel doesn't ask yet", () => {
    const def = testFunnel();
    const copy = copyScreen(def, node("goal"));
    expect(keys(copy)).toEqual(["goal-2"]);
    // The answer still fills the same app field.
    expect(copy.template === "single_choice" && copy.content.question.savesTo).toEqual({
      field: "goal",
    });
    const plan = copyScreen(def, node("plan"));
    expect(keys(plan).every((key) => !keys(node("plan")).includes(key))).toBe(true);
  });

  it("keeps keys a funnel doesn't use, the content, variations and name", () => {
    const empty = { version: 2 as const, start: "", nodes: {}, edges: [] };
    const intro = { ...node("intro"), name: "Intro" };
    expect(copyScreen(empty, intro)).toEqual(intro);
    expect(keys(copyScreen(empty, node("goal")))).toEqual(["goal"]);
  });

  it("drops where the screen was drawn and the group it was in", () => {
    const placed = { ...node("intro"), position: { x: 5, y: 5 }, group: "g" };
    const copy = copyScreen(testFunnel(), placed);
    expect(copy).not.toHaveProperty("position");
    expect(copy).not.toHaveProperty("group");
  });

  it("makes a copy that saves in the funnel it's added to", () => {
    const def = testFunnel();
    for (const id of ["goal", "where", "plan"]) {
      const next = { ...def, nodes: { ...def.nodes, copy: copyScreen(def, node(id)) } };
      expect(FunnelDraftDefinitionV2Schema.safeParse(next).success).toBe(true);
    }
  });
});

const entry = (slug: string, nodeId: string, starred = false): AdminScreen => ({
  funnel: { slug, name: slug === "main" ? "Main funnel" : "Spring sale" },
  nodeId,
  node: node(nodeId),
  starred,
});

describe("copyScreen of a block screen", () => {
  it("asks its questions under keys the funnel doesn't ask yet", () => {
    const def = blockFunnel();
    const kind = def.nodes.kind;
    if (kind?.template !== "blocks") throw new Error("kind");
    const copy = copyScreen(def, kind);
    expect(keys(copy)).toEqual(["kind-2"]);
    // The original is untouched.
    expect(keys(kind)).toEqual(["kind"]);
  });
});

describe("filterScreens", () => {
  const screens = [
    entry("main", "goal"),
    entry("main", "intro", true),
    entry("spring", "where"),
    { ...entry("spring", "plan"), node: { ...node("plan"), name: "Plan builder" } },
  ];
  const found = (query: string, options: { template?: string; starred?: boolean } = {}) =>
    filterScreens(screens, {
      query,
      template: options.template ?? "",
      starred: !!options.starred,
    }).map(screenKey);

  it("puts starred screens first, then by name", () => {
    expect(found("")).toEqual(["main/intro", "spring/plan", "main/goal", "spring/where"]);
  });

  it("finds by name or heading, and by funnel, whatever the case", () => {
    expect(found("PLAN")).toEqual(["spring/plan"]);
    expect(found("goal")).toEqual(["main/goal"]);
    expect(found("spring")).toEqual(["spring/plan", "spring/where"]);
    expect(found("  ")).toHaveLength(4);
  });

  it("finds a screen by the label the API gave it", () => {
    const labelled = [{ ...entry("main", "goal"), label: "Pick a lane" }];
    const options = { query: "lane", template: "", starred: false };
    expect(filterScreens(labelled, options).map(screenKey)).toEqual(["main/goal"]);
    expect(screenName(labelled[0] as AdminScreen)).toBe("Pick a lane");
    expect(screenName(entry("main", "goal"))).toBe("What's your goal?");
  });

  it("filters by template and to starred screens", () => {
    expect(found("", { template: "multi_choice" })).toEqual(["spring/where"]);
    expect(found("", { starred: true })).toEqual(["main/intro"]);
  });
});

describe("a screen's name", () => {
  it("is its own name when it has one, else its heading", () => {
    expect(nodeTitle({ ...node("intro"), name: "Intro, short" })).toBe("Intro, short");
    expect(nodeTitle(node("intro"))).toBe("Let's start");
  });
});
