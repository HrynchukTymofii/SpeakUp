import { describe, expect, it } from "vitest";
import { FunnelDefinitionV2Schema } from "./funnel-graph.js";
import { QUIZ_SCREEN_IDS } from "./funnel-quiz-screens.js";
import { UNMUTED_QUIZ_DEFINITION } from "./funnel-unmuted-quiz.js";

describe("the Unmuted quiz funnel", () => {
  it("is a valid draft", () => {
    const parsed = FunnelDefinitionV2Schema.safeParse(UNMUTED_QUIZ_DEFINITION);
    expect(
      parsed.success ? [] : parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`),
    ).toEqual([]);
  });

  it("chains every quiz screen once, in the quiz's order", () => {
    const screens: string[] = [];
    let at: string | undefined = UNMUTED_QUIZ_DEFINITION.start;
    while (at) {
      const node = UNMUTED_QUIZ_DEFINITION.nodes[at];
      screens.push((node?.content as { screen: string }).screen);
      at = UNMUTED_QUIZ_DEFINITION.edges.find((e) => e.from === at)?.to;
    }
    expect(screens).toEqual([...QUIZ_SCREEN_IDS]);
  });
});

describe("docs/funnels/unmuted-quiz.json", () => {
  it("is this funnel, to paste into the editor's JSON edit on any environment", async () => {
    const { readFile } = await import("node:fs/promises");
    const file = new URL("../../../docs/funnels/unmuted-quiz.json", import.meta.url);
    expect(JSON.parse(await readFile(file, "utf8"))).toEqual(
      JSON.parse(JSON.stringify(UNMUTED_QUIZ_DEFINITION)),
    );
  });
});
