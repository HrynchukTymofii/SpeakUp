/**
 * Questions both v3 funnels end on (what was tried, the next moment, the goal voice, minutes a day) and what is
 * read from them: the goal as words, the plan's date. Both funnels store them under the same keys, so the result
 * and paywall code is shared.
 */
import { joinAnd, list, str } from "./engine.ts";
import type { Answers, Opt, Step } from "./types.ts";

export const TRIED: Opt[] = [
  { v: "videos", t: "Watching videos about speaking" },
  { v: "head", t: "Rehearsing in my head" },
  { v: "notes", t: "Writing scripts and notes" },
  { v: "course", t: "A course, class or coach" },
  { v: "avoid", t: "Avoiding the situations" },
  { v: "none", t: "Nothing yet" },
];

/** Why each earlier attempt didn't settle it: one line for the method screen and the paywall. */
export const TRIED_GAP: Record<string, string> = {
  videos: "Videos tell you about speaking. They can’t hear you.",
  head: "Rehearsing in your head feels like practice, but your voice never gets the repetitions.",
  notes: "Notes help you know what to say. They don’t train saying it.",
  course: "A class gives you an hour a week. A habit needs minutes a day.",
  avoid: "Avoiding the room works until the room matters.",
  none: "This is the missing piece: saying it out loud and hearing it back.",
};

export const NEXT: Opt[] = [
  { v: "meeting", t: "A meeting", pic: "laptop-call" },
  { v: "presentation", t: "A presentation or talk", pic: "podium" },
  { v: "interview", t: "A job interview", pic: "handshake" },
  { v: "hard", t: "A hard conversation", pic: "bubble-bolt" },
  { v: "date", t: "A date", pic: "bubble-heart" },
  { v: "social", t: "Meeting new people", pic: "bubbles-two" },
  { v: "none", t: "Nothing set, I just want to be ready", pic: "target" },
];

/** "When is {the meeting}?" */
const NEXT_THE: Record<string, string> = {
  meeting: "the meeting",
  presentation: "the presentation",
  interview: "the interview",
  hard: "the conversation",
  date: "the date",
  social: "it",
};

/** "your plan for {your next meeting}". */
const NEXT_YOUR: Record<string, string> = {
  meeting: "your next meeting",
  presentation: "your presentation",
  interview: "your interview",
  hard: "your hard conversation",
  date: "your date",
  social: "the next person you meet",
};

export const WHEN: Opt[] = [
  { v: "week", t: "Within a week" },
  { v: "two", t: "In about two weeks" },
  { v: "month", t: "In about a month" },
  { v: "later", t: "Later, or no date yet" },
];
const WHEN_DAYS: Record<string, number> = { week: 7, two: 14, month: 28, later: 28 };

export const SOUND: Opt[] = [
  { v: "calm", t: "Calm" },
  { v: "clear", t: "Clear" },
  { v: "confident", t: "Confident" },
  { v: "warm", t: "Warm" },
  { v: "sharp", t: "Sharp" },
  { v: "natural", t: "Natural" },
  { v: "unhurried", t: "Unhurried" },
  { v: "persuasive", t: "Persuasive" },
];

export const MINUTES: Opt[] = [
  { v: "5", t: "5", d: "min" },
  { v: "10", t: "10", d: "min" },
  { v: "15", t: "15", d: "min" },
  { v: "20", t: "20", d: "min" },
];

/** Whether a real moment is ahead (not "nothing set"). */
export const hasNext = (a: Answers): boolean => !!NEXT_YOUR[str(a, "next")];

/** "your next meeting"; without one, "the moments that matter". */
export const nextYour = (a: Answers): string =>
  NEXT_YOUR[str(a, "next")] ?? "the moments that matter";

/** The goal voice ("calm and clear"); someone who skipped the question gets the most common goal. */
export function soundGoal(a: Answers): string {
  const picked = list(a, "sound")
    .map((v) => SOUND.find((o) => o.v === v)?.t.toLowerCase())
    .filter((t): t is string => !!t);
  return joinAnd(picked.length ? picked : ["clear", "confident"]);
}

export const minutes = (a: Answers): number => Number(str(a, "minutes") || "10");

/** Days until the plan's date: the moment when it has one, otherwise the first four weeks. */
export const planDays = (a: Answers): number =>
  hasNext(a) ? (WHEN_DAYS[str(a, "next_when")] ?? 28) : 28;

export function planDate(a: Answers, now = new Date()): Date {
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  d.setDate(d.getDate() + planDays(a));
  return d;
}

const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];
/** "January 17": written out by hand, so the server and every browser print the same text. */
export const fmtDate = (d: Date): string => `${MONTHS[d.getMonth()]} ${d.getDate()}`;

/** The closing questions, the same in both funnels; `act` is the funnel's last act. */
export function closingSteps(act: number): Step[] {
  return [
    {
      id: "next",
      act,
      kind: "single",
      key: "next",
      look: "cards",
      title: "What’s the next moment you want to be ready for?",
      opts: NEXT,
    },
    {
      id: "next_when",
      act,
      kind: "single",
      key: "next_when",
      showIf: (a) => hasNext(a),
      title: ({ a }) => `When is ${NEXT_THE[str(a, "next")] ?? "it"}?`,
      opts: WHEN,
    },
    {
      id: "sound",
      act,
      kind: "chips",
      key: "sound",
      title: ({ a }) =>
        hasNext(a) ? "In that moment, how do you want to sound?" : "How do you want to sound?",
      sub: "Pick up to two.",
      opts: SOUND,
      max: 2,
    },
    {
      id: "minutes",
      act,
      kind: "single",
      key: "minutes",
      look: "segments",
      title: "How many minutes a day can you give this?",
      sub: "A little every day works better than a lot once a week.",
      opts: MINUTES,
    },
  ];
}
