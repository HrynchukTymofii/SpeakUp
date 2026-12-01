import { describe, expect, it } from "vitest";
import { SCREEN, SECTIONS } from "./content";
import { nextId } from "./logic";
import type { ScreenId } from "./types";
import { restorable } from "./state";

const off = { voiceCheck: false };

describe("v1 flow", () => {
  it("has no social-proof screen", () => {
    expect(Object.keys(SCREEN)).not.toContain("proof");
  });

  it("runs age → weak spots → goal → science → personality → its reflection → leaders", () => {
    const path = ["age", "weak", "goal", "science", "personality", "personality_fit", "leaders"];
    for (let i = 0; i < path.length - 1; i++)
      expect(nextId(path[i] as ScreenId, {}, off)).toBe(path[i + 1]);
  });

  it("asks extrovert, introvert or both", () => {
    expect(SCREEN.personality.opts!.map((o) => o.v)).toEqual(["extrovert", "introvert", "both"]);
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
