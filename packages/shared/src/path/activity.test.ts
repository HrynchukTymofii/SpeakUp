import { describe, expect, it } from "vitest";
import {
  DAILY_GOAL_OPTIONS,
  dayKeyInZone,
  defaultDailyGoal,
  goalStreak,
  isValidTimeZone,
  minutesByDay,
  practiceMinutes,
} from "./activity.js";

describe("daily goal", () => {
  it("offers 5, 10 and 15 minutes, defaulting to 10 on pro and 5 on free", () => {
    expect(DAILY_GOAL_OPTIONS).toEqual([5, 10, 15]);
    expect(defaultDailyGoal("pro")).toBe(10);
    expect(defaultDailyGoal("free")).toBe(5);
  });
});

describe("practiceMinutes", () => {
  it("a 45 s recording earns 2 minutes, 61 s earns 3", () => {
    expect(practiceMinutes(45_000)).toBe(2);
    expect(practiceMinutes(60_000)).toBe(2);
    expect(practiceMinutes(61_000)).toBe(3);
  });

  it("a recording of unknown length still earns the one minute around it", () => {
    expect(practiceMinutes(null)).toBe(1);
    expect(practiceMinutes(-5)).toBe(1);
  });
});

describe("day keys", () => {
  it("the same instant falls on different days in Kyiv and Los Angeles", () => {
    const instant = new Date("2026-03-10T02:30:00Z");
    expect(dayKeyInZone(instant, "Europe/Kyiv")).toBe("2026-03-10");
    expect(dayKeyInZone(instant, "America/Los_Angeles")).toBe("2026-03-09");
    expect(dayKeyInZone(instant, "UTC")).toBe("2026-03-10");
  });

  it("an invalid zone is rejected", () => {
    expect(isValidTimeZone("Europe/Kyiv")).toBe(true);
    expect(isValidTimeZone("UTC")).toBe(true);
    expect(isValidTimeZone("Mars/Olympus_Mons")).toBe(false);
    expect(isValidTimeZone("")).toBe(false);
    expect(isValidTimeZone("x".repeat(65))).toBe(false);
    expect(() => dayKeyInZone(new Date("2026-03-10T02:30:00Z"), "Mars/Olympus_Mons")).toThrow(
      RangeError,
    );
  });

  it("adds up the minutes of each local day", () => {
    const attempts = [
      { createdAt: new Date("2026-03-09T20:00:00Z"), durationMs: 45_000 }, // 2 min, Mar 9 in both
      { createdAt: new Date("2026-03-10T02:30:00Z"), durationMs: 61_000 }, // 3 min, Mar 10 in Kyiv
      { createdAt: new Date("2026-03-10T09:00:00Z"), durationMs: null }, // 1 min, Mar 10 in both
    ];
    expect(minutesByDay(attempts, "Europe/Kyiv")).toEqual(
      new Map([
        ["2026-03-09", 2],
        ["2026-03-10", 4],
      ]),
    );
    expect(minutesByDay(attempts, "America/Los_Angeles")).toEqual(
      new Map([
        ["2026-03-09", 5],
        ["2026-03-10", 1],
      ]),
    );
    expect(minutesByDay([], "UTC")).toEqual(new Map());
  });
});

describe("goalStreak", () => {
  const days = (entries: Record<string, number>) => new Map(Object.entries(entries));

  it("the streak counts back from today, survives a day not yet met, breaks on a missed day", () => {
    // Counts back from today, across a month boundary.
    expect(
      goalStreak(days({ "2026-02-27": 5, "2026-02-28": 9, "2026-03-01": 5 }), 5, "2026-03-01"),
    ).toBe(3);

    // Today is not met yet (2 of 5 minutes): the streak that reached yesterday is still alive.
    expect(
      goalStreak(days({ "2026-03-08": 6, "2026-03-09": 5, "2026-03-10": 2 }), 5, "2026-03-10"),
    ).toBe(2);
    expect(goalStreak(days({ "2026-03-08": 6, "2026-03-09": 5 }), 5, "2026-03-10")).toBe(2);

    // A missed day (Mar 8 is under the goal) ends the count.
    expect(
      goalStreak(
        days({
          "2026-03-06": 9,
          "2026-03-07": 9,
          "2026-03-08": 4,
          "2026-03-09": 5,
          "2026-03-10": 5,
        }),
        5,
        "2026-03-10",
      ),
    ).toBe(2);

    // Neither today nor yesterday met: the streak is gone.
    expect(goalStreak(days({ "2026-03-07": 9, "2026-03-08": 9 }), 5, "2026-03-10")).toBe(0);
    expect(goalStreak(new Map(), 5, "2026-03-10")).toBe(0);
  });

  it("is measured against the goal it is given", () => {
    const history = days({ "2026-03-08": 12, "2026-03-09": 6, "2026-03-10": 10 });
    expect(goalStreak(history, 5, "2026-03-10")).toBe(3);
    expect(goalStreak(history, 10, "2026-03-10")).toBe(1);
    expect(goalStreak(history, 15, "2026-03-10")).toBe(0);
  });
});
