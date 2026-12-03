import { describe, expect, it } from "vitest";
import { ORDER } from "./content";
import {
  archetype,
  commitDates,
  daysLeft,
  momentDate,
  nextId,
  planBlocks,
  planEnd,
  quietPerYear,
  sectionFill,
  showsLogo,
  signals,
  SIGNS_MAX,
  toggle,
} from "./logic";
import type { Answers } from "./types";

const off = { voiceCheck: false };
const on = { voiceCheck: true };
// Noon, so day maths never crosses a DST edge in the test.
const NOW = new Date(2026, 11, 1, 12);

describe("path", () => {
  it("starts at the hero and ends at the paywall", () => {
    expect(ORDER[0]).toBe("hero");
    expect(ORDER[ORDER.length - 1]).toBe("paywall");
    expect(nextId("paywall", {}, off)).toBeNull();
  });

  it("hides the cost screen when the visitor never stays quiet", () => {
    expect(nextId("quiet", { quiet_count: "never" }, off)).toBe("quiet_never");
    expect(nextId("quiet", { quiet_count: "4-10" }, off)).toBe("quiet_cost");
  });

  it("never shows the voice check: it's out of the funnel, even in variant B", () => {
    expect(nextId("predict", {}, off)).toBe("loader");
    expect(nextId("predict", {}, on)).toBe("loader");
  });

  it("fills each section from its first to its last visible screen", () => {
    expect(sectionFill("hero", {}, off)).toBe(0);
    expect(sectionFill("personality_fit", {}, off)).toBe(1);
    expect(sectionFill("q_write", {}, off)).toBe(0);
  });
});

describe("what it costs", () => {
  it("turns the monthly answer into a yearly count", () => {
    expect(quietPerYear({ quiet_count: "never" })).toBe(0);
    expect(quietPerYear({ quiet_count: "1-3" })).toBe(24);
    expect(quietPerYear({ quiet_count: "4-10" })).toBe(84);
    expect(quietPerYear({ quiet_count: "lots" })).toBe(144);
  });
});

describe("dates", () => {
  it("has no moment date without a big moment", () => {
    expect(momentDate({ big_moment: "none", moment_date: "2026-12-20" }, NOW)).toBeNull();
    expect(daysLeft({ big_moment: "none" }, NOW)).toBeNull();
  });

  it("counts days to the moment", () => {
    const a: Answers = { big_moment: "interview", moment_date: "2026-12-15" };
    expect(daysLeft(a, NOW)).toBe(14);
    expect(planEnd(a, NOW).getDate()).toBe(15);
  });

  it("falls back to an 8-week plan (10 minutes a day)", () => {
    expect(planEnd({}, NOW).getTime()).toBe(new Date(2027, 0, 26, 12).getTime());
  });

  it("puts the first commitment 9 days before the end, or halfway on short plans", () => {
    const long = commitDates({ big_moment: "interview", moment_date: "2026-12-31" }, NOW);
    expect(long.early.getDate()).toBe(22);
    const short = commitDates({ big_moment: "interview", moment_date: "2026-12-07" }, NOW);
    expect(short.early.getDate()).toBe(4);
  });
});

describe("plan blocks", () => {
  it("splits 13 days as the spec does", () => {
    expect(planBlocks(13)).toEqual([
      [1, 3],
      [4, 6],
      [7, 9],
      [10, 13],
    ]);
  });

  it("scales to longer plans and never goes backwards on short ones", () => {
    expect(planBlocks(28).at(-1)).toEqual([20, 28]);
    for (const d of [1, 2, 3, 5]) {
      const b = planBlocks(d);
      expect(b).toHaveLength(4);
      for (const [from, to] of b) {
        expect(from).toBeGreaterThanOrEqual(1);
        expect(from).toBeLessThanOrEqual(to);
        expect(to).toBeLessThanOrEqual(d);
      }
    }
  });
});

describe("profile", () => {
  it("finds the rusher", () => {
    expect(
      archetype({ voice_now: ["fast", "nervous"], q_fillers: "yes", talked_over: "louder" }),
    ).toBe("rusher");
  });

  it("finds the quiet expert", () => {
    expect(archetype({ voice_now: ["quiet"], group_style: "listen", talked_over: "stop" })).toBe(
      "quiet_expert",
    );
  });

  it("finds the monotone and the mumbler", () => {
    expect(archetype({ voice_now: ["flat"] })).toBe("monotone");
    expect(archetype({ voice_now: ["soft"], q_repeat: "yes" })).toBe("mumbler");
  });

  it("finds the over-explainer", () => {
    expect(
      archetype({ group_style: "talk", q_write_vs_talk: "sometimes", voice_now: ["loud"] }),
    ).toBe("over_explainer");
  });

  it("counts signs, capped", () => {
    expect(signals({})).toBe(0);
    expect(signals({ q_repeat: "yes", q_fillers: "yes", difficulties: ["fast", "nervous"] })).toBe(
      4,
    );
    expect(signals({ difficulties: Array(40).fill("x") })).toBe(SIGNS_MAX);
  });

  it("reads the difficulties into the profile", () => {
    expect(archetype({ difficulties: ["fast"] })).toBe("rusher");
    expect(archetype({ difficulties: ["pronunciation"] })).toBe("mumbler");
    expect(archetype({ situation: "english" })).toBe("mumbler");
  });
});

describe("toggle", () => {
  const opts = [
    { v: "a", t: "A" },
    { v: "b", t: "B" },
    { v: "c", t: "C" },
  ];
  it("adds, removes and drops the oldest past the max", () => {
    expect(toggle(opts, [], "a")).toEqual(["a"]);
    expect(toggle(opts, ["a"], "a")).toEqual([]);
    expect(toggle(opts, ["a", "b"], "c", 2)).toEqual(["b", "c"]);
  });
});

describe("header", () => {
  it("shows the logo on the first screen only", () => {
    expect(showsLogo("hero")).toBe(true);
    for (const id of ORDER.slice(1)) expect(showsLogo(id)).toBe(false);
  });
});

describe("clips to download ahead (owner: no waiting on video screens)", () => {
  it("lists every clip the funnel plays, in the order they're seen", async () => {
    const { clipsInOrder } = await import("./logic");
    expect(clipsInOrder()).toEqual([
      "/video/science.mp4",
      "/video/personality.mp4",
      "/video/voice.mp4",
      "/video/leader.mp4",
    ]);
  });
});
