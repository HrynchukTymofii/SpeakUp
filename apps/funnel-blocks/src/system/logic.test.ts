import { UNMUTED_KEYS as K } from "@speakup/funnel-renderer/custom";
import { describe, expect, it } from "vitest";
import { PRICE_SETS } from "@/config/funnel";
import { LOADER_COPY } from "./copy";
import { LOADER_QUESTIONS } from "./index";
import { archetype, focusLabel, loaderSteps, momentDate, mmss, priced, timerShown } from "./logic";

const NOW = new Date(2026, 11, 1, 9);

describe("answer keys", () => {
  it("reads the renderer's UNMUTED_KEYS: one set of keys for the custom blocks and the system screens", () => {
    expect(LOADER_QUESTIONS.map((q) => q.key)).toEqual([K.replay, K.warmup, K.practice]);
    expect(archetype({ [K.fillers]: "yes", [K.repeat]: "yes" })).toBe("mumbler");
  });
});

describe("big moment", () => {
  it("reads the moment's date only when there is a moment and it's still ahead", () => {
    expect(
      momentDate({ [K.bigMoment]: "interview", [K.momentDate]: "2026-12-15" }, NOW)?.getDate(),
    ).toBe(15);
    expect(momentDate({ [K.bigMoment]: "none", [K.momentDate]: "2026-12-20" }, NOW)).toBeNull();
    expect(
      momentDate({ [K.bigMoment]: "interview", [K.momentDate]: "2026-11-20" }, NOW),
    ).toBeNull();
    expect(momentDate({}, NOW)).toBeNull();
  });
});

describe("loader steps", () => {
  it("names the goal and the moment with its date", () => {
    const steps = loaderSteps(
      { [K.situation]: "interview", [K.bigMoment]: "presentation", [K.momentDate]: "2026-12-15" },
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
      archetype({
        [K.voiceNow]: ["fast", "nervous"],
        [K.fillers]: "yes",
        [K.talkedOver]: "louder",
      }),
    ).toBe("rusher");
    expect(
      archetype({ [K.voiceNow]: ["quiet"], [K.groupStyle]: "listen", [K.talkedOver]: "stop" }),
    ).toBe("quiet_expert");
    expect(archetype({ [K.voiceNow]: ["flat"] })).toBe("monotone");
    expect(archetype({ [K.voiceNow]: ["soft"], [K.repeat]: "yes" })).toBe("mumbler");
    expect(
      archetype({
        [K.groupStyle]: "talk",
        [K.writeVsTalk]: "sometimes",
        [K.voiceNow]: ["loud"],
      }),
    ).toBe("over_explainer");
    expect(archetype({ [K.difficulties]: ["pronunciation"] })).toBe("mumbler");
    expect(archetype({ [K.situation]: "english" })).toBe("mumbler");
  });

  it("ties go to the earlier archetype", () => {
    expect(archetype({})).toBe("rusher");
  });
});

describe("paywall helpers", () => {
  it("joins the voice goals for the Focus line, 'Clear' without any", () => {
    expect(focusLabel({ [K.voiceGoal]: ["calm", "confident"] })).toBe("Calm & Confident");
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
