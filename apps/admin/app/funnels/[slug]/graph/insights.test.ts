import type { FunnelInsightsResponse } from "@speakup/shared";
import { describe, expect, it } from "vitest";
import { branchResult, edgeStats, nodeStats, percent } from "./insights";

const INSIGHTS: FunnelInsightsResponse = {
  days: 30,
  since: "2026-10-31T00:00:00.000Z",
  sessions: 10,
  nodes: { goal: { sessions: 10 }, test: { sessions: 8 }, a: { sessions: 5 }, b: { sessions: 4 } },
  edges: [
    { from: null, exit: null, to: "goal", sessions: 10 },
    { from: "goal", exit: "next", to: "test", sessions: 8 },
    { from: "test", exit: "a", to: "a", sessions: 5 },
    // One visitor went back and took the other branch too.
    { from: "test", exit: "b", to: "b", sessions: 4 },
  ],
  splits: { test: { a: { visitors: 5, signups: 3, purchases: 1 } } },
};

describe("insights overlay numbers", () => {
  it("writes shares as whole percents, and a dash with nothing to divide by", () => {
    expect(percent(1, 3)).toBe("33%");
    expect(percent(0, 0)).toBe("—");
  });

  it("a node's sessions and the share that took none of its wires", () => {
    expect(nodeStats(INSIGHTS, "goal")).toEqual({ sessions: 10, dropOff: "20%" });
    // 5 + 4 wires from 8 visitors: going back doesn't make the drop-off negative.
    expect(nodeStats(INSIGHTS, "test")).toEqual({ sessions: 8, dropOff: "0%" });
    // No wire out: the end, not a drop.
    expect(nodeStats(INSIGHTS, "a")).toEqual({ sessions: 5, dropOff: null });
    expect(nodeStats(INSIGHTS, "nobody")).toEqual({ sessions: 0, dropOff: null });
  });

  it("a wire's sessions and their share of the node it leaves", () => {
    expect(edgeStats(INSIGHTS, "goal", "next")).toEqual({ sessions: 8, share: "80%" });
    expect(edgeStats(INSIGHTS, "test", "b")).toEqual({ sessions: 4, share: "50%" });
    expect(edgeStats(INSIGHTS, "test", "c")).toEqual({ sessions: 0, share: "0%" });
  });

  it("a split branch's results, zeros before anyone went that way", () => {
    expect(branchResult(INSIGHTS, "test", "a")).toEqual({ visitors: 5, signups: 3, purchases: 1 });
    expect(branchResult(INSIGHTS, "test", "b")).toEqual({ visitors: 0, signups: 0, purchases: 0 });
  });
});
