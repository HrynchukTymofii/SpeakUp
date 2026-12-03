import { describe, expect, it } from "vitest";
import type { Feedback, Metrics, Skill } from "../analysis.js";
import { detectProblems } from "../problems.js";
import { DRILL_DEFAULTS, evaluateDrillTarget } from "./drill.js";

/** A one-minute free-speech take with nothing wrong in it. */
function freeSpeech(): Metrics {
  return {
    durationSec: 60,
    totalSec: 62,
    wordCount: 145,
    wpm: 145,
    wpmTarget: { min: 130, max: 160 },
    pauses: {
      count: 20,
      longCount: 0,
      longestSec: 0.9,
      list: [],
      hesitationCount: 0,
      longestRunSec: 6,
    },
    fillers: { count: 0, perMinute: 0, list: [] },
    lowConfidenceWords: [],
    readAloud: null,
    punctuation: null,
    voice: null,
    language: { repeatedPhrases: [], restarts: [], hedges: { count: 0, list: [] } },
  };
}

/** The same take as a read-aloud: accuracy and punctuation are measured, wording is not. */
function readAloud(): Metrics {
  return {
    ...freeSpeech(),
    readAloud: {
      accuracyPct: 100,
      referenceWordCount: 145,
      missed: [],
      substituted: [],
      inserted: [],
    },
    punctuation: {
      commas: { expected: 6, honored: 6 },
      sentenceEnds: { expected: 4, honored: 4 },
      skipped: [],
    },
    language: null,
  };
}

function feedback(subscores?: Partial<Record<Skill, number>>): Feedback {
  const base: Feedback = {
    overallScore: 80,
    summary: "Good.",
    strengths: ["Clear"],
    issues: [],
    nextStep: "Keep going.",
  };
  if (!subscores) return base;
  return {
    ...base,
    subscores: Object.entries(subscores).map(([skill, score]) => ({
      skill: skill as Skill,
      score,
    })),
  };
}

describe("evaluateDrillTarget", () => {
  describe("pace", () => {
    it("is met at the top of the default band", () => {
      const m = freeSpeech();
      m.wpm = 160;
      expect(evaluateDrillTarget({ metric: "pace" }, m, feedback())).toEqual({
        metric: "pace",
        value: 160,
        min: 130,
        max: 160,
        met: true,
      });
    });

    it("is met at the bottom of the default band", () => {
      const m = freeSpeech();
      m.wpm = 130;
      expect(evaluateDrillTarget({ metric: "pace" }, m, feedback())?.met).toBe(true);
    });

    it("is not met one word a minute over", () => {
      const m = freeSpeech();
      m.wpm = 161;
      expect(evaluateDrillTarget({ metric: "pace" }, m, feedback())?.met).toBe(false);
    });

    it("is not met one word a minute under", () => {
      const m = freeSpeech();
      m.wpm = 129;
      expect(evaluateDrillTarget({ metric: "pace" }, m, feedback())?.met).toBe(false);
    });

    it("custom wpm band 100-130", () => {
      const target = { metric: "pace", min: 100, max: 130 } as const;
      const m = freeSpeech();

      m.wpm = 100;
      expect(evaluateDrillTarget(target, m, feedback())).toEqual({
        metric: "pace",
        value: 100,
        min: 100,
        max: 130,
        met: true,
      });
      m.wpm = 130;
      expect(evaluateDrillTarget(target, m, feedback())?.met).toBe(true);
      m.wpm = 131;
      expect(evaluateDrillTarget(target, m, feedback())?.met).toBe(false);
      // 145 is fine by default, but too fast for a slow-lane drill.
      m.wpm = 145;
      expect(evaluateDrillTarget(target, m, feedback())?.met).toBe(false);
    });
  });

  describe("fillers", () => {
    it("is met just under 2 a minute, the last value the report doesn't flag", () => {
      const m = freeSpeech();
      m.durationSec = 63;
      m.fillers = { count: 2, perMinute: 1.9, list: [] };
      expect(evaluateDrillTarget({ metric: "fillers" }, m, feedback())).toEqual({
        metric: "fillers",
        value: 1.9,
        max: 1.9,
        met: true,
      });
      expect(detectProblems(m, feedback())).not.toContain("fillers");
    });

    it("is not met at exactly 2 a minute, where the report starts flagging fillers", () => {
      const m = freeSpeech();
      m.fillers = { count: 2, perMinute: 2, list: [] };
      expect(evaluateDrillTarget({ metric: "fillers" }, m, feedback())).toEqual({
        metric: "fillers",
        value: 2,
        max: 1.9,
        met: false,
      });
      expect(detectProblems(m, feedback())).toContain("fillers");
    });

    it("is not met just over 2 a minute", () => {
      const m = freeSpeech();
      m.fillers = { count: 3, perMinute: 2.1, list: [] };
      expect(evaluateDrillTarget({ metric: "fillers" }, m, feedback())).toMatchObject({
        value: 2.1,
        met: false,
      });
    });

    it("a lesson's own limit is taken as written", () => {
      const m = freeSpeech();
      m.fillers = { count: 3, perMinute: 3, list: [] };
      expect(evaluateDrillTarget({ metric: "fillers", max: 3 }, m, feedback())).toMatchObject({
        max: 3,
        met: true,
      });
    });
  });

  describe("punctuation", () => {
    it("is met when 70% of commas and sentence ends got a pause", () => {
      const m = readAloud();
      m.punctuation = {
        commas: { expected: 6, honored: 4 },
        sentenceEnds: { expected: 4, honored: 3 },
        skipped: [],
      };
      expect(evaluateDrillTarget({ metric: "punctuation" }, m, feedback())).toEqual({
        metric: "punctuation",
        value: 70,
        min: 70,
        met: true,
      });
    });

    it("is not met at 69%", () => {
      const m = readAloud();
      m.punctuation = {
        commas: { expected: 60, honored: 40 },
        sentenceEnds: { expected: 40, honored: 29 },
        skipped: [],
      };
      expect(evaluateDrillTarget({ metric: "punctuation" }, m, feedback())).toMatchObject({
        value: 69,
        met: false,
      });
    });

    it("null when punctuation wasn't measured (free speech)", () => {
      expect(evaluateDrillTarget({ metric: "punctuation" }, freeSpeech(), feedback())).toBeNull();
    });

    it("null when the text has no commas or sentence ends", () => {
      const m = readAloud();
      m.punctuation = {
        commas: { expected: 0, honored: 0 },
        sentenceEnds: { expected: 0, honored: 0 },
        skipped: [],
      };
      expect(evaluateDrillTarget({ metric: "punctuation" }, m, feedback())).toBeNull();
    });
  });

  describe("hesitations", () => {
    it("is met just under 2 a minute, the last value the report doesn't flag", () => {
      const m = freeSpeech();
      // 2 hesitations in 63 s of speaking = 1.9 a minute.
      m.durationSec = 63;
      m.pauses.hesitationCount = 2;
      expect(evaluateDrillTarget({ metric: "hesitations" }, m, feedback())).toEqual({
        metric: "hesitations",
        value: 1.9,
        max: 1.9,
        met: true,
      });
      expect(detectProblems(m, feedback())).not.toContain("hesitations");
    });

    it("is not met at exactly 2 a minute, where the report starts flagging hesitations", () => {
      const m = freeSpeech();
      m.pauses.hesitationCount = 2;
      expect(evaluateDrillTarget({ metric: "hesitations" }, m, feedback())).toEqual({
        metric: "hesitations",
        value: 2,
        max: 1.9,
        met: false,
      });
      expect(detectProblems(m, feedback())).toContain("hesitations");
    });

    it("is not met at 3 a minute", () => {
      const m = freeSpeech();
      m.pauses.hesitationCount = 3;
      expect(evaluateDrillTarget({ metric: "hesitations" }, m, feedback())).toMatchObject({
        value: 3,
        met: false,
      });
    });

    it("counts per minute of speaking, not per take", () => {
      const m = freeSpeech();
      m.durationSec = 30;
      m.pauses.hesitationCount = 2;
      expect(evaluateDrillTarget({ metric: "hesitations" }, m, feedback())).toMatchObject({
        value: 4,
        met: false,
      });
    });

    it("null for an analysis saved before hesitations were counted", () => {
      const m = freeSpeech();
      delete m.pauses.hesitationCount;
      expect(evaluateDrillTarget({ metric: "hesitations" }, m, feedback())).toBeNull();
    });
  });

  describe("voice", () => {
    it("is met at a voice subscore of 60", () => {
      expect(
        evaluateDrillTarget({ metric: "voice" }, freeSpeech(), feedback({ voice: 60 })),
      ).toEqual({ metric: "voice", value: 60, min: 60, met: true });
    });

    it("is not met at 59", () => {
      expect(
        evaluateDrillTarget({ metric: "voice" }, freeSpeech(), feedback({ voice: 59 }))?.met,
      ).toBe(false);
    });

    it("null when the voice wasn't scored", () => {
      expect(
        evaluateDrillTarget({ metric: "voice" }, freeSpeech(), feedback({ pace: 90 })),
      ).toBeNull();
      expect(evaluateDrillTarget({ metric: "voice" }, freeSpeech(), feedback())).toBeNull();
    });
  });

  describe("content", () => {
    it("is met at a content subscore of 70", () => {
      expect(
        evaluateDrillTarget({ metric: "content" }, freeSpeech(), feedback({ content: 70 })),
      ).toEqual({ metric: "content", value: 70, min: 70, met: true });
    });

    it("is not met at 69", () => {
      expect(
        evaluateDrillTarget({ metric: "content" }, freeSpeech(), feedback({ content: 69 }))?.met,
      ).toBe(false);
    });
  });

  describe("accuracy", () => {
    it("is met at 95% of the words", () => {
      const m = readAloud();
      m.readAloud = {
        accuracyPct: 95,
        referenceWordCount: 145,
        missed: [],
        substituted: [],
        inserted: [],
      };
      expect(evaluateDrillTarget({ metric: "accuracy" }, m, feedback())).toEqual({
        metric: "accuracy",
        value: 95,
        min: 95,
        met: true,
      });
    });

    it("is not met at 94%", () => {
      const m = readAloud();
      m.readAloud = {
        accuracyPct: 94,
        referenceWordCount: 145,
        missed: [],
        substituted: [],
        inserted: [],
      };
      expect(evaluateDrillTarget({ metric: "accuracy" }, m, feedback())?.met).toBe(false);
    });

    it("null for free speech", () => {
      expect(evaluateDrillTarget({ metric: "accuracy" }, freeSpeech(), feedback())).toBeNull();
    });
  });

  describe("hedges", () => {
    it("is met with one hedge", () => {
      const m = freeSpeech();
      m.language = {
        repeatedPhrases: [],
        restarts: [],
        hedges: { count: 1, list: [{ phrase: "kind of", wordIndex: 4 }] },
      };
      expect(evaluateDrillTarget({ metric: "hedges" }, m, feedback())).toEqual({
        metric: "hedges",
        value: 1,
        max: 1,
        met: true,
      });
    });

    it("is not met with two", () => {
      const m = freeSpeech();
      m.language = { repeatedPhrases: [], restarts: [], hedges: { count: 2, list: [] } };
      expect(evaluateDrillTarget({ metric: "hedges" }, m, feedback())?.met).toBe(false);
    });

    it("null for a read-aloud (wording isn't the speaker's own)", () => {
      expect(evaluateDrillTarget({ metric: "hedges" }, readAloud(), feedback())).toBeNull();
    });
  });

  it("a met fillers or hesitations drill is never a take the report flags for that rate", () => {
    // Every rate from 0 to 4 a minute in small steps, on takes of two lengths.
    for (const durationSec of [30, 60]) {
      for (let count = 0; count <= 8; count++) {
        const m = freeSpeech();
        m.durationSec = durationSec;
        m.fillers = { count, perMinute: count / (durationSec / 60), list: [] };
        m.pauses.hesitationCount = count;
        const problems = detectProblems(m, feedback());
        for (const metric of ["fillers", "hesitations"] as const) {
          const drill = evaluateDrillTarget({ metric }, m, feedback());
          if (drill?.met) expect(problems).not.toContain(metric);
        }
      }
    }
  });

  it("the default limits are numbers the result can be shown against", () => {
    // "target 1.9 or fewer" next to a value with one decimal: the limit has one decimal too.
    expect(DRILL_DEFAULTS.fillers.max).toBe(1.9);
    expect(DRILL_DEFAULTS.hesitations.max).toBe(1.9);
  });

  it("judges the number it shows: a rounded value at the limit is met", () => {
    const m = freeSpeech();
    m.wpm = 160.4;
    expect(evaluateDrillTarget({ metric: "pace" }, m, feedback())).toMatchObject({
      value: 160,
      met: true,
    });
  });
});
