/**
 * "The Gap" (/v3-gap). A speaking assessment: it asks what the visitor actually did in recent conversations and
 * ends in a score worked out from those answers (score.ts), with a target the plan aims at.
 *
 * Questions are about the last real time, not opinions (The Mom Test). The story rises and cools five times:
 *   1 Baseline       easy taps → last group talk, last interruption → why you can't hear your own voice (rest)
 *   2 Pressure       the last conversation that mattered: stakes, how it went, how long it stayed (peak) → release
 *   3 Habits         a rapid yes / no round → a first look at two readings (curiosity)
 *   4 Other people   who underestimated you, what they missed (peak) → research: people judge delivery (rest)
 *   5 Your target    what was tried, the next moment, the goal voice, minutes, readiness → the result
 *
 * Each reflection takes a different shape: two waveforms, a timeline of their own answers on solid cobalt, their
 * readings as bars, an illustration on navy.
 *
 * Markup in copy: *accent*, **bold**. No emoji, no invented numbers: every figure comes from the visitor's answers.
 */
import { str } from "../engine.ts";
import { TRIED, closingSteps, hasNext, minutes, nextYour } from "../shared.ts";
import type { Answers, FunnelDef, Opt, ScriptLine } from "../types.ts";
import { READING_COPY, ranked } from "./score.ts";

const STAKES: (Opt & { line: string })[] = [
  { v: "job", t: "A job or money", line: "A job or money was on the line." },
  {
    v: "respect",
    t: "What someone thinks of me",
    line: "Someone’s opinion of you was on the line.",
  },
  { v: "relationship", t: "A relationship", line: "A relationship was on the line." },
  { v: "idea", t: "An idea I cared about", line: "An idea you cared about was on the line." },
  { v: "self", t: "My own confidence", line: "Your own confidence was on the line." },
];

const WENT: (Opt & { line: string })[] = [
  { v: "said", t: "I said what I meant", line: "You said what you meant." },
  {
    v: "notme",
    t: "I got through it, but it didn’t sound like me",
    line: "You got through it, but it didn’t sound like you.",
  },
  {
    v: "blanked",
    t: "I blanked on something I knew cold",
    line: "You blanked on something you knew cold.",
  },
  { v: "fast", t: "I rushed to get it over with", line: "You rushed to get it over with." },
  { v: "dodged", t: "I found a way not to have it", line: "You found a way not to have it." },
];

const STAYED: (Opt & { line: string })[] = [
  { v: "mins", t: "A few minutes", line: "It was gone in minutes." },
  { v: "day", t: "The rest of the day", line: "It stayed for the rest of the day." },
  { v: "days", t: "Days", line: "It stayed for days." },
  { v: "still", t: "I still think about it", line: "You still think about it." },
];

/** "What did {your manager} miss about you?" */
const WHO_THEY: Record<string, string> = {
  boss: "your manager",
  peer: "they",
  client: "they",
  date: "they",
  family: "they",
};

const lineOf = (opts: (Opt & { line: string })[], a: Answers, key: string) =>
  opts.find((o) => o.v === str(a, key))?.line;

/** The conversation that mattered, read back; how it went is the marked line. */
export function pressureLines(a: Answers): ScriptLine[] {
  const went = lineOf(WENT, a, "went");
  const stayed = lineOf(STAYED, a, "stayed");
  return [
    { label: "On the line", text: lineOf(STAKES, a, "stakes") ?? "It mattered." },
    ...(went ? [{ label: "How it went", text: went, mark: true }] : []),
    ...(stayed ? [{ label: "Afterwards", text: stayed }] : []),
  ];
}

const FLOOR = {
  title: "Noted.",
  body: "Holding the floor is a technique, not a personality trait. It goes in your plan.",
};

export const GAP: FunnelDef = {
  id: "v3-gap",
  acts: ["Baseline", "Pressure", "Habits", "Other people", "Your target"],
  steps: [
    /* ---------- 1 · Baseline ---------- */
    {
      id: "arena",
      act: 1,
      kind: "single",
      look: "hero",
      key: "arena",
      title: "How much of what you mean do people actually hear?",
      sub: "A 3-minute speaking assessment. No microphone needed.",
      art: { kind: "voices", labels: ["What you mean", "What they hear"] },
      ask: "Where does speaking matter most to you right now?",
      opts: [
        { v: "work", t: "At work" },
        { v: "study", t: "At school or university" },
        { v: "social", t: "With friends and new people" },
        { v: "dating", t: "In dating" },
        { v: "english", t: "In English, my second language" },
      ],
    },
    {
      id: "age",
      act: 1,
      kind: "single",
      key: "age",
      look: "segments",
      title: "How old are you?",
      opts: [
        { v: "18-24", t: "18–24" },
        { v: "25-34", t: "25–34" },
        { v: "35-44", t: "35–44" },
        { v: "45-54", t: "45–54" },
        { v: "55+", t: "55+" },
      ],
    },
    {
      id: "share",
      act: 1,
      kind: "slider",
      key: "share",
      title: "Think of your last group conversation. How much of the talking was yours?",
      min: 0,
      max: 100,
      start: 30,
      read: (n) => `${n}%`,
      note: (n) =>
        n < 15
          ? "Almost none of it"
          : n < 35
            ? "Less than my share"
            : n < 60
              ? "About my share"
              : "Most of it",
      ends: ["None", "All of it"],
    },
    {
      id: "interrupt",
      act: 1,
      kind: "single",
      key: "interrupt",
      title: "The last time someone talked over you, what did you do?",
      opts: [
        { v: "stopped", t: "Stopped mid-sentence", react: FLOOR },
        { v: "faded", t: "Trailed off and let them have it", react: FLOOR },
        { v: "louder", t: "Got louder" },
        { v: "held", t: "Finished my sentence calmly" },
        { v: "rare", t: "It doesn’t really happen" },
      ],
    },
    {
      id: "repeat",
      act: 1,
      kind: "single",
      key: "repeat",
      title: "When did someone last ask you to repeat yourself?",
      opts: [
        { v: "today", t: "Today" },
        { v: "week", t: "This week" },
        { v: "month", t: "This month" },
        { v: "rare", t: "I can’t remember" },
      ],
    },
    {
      id: "recorded",
      act: 1,
      kind: "single",
      key: "recorded",
      title: "When did you last listen to a recording of your own voice?",
      opts: [
        { v: "week", t: "This week" },
        { v: "months", t: "A few months ago" },
        { v: "years", t: "Years ago" },
        { v: "avoid", t: "I avoid it" },
      ],
    },
    {
      id: "inner_voice",
      act: 1,
      kind: "info",
      tone: "light",
      art: () => ({ kind: "voices", labels: ["In your head", "In the room"] }),
      title: "The voice in your head isn’t the one they hear.",
      body: ({ a }) =>
        `You hear yourself partly through the bones of your skull, so your voice sounds fuller to you than to anyone else.${
          str(a, "recorded") === "avoid" ? " It’s why recordings feel wrong." : ""
        }`,
    },

    /* ---------- 2 · Pressure ---------- */
    {
      id: "stakes",
      act: 2,
      kind: "single",
      key: "stakes",
      title: "Think of the last conversation that really mattered. What was on the line?",
      opts: STAKES.map(({ v, t }) => ({ v, t })),
    },
    {
      id: "went",
      act: 2,
      kind: "single",
      key: "went",
      title: "How did it go?",
      opts: WENT.map(({ v, t }) => ({ v, t })),
    },
    {
      id: "stayed",
      act: 2,
      kind: "single",
      key: "stayed",
      title: "How long did it stay with you afterwards?",
      opts: STAYED.map(({ v, t }) => ({ v, t })),
    },
    {
      id: "pressure",
      act: 2,
      kind: "info",
      tone: "cobalt",
      peak: true,
      linesAs: "timeline",
      lines: ({ a }) => pressureLines(a),
      title: ({ a }) =>
        str(a, "went") === "said"
          ? "You held up when it counted. Let’s make that the rule."
          : ["days", "still"].includes(str(a, "stayed"))
            ? "It stayed because it mattered."
            : "One conversation, one reading.",
      body: "Not a verdict on you. It’s one skill under pressure, and it can be trained.",
    },

    /* ---------- 3 · Habits ---------- */
    {
      id: "rapid",
      act: 3,
      kind: "rapid",
      title: "Quick round",
      sub: "First instinct. Don’t overthink it.",
      items: [
        { key: "r_um", text: "I fill silences with “um” and “like”." },
        { key: "r_speed", text: "I speed up when I’m nervous." },
        { key: "r_quiet", text: "My voice gets quieter in a group." },
        { key: "r_thread", text: "I lose my thread halfway through a sentence." },
        { key: "r_rehearse", text: "I rehearse a sentence in my head before I say it." },
        { key: "r_trail", text: "My sentences trail off at the end." },
      ],
    },
    {
      id: "first_look",
      act: 3,
      kind: "info",
      tone: "light",
      readings: true,
      title: ({ a }) =>
        `First look: ${READING_COPY[ranked(a)[0]].name.toLowerCase()} is where most of it gets lost.`,
      body: "Two of four readings. The rest come with your result.",
    },

    /* ---------- 4 · Other people ---------- */
    {
      id: "who",
      act: 4,
      kind: "single",
      key: "who",
      title: "Who was the last person who underestimated you?",
      opts: [
        { v: "boss", t: "A manager" },
        { v: "peer", t: "A colleague or classmate" },
        { v: "client", t: "A client or interviewer" },
        { v: "date", t: "A date or partner" },
        { v: "family", t: "Someone in my family" },
        { v: "nobody", t: "Nobody comes to mind" },
      ],
    },
    {
      id: "missed",
      act: 4,
      kind: "single",
      key: "missed",
      showIf: (a) => !!a.who && a.who !== "nobody",
      title: ({ a }) => `What did ${WHO_THEY[str(a, "who")] ?? "they"} miss about you?`,
      opts: [
        { v: "idea", t: "That I had the better idea" },
        { v: "know", t: "How much I actually know" },
        { v: "warm", t: "That I’m warmer and funnier than I came across" },
        { v: "mean", t: "That I meant what I said" },
        { v: "lead", t: "That I can lead" },
      ],
    },
    {
      id: "science",
      act: 4,
      kind: "info",
      tone: "navy",
      art: () => ({ kind: "scene", name: "quiet-ideas" }),
      title: ({ a }) =>
        a.missed
          ? "They judged the delivery, not the mind behind it."
          : "People judge the delivery before the idea.",
      // The finding as v1 words it (content.ts COPY.paywall.science); the source is credited as "Based on".
      body: "People who *heard* a pitch rated the speaker as smarter than people who *read* it. The words were the same.",
      source: "Based on: Schroeder & Epley, Psychological Science, 2015",
    },

    /* ---------- 5 · Your target ---------- */
    {
      id: "tried",
      act: 5,
      kind: "multi",
      key: "tried",
      title: "What have you already tried to fix it?",
      sub: "Pick everything you’ve done.",
      none: "none",
      opts: TRIED,
    },
    ...closingSteps(5),
    {
      id: "ready",
      act: 5,
      kind: "slider",
      key: "ready",
      title: "How ready are you to change this?",
      min: 1,
      max: 10,
      start: 6,
      read: (n) => String(n),
      note: (n) => (n < 4 ? "Just looking" : n < 8 ? "Ready to try" : "Done waiting"),
      ends: ["Just curious", "Done waiting"],
    },
    {
      id: "loader",
      act: 5,
      kind: "loader",
      title: "Working out your result",
      steps: ({ a }) => [
        "Scoring presence and clarity",
        "Scoring pace and composure",
        `Setting a target for ${minutes(a)} minutes a day`,
        hasNext(a) ? `Timing your plan for ${nextYour(a)}` : "Planning your first 4 weeks",
      ],
    },
    {
      id: "email",
      act: 5,
      kind: "email",
      title: "Where should we send your result?",
      sub: "We’ll only use it to save your result and plan. No spam.",
      cta: "Show my result",
    },
    { id: "result", act: 5, kind: "result" },
    { id: "paywall", act: 5, kind: "paywall" },
  ],
};
