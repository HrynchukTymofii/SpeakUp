import { describe, expect, it } from "vitest";
import { SCREEN, SECTIONS } from "./content";
import { nextId } from "./logic";
import { restorable } from "./state";

const off = { voiceCheck: false };

describe("v1 flow", () => {
  it("goes from age straight to the goal question (no social-proof screen)", () => {
    expect(Object.keys(SCREEN)).not.toContain("proof");
    expect(nextId("age", {}, off)).toBe("goal");
  });

  it("names the first chapter Profile", () => {
    expect(SECTIONS[1]).toBe("Profile");
  });
});

describe("restorable", () => {
  const saved = { cur: "goal", hist: ["hero", "age"] } as const;

  it("keeps saved progress whose screens all still exist", () => {
    expect(restorable(saved)).toBe(true);
  });

  it("drops saved progress on, or passing through, a screen that was removed", () => {
    expect(restorable({ cur: "proof", hist: ["hero", "age"] })).toBe(false);
    expect(restorable({ cur: "goal", hist: ["hero", "age", "proof"] })).toBe(false);
  });
});
