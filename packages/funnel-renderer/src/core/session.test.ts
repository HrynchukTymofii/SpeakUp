import { describe, expect, it } from "vitest";
import { BlockFunnelDefinitionSchema } from "./graph";
import { drawSplits, newSessionId, readStoredSession, splitRoll } from "./session";

const def = BlockFunnelDefinitionSchema.parse({
  version: 2,
  start: "ab",
  nodes: {
    ab: {
      template: "split",
      content: {
        branches: [
          { id: "a", label: "A", weight: 70 },
          { id: "b", label: "B", weight: 30 },
        ],
      },
    },
    one: { template: "blocks", content: { blocks: [{ type: "heading", id: "t", text: "One" }] } },
    two: { template: "blocks", content: { blocks: [{ type: "heading", id: "t", text: "Two" }] } },
  },
  edges: [
    { from: "ab", exit: "a", to: "one" },
    { from: "ab", exit: "b", to: "two" },
  ],
});

describe("drawSplits", () => {
  it("split draw is stable per session id and follows weights over 10k ids", () => {
    expect(drawSplits(def, "session-1")).toEqual(drawSplits(def, "session-1"));
    let a = 0;
    const runs = 10_000;
    for (let i = 0; i < runs; i++) if (drawSplits(def, `session-${i}`).ab === "a") a++;
    expect(a / runs).toBeGreaterThan(0.68);
    expect(a / runs).toBeLessThan(0.72);
  });

  it("rolls 0–99, differently for each split of a session", () => {
    const rolls = new Set<number>();
    for (let i = 0; i < 200; i++) {
      const roll = splitRoll("session-1", `split-${i}`);
      expect(roll).toBeGreaterThanOrEqual(0);
      expect(roll).toBeLessThan(100);
      expect(Number.isInteger(roll)).toBe(true);
      rolls.add(roll);
    }
    expect(rolls.size).toBeGreaterThan(50);
  });

  it("takes an override that names a branch of the split, and ignores any other", () => {
    expect(drawSplits(def, "s", { ab: "b" }).ab).toBe("b");
    expect(drawSplits(def, "s", { ab: "b" }).ab).toBe("b");
    expect(drawSplits(def, "s", { ab: "nope" })).toEqual(drawSplits(def, "s"));
    expect(drawSplits(def, "s", { one: "a" })).toEqual(drawSplits(def, "s"));
  });
});

describe("sessions", () => {
  it("makes a new id each time", () => {
    expect(newSessionId()).not.toBe(newSessionId());
    expect(newSessionId()).toMatch(/^[0-9a-f-]{36}$/);
  });

  it("reads back a stored session, and nothing from anything else", () => {
    const stored = { sessionId: newSessionId(), answers: { kind: "intro" }, path: ["one"] };
    expect(readStoredSession(JSON.stringify(stored))).toEqual({ ...stored, pressed: {} });
    expect(readStoredSession("not json")).toBeUndefined();
    expect(readStoredSession(null)).toBeUndefined();
    expect(readStoredSession(JSON.stringify({ ...stored, path: ["Bad Id"] }))).toBeUndefined();
    expect(readStoredSession(JSON.stringify({ ...stored, answers: { k: { x: 1 } } }))).toBe(
      undefined,
    );
  });
});
