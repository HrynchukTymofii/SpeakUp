import { describe, expect, it } from "vitest";
import { pressureLines } from "./gap/flow";
import { READINGS, ranked, readings, score, target, targets } from "./gap/score";
import { replayLines, yearCount } from "./moment/flow";
import { gapWeeks, lastNext, momentRows } from "./plan";
import { fmtDate, planDate, planDays, soundGoal } from "./shared";
import type { Answers } from "./types";

const MOMENT_RUN: Answers = {
  last_when: "week",
  where: "meeting",
  who: "boss",
  happened: ["blank", "cut"],
  after: "replay",
  count: 4,
  tried: ["head"],
  next: "interview",
  next_when: "two",
  sound: ["calm", "clear"],
  minutes: "15",
};

describe("The Moment: what is read back", () => {
  it("reads the scene back in the visitor's own answers and marks what happened", () => {
    expect(replayLines(MOMENT_RUN)).toEqual([
      { text: "A meeting, this week." },
      { text: "Someone senior was listening." },
      { text: "Your mind went blank.", mark: true },
      { text: "Then you replayed it for hours." },
    ]);
  });

  it("still reads as a scene when nothing was answered", () => {
    const lines = replayLines({});
    expect(lines.filter((l) => l.mark)).toHaveLength(1);
    expect(lines[0].text).toBe("A conversation that mattered.");
  });

  it("turns the monthly count into the year's", () => {
    expect(yearCount(MOMENT_RUN)).toBe(48);
    expect(yearCount({})).toBe(0);
  });

  it("builds the plan rows from what happened, what was tried and the time given", () => {
    const rows = momentRows(MOMENT_RUN);
    expect(rows.map((r) => r.said)).toEqual([
      "My mind went blank",
      "Someone talked over me and I let them",
      "I tried rehearsing in my head",
      "15 minutes a day, to sound calm and clear",
    ]);
    expect(rows[0].plan).toContain("point, reason, example");
    expect(rows[3].plan).toContain("15-minute");
  });

  it("gives a full plan to someone who skipped everything", () => {
    const rows = momentRows({});
    expect(rows.length).toBeGreaterThanOrEqual(2);
    for (const r of rows) expect(`${r.said}${r.plan}`).not.toMatch(/undefined/);
    expect(soundGoal({})).toBe("clear and confident");
  });

  it("pairs last time with next time", () => {
    expect(lastNext(MOMENT_RUN)).toEqual({
      last: "In the meeting, your mind went blank.",
      next: "You say it once, calm and clear.",
    });
  });

  it("dates the plan on the moment; with no moment, four weeks out", () => {
    const now = new Date(2026, 11, 2);
    expect(planDays(MOMENT_RUN)).toBe(14);
    expect(fmtDate(planDate(MOMENT_RUN, now))).toBe("December 16");
    expect(fmtDate(planDate({ next: "none", next_when: "week" }, now))).toBe("December 30");
    expect(fmtDate(planDate({}, now))).toBe("December 30");
  });
});

const GAP_RUN: Answers = {
  share: 15,
  interrupt: "stopped",
  repeat: "week",
  recorded: "avoid",
  stakes: "job",
  went: "blanked",
  stayed: "days",
  r_um: "yes",
  r_speed: "no",
  r_quiet: "yes",
  r_thread: "no",
  r_rehearse: "yes",
  r_trail: "no",
  next: "meeting",
  minutes: "10",
};

describe("The Gap: the result", () => {
  it("scores four readings from the answers, the same every time", () => {
    expect(readings(GAP_RUN)).toEqual({ presence: 22, clarity: 49, pace: 66, composure: 32 });
    expect(score(GAP_RUN)).toBe(42);
    expect(ranked(GAP_RUN)).toEqual(["presence", "composure", "clarity", "pace"]);
  });

  it("keeps every reading on the scale, whatever the answers", () => {
    const worst: Answers = {
      ...GAP_RUN,
      share: 0,
      repeat: "today",
      r_speed: "yes",
      r_thread: "yes",
      r_trail: "yes",
      went: "fast",
      stayed: "still",
    };
    for (const a of [{}, worst]) {
      const r = readings(a);
      for (const k of READINGS) {
        expect(r[k]).toBeGreaterThanOrEqual(22);
        expect(r[k]).toBeLessThanOrEqual(92);
      }
    }
  });

  it("sets a target above the score that grows with the minutes given, and never tops the scale", () => {
    expect(target(GAP_RUN)).toBe(62);
    expect(target({ ...GAP_RUN, minutes: "20" })).toBeGreaterThan(target(GAP_RUN));
    expect(target({})).toBeLessThanOrEqual(92);
    const t = targets(GAP_RUN);
    const r = readings(GAP_RUN);
    for (const k of READINGS) expect(t[k]).toBeGreaterThan(r[k]);
  });

  it("reads the conversation that mattered back", () => {
    expect(pressureLines(GAP_RUN)).toEqual([
      { label: "On the line", text: "A job or money was on the line." },
      { label: "How it went", text: "You blanked on something you knew cold.", mark: true },
      { label: "Afterwards", text: "It stayed for days." },
    ]);
    expect(pressureLines({})).toEqual([{ label: "On the line", text: "It mattered." }]);
  });

  it("plans the weakest readings first and ends on the visitor's moment", () => {
    const weeks = gapWeeks(GAP_RUN);
    expect(weeks.map((w) => w[0])).toEqual([
      "Presence",
      "Composure",
      "Under pressure",
      "Your moment",
    ]);
    expect(weeks[3][1]).toBe("Your next meeting, rehearsed out loud from start to finish.");
  });
});
