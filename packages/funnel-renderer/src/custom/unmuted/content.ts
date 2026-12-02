/**
 * Unmuted's copy and option lists that its custom blocks read, ported word for word from the v1
 * funnel (apps/funnel/src/funnels/v1/content.ts), because the renderer never imports an app. The
 * rest of v1's copy lives in the block definition, where an editor can change it.
 *
 * Source checks for the science lines and the leaders' likeness are tracked in v1's content.ts:
 * the same "verify before launch" notes apply here.
 */

/** An option as v1 lists it: value, label, and the picture some screens show with it. */
export interface UnmutedOption {
  v: string;
  t: string;
  /** Object illustration name in /img/objects (no extension). */
  img?: string;
  /** Larger picture (a site path). */
  art?: string;
}

/** The last time speaking didn't go well (v1 screen 3). */
export const SITUATIONS: UnmutedOption[] = [
  { v: "work", t: "At work or in a meeting", img: "laptop-call" },
  { v: "presentation", t: "During a presentation", img: "podium" },
  { v: "interview", t: "In a job interview", img: "handshake" },
  { v: "new_people", t: "Talking to someone new", img: "bubbles-two" },
  { v: "casual", t: "In a casual conversation", img: "tea" },
  { v: "english", t: "Speaking English", img: "mouth-waves" },
  { v: "other", t: "Other situations", img: "bubble-dots" },
];

/** The dating situation, worded for the gender picked on the first screen. */
export const DATING_OPTION: Record<"man" | "woman", UnmutedOption> = {
  man: { v: "dating", t: "Talking to a girl", img: "bubble-heart" },
  woman: { v: "dating", t: "Talking to a guy", img: "bubble-heart" },
};

/** What was hard then (v1 screen 4). */
export const DIFFICULTIES: UnmutedOption[] = [
  { v: "words", t: "Finding the right words" },
  { v: "fast", t: "Speaking too fast" },
  { v: "train", t: "Losing my train of thought" },
  { v: "pronunciation", t: "Pronunciation & accent" },
  { v: "clearly", t: "Expressing ideas clearly" },
  { v: "nervous", t: "Feeling nervous" },
  { v: "quick", t: "Responding quickly" },
  { v: "fluent", t: "Speaking fluently" },
];

export const PERSONALITIES: UnmutedOption[] = [
  { v: "extrovert", t: "Extrovert", art: "/img/options/kind/extrovert.webp?v=1" },
  { v: "introvert", t: "Introvert", art: "/img/options/kind/introvert.webp?v=1" },
  { v: "both", t: "A bit of both", art: "/img/options/kind/ambivert.webp?v=1" },
];

/** The leaders to pick from; only what the plan recap shows of them. */
export const LEADERS: { v: string; name: string; img: string }[] = [
  { v: "jobs", name: "Steve Jobs", img: "/img/leaders/jobs.webp?v=1" },
  { v: "obama", name: "Barack Obama", img: "/img/leaders/obama.webp?v=1" },
  { v: "brown", name: "Brené Brown", img: "/img/leaders/brown.webp?v=1" },
  { v: "hart", name: "Kevin Hart", img: "/img/leaders/hart.webp?v=1" },
  { v: "rowling", name: "J.K. Rowling", img: "/img/leaders/rowling.webp?v=1" },
  { v: "mcconaughey", name: "Matthew McConaughey", img: "/img/leaders/mcconaughey.webp?v=1" },
  { v: "robbins", name: "Tony Robbins", img: "/img/leaders/robbins.webp?v=1" },
  { v: "williams", name: "Serena Williams", img: "/img/leaders/williams.webp?v=1" },
  { v: "nadella", name: "Satya Nadella", img: "/img/leaders/nadella.webp?v=1" },
];

export const VOICE_NOW: UnmutedOption[] = [
  { v: "quiet", t: "Quiet" },
  { v: "fast", t: "Fast" },
  { v: "flat", t: "Flat" },
  { v: "soft", t: "Soft" },
  { v: "nervous", t: "Nervous" },
  { v: "clear", t: "Clear" },
  { v: "warm", t: "Warm" },
  { v: "loud", t: "Loud" },
];

export const VOICE_GOAL: UnmutedOption[] = [
  { v: "calm", t: "Calm" },
  { v: "clear", t: "Clear" },
  { v: "confident", t: "Confident" },
  { v: "warm", t: "Warm" },
  { v: "convincing", t: "Convincing" },
  { v: "strong", t: "Strong" },
  { v: "friendly", t: "Friendly" },
  { v: "relaxed", t: "Relaxed" },
  { v: "smart", t: "Smart" },
  { v: "interesting", t: "Interesting" },
  { v: "natural", t: "Natural" },
];

/** The minutes dials' names, by minutes a day (a dial without one shows only its number). */
export const MINUTES_LABELS: Record<number, string> = {
  5: "Easy",
  10: "Normal",
  15: "Serious",
  20: "Intense",
};

/**
 * The science screen's line, chosen by `scienceQuote`. The lines are the owner's copy, not
 * quotes: they render without quotation marks and the source reads "Based on: …".
 */
export const SCIENCE_QUOTES: Record<string, { quote: string; source: string }> = {
  interview: {
    quote: "The right words can make all the difference in an interview.",
    source: "Schroeder & Epley · Harvard, 2015",
  },
  meetings: {
    quote: "Your ideas deserve to be heard clearly in every meeting.",
    source: "Reitz & Edmondson · Harvard, 2024",
  },
  presentations: {
    quote: "Great ideas matter. So does how you deliver them.",
    source: "LeVasseur & Munz · BCCA, 2025",
  },
  small_talk: {
    quote: "Good conversations start with expressing yourself naturally.",
    source: "Sandstrom & Boothby · JSPR, 2021",
  },
  words: {
    quote: "You shouldn’t have to struggle to express what you already know.",
    source: "Burke et al. · JML, 1991",
  },
  fast: {
    quote: "Being understood matters just as much as having something to say.",
    source: "Journal of Nonverbal Behavior, 2024",
  },
  pronunciation: {
    quote: "Your accent doesn’t define your ability to communicate clearly.",
    source: "Chau & Huensch · SSLA, 2025",
  },
  dating: {
    quote: "Talking to someone you like changes your voice. Practice keeps it sounding like you.",
    source: "Hughes, Farley & Rhodes · Journal of Nonverbal Behavior, 2010",
  },
};

export type Archetype = "rusher" | "quiet_expert" | "over_explainer" | "mumbler" | "monotone";

/** The speaking profiles the plan recap names. */
export const ARCHETYPES: Record<
  Archetype,
  { name: string; tag: string; habits: [string, string] }
> = {
  rusher: {
    name: "The Rusher",
    tag: "You have lots to say, but you say it fast.",
    habits: ["A fast voice", "“Um” and “like”"],
  },
  quiet_expert: {
    name: "The Quiet Expert",
    tag: "You know the answer. The room doesn’t hear it.",
    habits: ["A quiet voice", "Giving up the floor"],
  },
  over_explainer: {
    name: "The Over-Explainer",
    tag: "Your point is great. It just arrives late.",
    habits: ["Long answers", "Saying it twice"],
  },
  mumbler: {
    name: "The Mumbler",
    tag: "Smart ideas, swallowed words.",
    habits: ["Unclear words", "Trailing off"],
  },
  monotone: {
    name: "The Monotone",
    tag: "Clear words, flat delivery.",
    habits: ["A flat voice", "Too few pauses"],
  },
};

/** The plan recap's portrait, by gender (a woman's when none was picked). */
export const PORTRAIT: Record<"man" | "woman", string> = {
  man: "/img/people/p-man-mid.webp?v=2",
  woman: "/img/people/p-woman-blonde-mid.webp?v=2",
};

/** Copy the custom blocks draw themselves. `{x}` is filled by the block, never by the visitor. */
export const COPY = {
  science: { basedOn: "Based on:" },
  ownVoice: {
    figure:
      "What you hear inside your head is deeper and fuller than what others hear through the air.",
    inner: { pill: "What you hear", cap: "Inside your head", foot: "Deeper, fuller" },
    outer: { pill: "What they hear", cap: "Through the air", foot: "The real you" },
  },
  quietCost: { label: "{n} times a year" },
  friend: {
    says: "“If I had to describe how you sound, I’d say… *{words}*”",
    empty: "…",
    alt: "A friend thinking about how you sound",
    photo: "/img/people/p-woman-young.webp?v=2",
  },
  minutes: {
    group: "Minutes of practice a day",
    min: "min",
    aria: "{min} minutes a day, {label}",
    ariaBare: "{min} minutes a day",
  },
  predict: {
    sub: "Speak clearly and confidently by {date} with the Unmuted plan",
    start: "Now",
    end: "New skill",
    today: "Today",
    weeks: "{n} weeks",
    caption: "Based on {min} minutes of practice a day.",
  },
  plan: {
    chartCaption: "Your confidence level",
    now: "Now",
    after: "After {n} weeks",
    week: "Week {n}",
    profileTitle: "Your speaking profile",
    factsTitle: "What you told us",
    youre: "You’re",
    habits: "Habits to change first",
  },
  consent: {
    title: "Cookies for measurement",
    body: "We use cookies to measure which ads bring people here and to improve the quiz.",
    accept: "Accept",
    decline: "Decline",
    terms: "Terms",
    privacy: "Privacy",
  },
};

/** `{name}` placeholders in the copy above, filled with block-computed values. */
export function fill(text: string, values: Record<string, string | number>): string {
  return text.replace(/\{(\w+)\}/g, (match, key: string) =>
    Object.hasOwn(values, key) ? String(values[key]) : match,
  );
}
