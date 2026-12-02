import { describe, expect, it } from "vitest";
import { SCIENCE_QUOTES } from "./content";
import {
  archetype,
  commitDates,
  datedSlides,
  longDate,
  planEnd,
  planFacts,
  planWeeks,
  quietPerYear,
  readAnswers,
  scienceQuote,
  shortDate,
  UNMUTED_KEYS,
} from "./logic";

// Noon, so day maths never crosses a DST edge in the test.
const NOW = new Date(2026, 11, 1, 12);

describe("reading the session's answers", () => {
  it("reads each answer by the key the definition uses", () => {
    const a = readAnswers({
      [UNMUTED_KEYS.situation]: "work",
      [UNMUTED_KEYS.difficulties]: ["fast", "words"],
      [UNMUTED_KEYS.minutes]: "15",
      [UNMUTED_KEYS.roleModel]: ["jobs"],
    });
    expect(a).toEqual({
      situation: "work",
      difficulties: ["fast", "words"],
      minutes: "15",
      roleModel: "jobs",
    });
  });

  it("a block's own key wins over the default one", () => {
    expect(
      readAnswers({ "my-sit": "english", situation: "work" }, { situation: "my-sit" }),
    ).toEqual({ situation: "english" });
  });

  it("turns a number into its digits and a single pick into a list where a list is read", () => {
    expect(readAnswers({ minutes: 10, difficulties: "fast" })).toEqual({
      minutes: "10",
      difficulties: ["fast"],
    });
  });
});

describe("science quote, picked from the situation (difficulties as a fallback)", () => {
  it("holds the owner's eight lines, none in quotation marks or with an em dash", () => {
    expect(Object.keys(SCIENCE_QUOTES)).toHaveLength(8);
    for (const { quote } of Object.values(SCIENCE_QUOTES)) {
      expect(quote).not.toMatch(/[“”"]/);
      expect(quote).not.toContain("—");
    }
  });

  it.each([
    ["work", "meetings"],
    ["presentation", "presentations"],
    ["interview", "interview"],
    ["new_people", "small_talk"],
    ["casual", "small_talk"],
    ["english", "pronunciation"],
  ])("situation %s → %s", (situation, key) => {
    expect(scienceQuote({ situation })).toBe(SCIENCE_QUOTES[key]);
  });

  it("talking to a girl / guy gets the dating line", () => {
    expect(scienceQuote({ situation: "dating", difficulties: ["fast"] })).toBe(
      SCIENCE_QUOTES.dating,
    );
  });

  it("'other' falls back to the first matching difficulty, then the interview line", () => {
    expect(scienceQuote({ situation: "other", difficulties: ["nervous", "fast"] })).toBe(
      SCIENCE_QUOTES.fast,
    );
    expect(scienceQuote({ situation: "other", difficulties: ["words"] })).toBe(
      SCIENCE_QUOTES.words,
    );
    expect(scienceQuote({ situation: "other" })).toBe(SCIENCE_QUOTES.interview);
    expect(scienceQuote({})).toBe(SCIENCE_QUOTES.interview);
  });
});

describe("what staying quiet costs", () => {
  it("turns the monthly answer into a yearly count", () => {
    expect(quietPerYear({ quietCount: "never" })).toBe(0);
    expect(quietPerYear({ quietCount: "1-3" })).toBe(24);
    expect(quietPerYear({ quietCount: "4-10" })).toBe(84);
    expect(quietPerYear({ quietCount: "lots" })).toBe(144);
    expect(quietPerYear({})).toBe(0);
  });
});

describe("dates", () => {
  it("plans fewer weeks for more minutes a day; no answer reads as 10 minutes (8 weeks)", () => {
    expect(planWeeks({ minutes: "5" })).toBe(12);
    expect(planWeeks({ minutes: "10" })).toBe(8);
    expect(planWeeks({ minutes: "15" })).toBe(6);
    expect(planWeeks({ minutes: "20" })).toBe(4);
    expect(planWeeks({})).toBe(8);
  });

  it("ends the plan that many weeks from today", () => {
    expect(shortDate(planEnd({ minutes: "10" }, NOW))).toBe("Jan 26");
    expect(shortDate(planEnd({ minutes: "20" }, NOW))).toBe("Dec 29");
  });

  it("puts the first commitment 9 days before the end", () => {
    const { early, end } = commitDates({ minutes: "10" }, NOW);
    expect(longDate(early)).toBe("January 17");
    expect(longDate(end)).toBe("January 26");
  });

  it("dates the commit slides: the first dated one early, the last one the plan end", () => {
    const slides = ["By {{date}} **Pause** *when it matters.*", "By {{date}} **Say it once.**"];
    expect(datedSlides([...slides, "**Let’s go!**"], { minutes: "10" }, NOW)).toEqual([
      "January 17",
      "January 26",
      undefined,
    ]);
    expect(datedSlides(["**Hi**", "By {{date}}"], { minutes: "10" }, NOW)).toEqual([
      undefined,
      "January 26",
    ]);
  });
});

describe("speaking profile", () => {
  it("finds the rusher", () => {
    expect(archetype({ voiceNow: ["fast", "nervous"], fillers: "yes", talkedOver: "louder" })).toBe(
      "rusher",
    );
  });

  it("finds the quiet expert", () => {
    expect(archetype({ voiceNow: ["quiet"], groupStyle: "listen", talkedOver: "stop" })).toBe(
      "quiet_expert",
    );
  });

  it("finds the monotone and the mumbler", () => {
    expect(archetype({ voiceNow: ["flat"] })).toBe("monotone");
    expect(archetype({ voiceNow: ["soft"], repeat: "yes" })).toBe("mumbler");
  });

  it("finds the over-explainer", () => {
    expect(archetype({ groupStyle: "talk", writeVsTalk: "sometimes", voiceNow: ["loud"] })).toBe(
      "over_explainer",
    );
  });

  it("reads the difficulties and the situation into the profile", () => {
    expect(archetype({ difficulties: ["fast"] })).toBe("rusher");
    expect(archetype({ difficulties: ["pronunciation"] })).toBe("mumbler");
    expect(archetype({ situation: "english" })).toBe("mumbler");
  });
});

describe("what the visitor told us", () => {
  it("lists the answered items in a fixed order, each with a corner visual", () => {
    expect(
      planFacts({
        gender: "man",
        situation: "work",
        difficulties: ["fast", "nervous", "words"],
        personality: "both",
        roleModel: "jobs",
        voiceGoal: ["calm", "clear"],
        minutes: "10",
      }),
    ).toEqual([
      {
        label: "Situation",
        value: "At work or in a meeting",
        img: "/img/objects/laptop-call.webp",
      },
      { label: "Hardest part", value: "Speaking too fast · Feeling nervous", icon: "stutter" },
      { label: "Personality", value: "A bit of both", art: "/img/options/kind/ambivert.webp?v=1" },
      { label: "Inspired by", value: "Steve Jobs", photo: "/img/leaders/jobs.webp?v=1" },
      { label: "Goal voice", value: "Calm & Clear", icon: "trendUp" },
      { label: "Daily practice", value: "10 min a day", icon: "clock" },
    ]);
  });

  it("words the dating situation for the visitor's gender", () => {
    expect(planFacts({ gender: "woman", situation: "dating" })[0]).toMatchObject({
      value: "Talking to a guy",
    });
  });

  it("only lists what was answered", () => {
    expect(planFacts({ minutes: "5" })).toEqual([
      { label: "Daily practice", value: "5 min a day", icon: "clock" },
    ]);
  });
});
