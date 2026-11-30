import { describe, expect, it } from "vitest";
import { missingScreens, PublishableFunnelDefinitionSchema } from "./funnel-screens.js";
import { UNMUTED_DEFINITION } from "./funnel-unmuted.js";

describe("the Unmuted v1 funnel", () => {
  it("can be published as it is", () => {
    const parsed = PublishableFunnelDefinitionSchema.safeParse(UNMUTED_DEFINITION);
    expect(
      parsed.success ? [] : parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`),
    ).toEqual([]);
  });

  it("reaches the email gate and the paywall on every path", () => {
    expect(missingScreens(UNMUTED_DEFINITION)).toEqual([]);
  });

  it("runs in four labelled sections", () => {
    const sections = new Set(
      Object.values(UNMUTED_DEFINITION.nodes).flatMap((node) =>
        "section" in node && node.section ? [node.section] : [],
      ),
    );
    expect([...sections]).toEqual(["You", "How you sound", "What it costs", "Your plan"]);
  });
});

describe("docs/funnels/unmuted-v1.json", () => {
  it("is this funnel, to paste into the editor's JSON edit on any environment", async () => {
    const { readFile } = await import("node:fs/promises");
    const file = new URL("../../../docs/funnels/unmuted-v1.json", import.meta.url);
    expect(JSON.parse(await readFile(file, "utf8"))).toEqual(
      JSON.parse(JSON.stringify(UNMUTED_DEFINITION)),
    );
  });
});
