import { describe, expect, it } from "vitest";
import { PRICE_SETS } from "@/config/funnel";
import { LOADER_COPY } from "./copy";
import { archetype, focusLabel, loaderSteps, momentDate, mmss, priced, timerShown } from "./logic";

const NOW = new Date(2026, 11, 1, 9);

describe("big moment", () => {
  it("reads the moment's date only when there is a moment and it's still ahead", () => {
    expect(
      momentDate({ "big-moment": "interview", "moment-date": "2026-12-15" }, NOW)?.getDate(),
    ).toBe(15);
    expect(momentDate({ "big-moment": "none", "moment-date": "2026-12-20" }, NOW)).toBeNull();
    expect(momentDate({ "big-moment": "interview", "moment-date": "2026-11-20" }, NOW)).toBeNull();
    expect(momentDate({}, NOW)).toBeNull();
  });
});

describe("loader steps", () => {
  it("names the goal and the moment with its date", () => {
    const steps = loaderSteps(
      { situation: "interview", "big-moment": "presentation", "moment-date": "2026-12-15" },
      NOW,
    );
    expect(steps).toEqual([
      LOADER_COPY.steps[0],
      "Picking practice for job interviews",
      "Planning around your presentation on Dec 15",
    ]);
  });

  it("falls back to 'you' and to the first weeks without answers", () => {
    expect(loaderSteps({}, NOW)).toEqual([
      LOADER_COPY.steps[0],
      "Picking practice for you",
      LOADER_COPY.stepNoMoment,
    ]);
  });
});

describe("archetype (ported from v1 logic)", () => {
  it("finds each archetype from the answers that point at it", () => {
    expect(
      archetype({ "voice-now": ["fast", "nervous"], "q-fillers": "yes", "talked-over": "louder" }),
    ).toBe("rusher");
    expect(
      archetype({ "voice-now": ["quiet"], "group-style": "listen", "talked-over": "stop" }),
    ).toBe("quiet_expert");
    expect(archetype({ "voice-now": ["flat"] })).toBe("monotone");
    expect(archetype({ "voice-now": ["soft"], "q-repeat": "yes" })).toBe("mumbler");
    expect(
      archetype({
        "group-style": "talk",
        "q-write-vs-talk": "sometimes",
        "voice-now": ["loud"],
      }),
    ).toBe("over_explainer");
    expect(archetype({ difficulties: ["pronunciation"] })).toBe("mumbler");
    expect(archetype({ situation: "english" })).toBe("mumbler");
  });

  it("ties go to the earlier archetype", () => {
    expect(archetype({})).toBe("rusher");
  });
});

describe("paywall helpers", () => {
  it("joins the voice goals for the Focus line, 'Clear' without any", () => {
    expect(focusLabel({ "voice-goal": ["calm", "confident"] })).toBe("Calm & Confident");
    expect(focusLabel({})).toBe("Clear");
  });

  it("charges the full price once the timer has run out", () => {
    const plans = PRICE_SETS.control;
    expect(priced(plans, false)).toBe(plans);
    const late = priced(plans, true);
    const w4 = late.find((p) => p.id === "w4")!;
    expect(w4.introAmount).toBe(2999);
    expect(w4.strikeAmount).toBeNull();
    expect(late.find((p) => p.id === "w1")).toEqual(plans.find((p) => p.id === "w1"));
  });

  it("shows the countdown as mm:ss", () => {
    expect(mmss(10 * 60 * 1000)).toBe("10:00");
    expect(mmss(61_001)).toBe("01:02");
  });

  it("hides the timer at the top and shows it once the visitor scrolls", () => {
    expect(timerShown(0)).toBe(false);
    expect(timerShown(4)).toBe(false);
    expect(timerShown(24)).toBe(true);
  });
});
