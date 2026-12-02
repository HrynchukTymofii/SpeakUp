/**
 * "The Moment" (/v3-moment). The funnel rebuilds one real, recent moment when the visitor didn't say what they
 * meant, and builds the plan around the next one.
 *
 * Questions ask about what happened, not for opinions (The Mom Test): when it last happened, where, what they did
 * afterwards, what it has cost, what they already tried. The story rises and cools four times:
 *   1 The moment      easy taps → what happened → the replay read back (peak) → their name (rest)
 *   2 What it costs   a count → the year it adds up to (peak) → what it cost → research that says it's fixable (rest)
 *   3 What you tried  earlier attempts → why they didn't hold → how practice out loud works (rest)
 *   4 Next time       the next moment, the goal voice, minutes a day, a commitment → the plan
 *
 * Pictures come from the funnel's own library (art.ts): the replay shows the scene they named, and the three
 * reflections that follow each take a different shape (a year of dots, a clip, the practice loop as the app shows it).
 *
 * Markup in copy: *accent*, **bold**. No emoji, no invented numbers: the only statistic is the visitor's own count.
 */
import { WHERE_SCENE } from "../art.ts";
import { list, lower, num, str } from "../engine.ts";
import {
  TRIED,
  TRIED_GAP,
  closingSteps,
  hasNext,
  minutes,
  nextYour,
  soundGoal,
} from "../shared.ts";
import type { Answers, FunnelDef, Opt, ScriptLine } from "../types.ts";

const WHEN_LEAD: Record<string, string> = {
  today: "Earlier today.",
  week: "This week.",
  month: "This month.",
  longer: "You still remember it.",
};
const WHEN_SCENE: Record<string, string> = {
  today: "today",
  week: "this week",
  month: "this month",
  longer: "a while ago",
};
/** The place as the first line of the scene; `in` reads inside a sentence ("what happened in the meeting"). */
export const WHERE: Record<string, { scene: string; in: string }> = {
  meeting: { scene: "A meeting", in: "in the meeting" },
  presenting: { scene: "A presentation", in: "in the presentation" },
  interview: { scene: "A job interview", in: "in the interview" },
  stranger: { scene: "A conversation with someone new", in: "in that conversation" },
  date: { scene: "A date", in: "on the date" },
  friends: { scene: "A conversation with people you know", in: "in that conversation" },
  english: { scene: "A conversation in English", in: "in that conversation" },
};

const WHO_WORK: Opt[] = [
  { v: "boss", t: "My manager or someone senior" },
  { v: "team", t: "My own team" },
  { v: "clients", t: "Clients or partners" },
  { v: "room", t: "A room of people I barely knew" },
];
const WHO_SOCIAL: Opt[] = [
  { v: "impress", t: "Someone I wanted to impress" },
  { v: "group", t: "A group, all at once" },
  { v: "one", t: "One person, face to face" },
  { v: "close", t: "People I know well" },
];
const WHO_LINE: Record<string, string> = {
  boss: "Someone senior was listening.",
  team: "Your own team was listening.",
  clients: "Clients were listening.",
  room: "A room of near-strangers was listening.",
  impress: "Someone you wanted to impress was listening.",
  group: "A whole group was listening.",
  one: "One person, face to face.",
  close: "People who know you well.",
};

/** What happened, as the visitor ticked it and as we read it back. */
export const HAPPENED: (Opt & { line: string })[] = [
  { v: "blank", t: "My mind went blank", line: "Your mind went blank." },
  {
    v: "rushed",
    t: "I rushed and tripped over my words",
    line: "You rushed and tripped over your words.",
  },
  {
    v: "quiet",
    t: "I spoke, but too quietly to land",
    line: "You spoke, but too quietly to land.",
  },
  { v: "rambled", t: "I rambled and lost my point", line: "You rambled and lost your point." },
  {
    v: "cut",
    t: "Someone talked over me and I let them",
    line: "Someone talked over you, and you let them.",
  },
  {
    v: "silent",
    t: "I had the thought and said nothing",
    line: "You had the thought and said nothing.",
  },
];

const AFTER: (Opt & { line: string })[] = [
  { v: "replay", t: "Replayed it in my head for hours", line: "Then you replayed it for hours." },
  {
    v: "late",
    t: "Thought of the perfect line, too late",
    line: "The perfect line arrived too late.",
  },
  {
    v: "text",
    t: "Wrote what I should have said in a message",
    line: "Later, you wrote down what you should have said.",
  },
  {
    v: "avoid",
    t: "Kept my distance from those people for a while",
    line: "Afterwards, you kept your distance.",
  },
  { v: "shrug", t: "Shrugged it off", line: "You shrugged it off. You still remember it." },
];

const SOCIAL_WHERE = new Set(["stranger", "friends", "english"]);

/** The scene, read back line by line; the line that hurt is marked. */
export function replayLines(a: Answers): ScriptLine[] {
  const where = WHERE[str(a, "where")];
  const when = WHEN_SCENE[str(a, "last_when")];
  const happened = HAPPENED.find((h) => list(a, "happened").includes(h.v));
  const after = AFTER.find((o) => o.v === str(a, "after"));
  const who = WHO_LINE[str(a, "who")];
  return [
    { text: where ? `${where.scene}${when ? `, ${when}` : ""}.` : "A conversation that mattered." },
    ...(who ? [{ text: who }] : []),
    { text: happened?.line ?? "You knew what to say. It didn’t come out.", mark: true },
    ...(after ? [{ text: after.line }] : []),
  ];
}

/** The slider's 20 means "20 or more". */
const COUNT_MAX = 20;
export const yearCount = (a: Answers): number => num(a, "count", 0) * 12;

const withName = (name: string, rest: string) => (name ? `${name}, ${lower(rest)}` : rest);

export const MOMENT: FunnelDef = {
  id: "v3-moment",
  acts: ["The moment", "What it costs", "What you’ve tried", "Next time"],
  steps: [
    /* ---------- 1 · The moment ---------- */
    {
      id: "last_when",
      act: 1,
      kind: "single",
      look: "hero",
      key: "last_when",
      title: "You knew what to say. It didn’t come out.",
      sub: "A 3-minute quiz. Your speaking plan is built around that moment.",
      art: { kind: "scene", name: "call-man-neg" },
      ask: "When did that last happen to you?",
      opts: [
        { v: "today", t: "Today" },
        { v: "week", t: "This week" },
        { v: "month", t: "This month" },
        { v: "longer", t: "A while ago, but I remember it" },
      ],
    },
    {
      id: "where",
      act: 1,
      kind: "single",
      key: "where",
      look: "cards",
      title: ({ a }) => `${WHEN_LEAD[str(a, "last_when")] ?? "Think back."} Where were you?`,
      opts: [
        { v: "meeting", t: "A meeting or call", pic: "laptop-call" },
        { v: "presenting", t: "Presenting", pic: "flipchart" },
        { v: "interview", t: "A job interview", pic: "handshake" },
        { v: "stranger", t: "Meeting someone new", pic: "bubbles-two" },
        { v: "date", t: "On a date", pic: "bubble-heart" },
        { v: "friends", t: "Friends or family", pic: "two-chairs" },
        { v: "english", t: "Speaking English, my second language", pic: "mouth-waves" },
      ],
    },
    {
      id: "who",
      act: 1,
      kind: "single",
      key: "who",
      // An interview and a date already say who was there.
      showIf: (a) => a.where !== "interview" && a.where !== "date",
      title: "Who were you talking to?",
      opts: (a) => (SOCIAL_WHERE.has(str(a, "where")) ? WHO_SOCIAL : WHO_WORK),
    },
    {
      id: "happened",
      act: 1,
      kind: "multi",
      key: "happened",
      title: "What actually happened?",
      sub: "Pick everything that’s true.",
      opts: HAPPENED.map(({ v, t }) => ({ v, t })),
    },
    {
      id: "body",
      act: 1,
      kind: "chips",
      key: "body",
      title: "And in your body?",
      none: "none",
      opts: [
        { v: "heart", t: "Racing heart" },
        { v: "voice", t: "Shaky voice" },
        { v: "mouth", t: "Dry mouth" },
        { v: "face", t: "Hot face" },
        { v: "chest", t: "Tight chest" },
        { v: "breath", t: "Short breath" },
        { v: "none", t: "Nothing I noticed" },
      ],
    },
    {
      id: "after",
      act: 1,
      kind: "single",
      key: "after",
      title: "What did you do afterwards?",
      opts: AFTER.map(({ v, t }) => ({ v, t })),
    },
    {
      id: "replay",
      act: 1,
      kind: "info",
      tone: "navy",
      peak: true,
      art: ({ a }) => ({
        kind: "scene",
        name: (WHERE_SCENE[str(a, "where")] ?? WHERE_SCENE.meeting).neg,
      }),
      lines: ({ a }) => replayLines(a),
      title: ({ a }) =>
        ["replay", "late", "text"].includes(str(a, "after"))
          ? "That replay is your mind finishing a sentence your voice didn’t."
          : "You had the words. They didn’t make it out.",
      body: "Nothing is wrong with your thinking. Saying it under pressure is a skill, and skills can be trained.",
    },
    {
      id: "name",
      act: 1,
      kind: "name",
      title: "What should we call you?",
      sub: "It goes on your plan.",
    },

    /* ---------- 2 · What it costs ---------- */
    {
      id: "count",
      act: 2,
      kind: "slider",
      key: "count",
      title: "In the past month, how many times did you hold something back?",
      sub: "A rough count is fine.",
      min: 0,
      max: COUNT_MAX,
      start: 4,
      read: (n) => (n >= COUNT_MAX ? `${COUNT_MAX}+` : String(n)),
      note: (n) =>
        n === 0
          ? "Not once"
          : n < 4
            ? "A few times"
            : n < 9
              ? "About every week"
              : n < COUNT_MAX
                ? "Several times a week"
                : "Most days",
      ends: ["Never", "Most days"],
    },
    {
      id: "year",
      act: 2,
      kind: "info",
      tone: "cobalt",
      peak: true,
      art: ({ a }) => (num(a, "count", 0) ? { kind: "year", perMonth: num(a, "count", 0) } : null),
      figure: ({ a }) => {
        const n = num(a, "count", 0);
        return n ? `${n * 12}${n >= COUNT_MAX ? "+" : ""}` : null;
      },
      title: ({ a }) =>
        num(a, "count", 0)
          ? "times a year, a thought of yours goes unsaid."
          : "Rare for you. It still stung enough to remember.",
      body: ({ a, name }) =>
        num(a, "count", 0)
          ? withName(name, "People rarely remember who had the idea. They remember who said it.")
          : "Then we’ll train for the few moments that matter most.",
    },
    {
      id: "cost",
      act: 2,
      kind: "multi",
      key: "cost",
      title: "What has it already cost you?",
      sub: "Pick everything that’s true.",
      none: "none",
      opts: [
        { v: "credit", t: "Someone else got credit for my idea" },
        { v: "job", t: "A job, raise or promotion went elsewhere" },
        { v: "yes", t: "I said yes to something I wanted to refuse" },
        { v: "person", t: "A date or friendship that went nowhere" },
        { v: "seen", t: "People assume I have less to say than I do" },
        { v: "none", t: "Nothing I can point to yet" },
      ],
    },
    {
      id: "st_write",
      act: 2,
      kind: "statement",
      key: "st_write",
      quote: "I sound smarter in writing than I do out loud.",
      opts: [
        { v: "me", t: "That’s me" },
        { v: "some", t: "Sometimes" },
        { v: "no", t: "Not really" },
      ],
    },
    {
      id: "st_slow",
      act: 2,
      kind: "statement",
      key: "st_slow",
      quote: "I know exactly what I think. It just takes too long to get out.",
      opts: [
        { v: "me", t: "That’s me" },
        { v: "some", t: "Sometimes" },
        { v: "no", t: "Not really" },
      ],
    },
    {
      id: "science",
      act: 2,
      kind: "info",
      tone: "stage",
      art: () => ({ kind: "video", src: "/video/science.mp4" }),
      title: "Said out loud, the same words do more.",
      // The finding as v1 words it (content.ts COPY.paywall.science); the source is credited as "Based on".
      body: "People who *heard* a pitch rated the speaker as smarter than people who *read* it. The words were the same.",
      source: "Based on: Schroeder & Epley, Psychological Science, 2015",
    },

    /* ---------- 3 · What you've tried ---------- */
    {
      id: "tried",
      act: 3,
      kind: "multi",
      key: "tried",
      title: "What have you already tried to fix it?",
      sub: "Pick everything you’ve done.",
      none: "none",
      opts: TRIED,
    },
    {
      id: "aloud",
      act: 3,
      kind: "single",
      key: "aloud",
      title: "When did you last practise something out loud and listen back?",
      opts: [
        { v: "week", t: "This week" },
        { v: "months", t: "A few months ago" },
        { v: "years", t: "Years ago" },
        { v: "never", t: "Never" },
      ],
    },
    {
      id: "method",
      act: 3,
      kind: "info",
      tone: "light",
      art: () => ({ kind: "demo" }),
      title: ({ a }) =>
        ["never", "years"].includes(str(a, "aloud"))
          ? "You’ve been preparing in silence for something that happens out loud."
          : "Out loud is the only place this gets fixed.",
      body: ({ a }) => TRIED_GAP[list(a, "tried").find((t) => t !== "none") ?? "none"],
      sequence: ["Say it", "Hear it back", "Say it again"],
    },

    /* ---------- 4 · Next time ---------- */
    ...closingSteps(4),
    {
      id: "commit",
      act: 4,
      kind: "hold",
      title: ({ name }) => withName(name, "One thing before we build your plan."),
      line: "Next time, I say it.",
      hint: "Press and hold",
      done: "Committed",
    },
    {
      id: "loader",
      act: 4,
      kind: "loader",
      title: ({ name }) => (name ? `Building ${name}’s plan` : "Building your plan"),
      steps: ({ a }) => [
        `Going over what happened ${WHERE[str(a, "where")]?.in ?? "in that moment"}`,
        `Choosing drills for a ${soundGoal(a)} voice`,
        `Fitting them into ${minutes(a)} minutes a day`,
        hasNext(a) ? `Timing it for ${nextYour(a)}` : "Planning your first 4 weeks",
      ],
    },
    {
      id: "email",
      act: 4,
      kind: "email",
      title: ({ name }) => withName(name, "Where should we send your plan?"),
      sub: "We’ll only use it to save your plan. No spam.",
      cta: "Show my plan",
    },
    { id: "result", act: 4, kind: "result" },
    { id: "paywall", act: 4, kind: "paywall" },
  ],
};
