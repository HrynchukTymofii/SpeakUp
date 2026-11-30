/**
 * Copy for the quiz screens that isn't a question/option (those are in quiz.ts).
 * Markup: *cobalt emphasis*, **bold**, {placeholders}. Edit freely; screens only read from here.
 * Source: handoff prototype (copy wins) + design sources (labels, captions).
 */

export const COMMON = {
  continue: "Continue",
  continueCount: "Continue · {n}",
  terms: "Terms",
  privacy: "Privacy",
  privacyPolicy: "Privacy Policy",
};

export const OPENER = {
  chip: "3-minute quiz",
  tiles: {
    man: { label: "Man", alt: "A smiling man with curly brown hair" },
    woman: { label: "Woman", alt: "A smiling woman with blonde hair" },
  },
  ageNotice: "You must be 18 or older.",
};

export const STATEMENT = {
  label: "Is this you?",
  /** Decorative overheard line next to the quote, per statement screen. */
  overheard: { Q8: "So… any plans for the weekend?" } as Record<string, string>,
};

export const Q7_SCENE = {
  src: "/img/scenes/group-man.webp",
  alt: "A young man telling a story while friends laugh around him",
};

export const MULTI = {
  none: "None of these",
  or: "Or",
  stutter: "I stutter or stammer",
};

export const FRIEND = {
  portrait: "/img/people/p-woman-young.webp",
  alt: "A smiling friend with wavy brown hair",
  says: "“If I had to describe how you sound, I’d say *{words}*”",
  empty: "…",
};

export const LANGUAGE = {
  search: "Search languages",
  placeholder: "Type to search",
  results: "Results",
  mostPicked: "Most picked",
  all: "All languages",
  useTyped: "Use “{text}”",
};

export const DATE = {
  /** [days from today, label]. "Later" shows a "+" on its date. */
  quick: [
    [5, "This week"],
    [14, "In 2 weeks"],
    [30, "In a month"],
    [45, "Later"],
  ] as [number, string][],
  pick: "Pick a date",
  field: "Date",
};

export const TIME = { min: "min", aria: "{min} minutes, {label}" };

/* ---------- Info screens ---------- */

export const I1 = {
  title: "Great choice. This is where it counts.",
  body: {
    work: "Big career moments happen in meetings. People remember who spoke, and how it sounded.",
    interview: "Interviewers decide fast. They decide by ear. Good answers need to sound good too.",
    presentation: "People forget slides. They remember how you made them feel. That’s your voice.",
    english: "You don’t need perfect English. You need English that shows who you really are.",
    friends: "People decide how they feel about you fast. Your tone does it before your words do.",
    dates:
      "On a date, how you sound says more than what you say. Warm, calm and sure goes a long way.",
    confidence: "Confidence isn’t just a feeling. It’s a sound. And you can practice a sound.",
  } as Record<string, string>,
};

export const I2 = {
  figure: "Listeners rated the spoken pitch higher than the written one",
  read: "Read it",
  heard: "Heard it",
  meter: "Seemed smart",
  title: "Same words. Different result.",
  body: "In a study, some people *heard* job pitches. Others **read** the exact same words. The ones who heard them thought the speaker was smarter.",
  jobSeeker: " They also wanted to hire them more.",
  kicker: "Like it or not, people judge how smart you are by how you sound.",
  source: "Schroeder & Epley, Psychological Science, 2015",
};

export const I3 = {
  title: "Same you. Smaller voice?",
  yourLanguage: "your language",
  yourLanguageCap: "Your language",
  english: "English",
  body: "In {lang}, you’re quick and funny. In English, some of that gets lost. **That’s not about how smart you are.** It’s a skill. You can learn it.",
};

export const I4 = {
  listen: {
    title: "Being quiet is OK. Being unseen is not.",
    body: [
      "Listeners often have the best ideas. But nobody can use an idea they never hear.",
      "You don’t need to talk more. You need your words to land.",
    ],
  },
  talk: {
    title: "Talking is OK. Getting lost is not.",
    body: [
      "When you fill every gap, people stop listening closely.",
      "The trick is to make the important part stand out.",
    ],
  },
  depends: {
    title: "You can switch. That’s rare.",
    body: ["Now let’s make sure the strong you shows up when it matters."],
  },
};

export const I5 = {
  you: "You",
  stop: {
    title: "Each time you stop, people learn something.",
    body: "They learn your point can wait. No one means it. Groups just follow the most sure voice.",
    strong:
      "The good news? This changes fast. Keep going calmly a few times, and people start to wait for you.",
    badge: "hourglass",
  },
  louder: {
    title: "Louder wins the moment. Not the room.",
    body: "Talking over someone works for a second. But people remember it as tense, not strong.",
    strong: "Calm and steady keeps the floor longer. That’s something you can practice.",
    badge: "megaphone",
  },
  hold: {
    title: "You keep the floor. Most people can’t.",
    body: "Now let’s make your words hit harder.",
    strong: "",
    badge: "trophy",
  },
};

export const I6 = {
  figure: "Inside your head your voice sounds deeper; other people hear it through the air",
  inner: { pill: "What you hear", cap: "From inside your head", foot: "Deeper, fuller" },
  outer: { pill: "What they hear", cap: "Through the air", foot: "The real you" },
  title: "You’ve never really heard your own voice.",
  body: "You hear yourself from inside your head. It sounds deeper to you. Everyone else hears it through the air. That’s why recordings sound weird. And why you may not know how you really sound.",
  kicker: "Unmuted shows you what others hear.",
};

export const I7 = {
  title: "This is what people hear.",
  titleNone: "Most people never hear this.",
  listeners: "Listeners hear",
  outro: "These aren’t who you are. They’re habits. *And habits can change.*",
  none: "People rarely tell you how you sound. You see it in who gets picked to speak, and who doesn’t.",
};

export const I8 = {
  nervous: {
    tag: "Breathe, then speak",
    title: "That’s not weakness. Your body is trying to protect you.",
    body: "A fast heartbeat before speaking is normal. You can’t turn it off. But you can train it, with breathing, pace and practice.",
  },
  excited: {
    tag: "Aim the energy",
    title: "Love that energy.",
    body: "Excitement and nerves feel almost the same in your body. You already enjoy the moment. Now let’s aim that energy so people feel it too.",
  },
  calm: {
    tag: "Already steady",
    title: "You’re ahead already.",
    body: "Staying calm is the hardest part. You have some of it. We’ll build on that.",
  },
};

export const I9 = {
  never: {
    title: "Great. Let’s keep it that way.",
    body: "It’s best to practice *before the big moment*, not after.",
  },
  label: "{count} moments a year",
  more: "More than 120",
  upTo: "Up to {n}",
  caption: "times a year your best ideas stay in your head.",
  change: "Let’s change that.",
  kicker: "People don’t remember who had the idea. They remember who said it.",
  footnote: "Your answer × 12 months.",
};

export const I10 = {
  weekdays: ["M", "T", "W", "T", "F", "S", "S"],
  rangeEvent: "Today → {date}",
  noEventMonth: "Your first 28 days",
  noEventRange: "Day 1 → Day 28",
  session: "A session",
  yourEvent: "Your {event}",
  goal: "Goal",
  figureEvent: "{days} days from today to your {event} on {date}",
  figureNone: "A 28-day plan with day 28 marked as your goal",
  title: "{days} {daysWord}. That’s enough time.",
  body: "That’s {days} short {practices} before your {event}. Not to become someone else. *To sound like you, on a good day.*",
  titleNone: "No deadline? Even better.",
  bodyNone: "*Practice works best before it matters.*",
};

/* ---------- End of the quiz ---------- */

export const LOADER = {
  title: "Making your plan",
  factLabel: "From the research",
  fact: "People who *hear* you speak think you’re smarter than people who only read your words.",
  factSource: "Schroeder & Epley, 2015",
  quick: "Quick question",
  replay: {
    q: "Do you replay talks in your head afterwards?",
    options: ["Often", "Sometimes", "Rarely"],
  },
  warm: { q: "Would a 2-minute warm-up before big calls help?", options: ["Yes", "No"] },
};

export const EMAIL = {
  yourResults: "Your results",
  ready: "Ready · 1 step away",
  title: "Your results are ready.",
  sub: "Enter your email to see them.",
  label: "Email",
  placeholder: "you@example.com",
  privacy: "We’ll only use it to save your plan. No spam.",
  cta: "Show my results",
  saving: "Saving…",
  invalid: "Please check your email.",
  failed: "That didn’t work. Check your connection and try again.",
  didYouMean: "Did you mean *{domain}*?",
  legal: "By continuing you agree to the",
  and: "and",
  domains: ["gmail.com", "icloud.com", "outlook.com", "yahoo.com"],
  /** Common domain typos → fix offered under the field. */
  typos: {
    "gmial.com": "gmail.com",
    "gmai.com": "gmail.com",
    "gmail.co": "gmail.com",
    "gamil.com": "gmail.com",
    "gnail.com": "gmail.com",
    "gmail.con": "gmail.com",
    "icloud.co": "icloud.com",
    "iclod.com": "icloud.com",
    "hotmial.com": "hotmail.com",
    "hotmail.co": "hotmail.com",
    "outlok.com": "outlook.com",
    "yahoo.co": "yahoo.com",
    "yaho.com": "yahoo.com",
  } as Record<string, string>,
};

export const TIPS = {
  title: "Want short speaking tips?",
  body: "One email a week. Stop anytime.",
  yes: "Yes, please",
  no: "No thanks",
};

export const RESULT = {
  label: "Your profile",
  youre: "You’re",
  withABit: "with a bit of **{name}**",
  showed: "You showed *{n} of {max}* signs we look for.",
  levels: ["Small", "Medium", "Big"] as const,
  gapAria: "Sound Gap: {level}",
  hear: "What people hear",
  truth: "What’s really true",
  habits: "Habits to change first",
  writeGap: "You said you sound *smarter when you write*. That’s the gap.",
  footnote:
    "This is based on your answers. In your first session, Unmuted listens to your voice and makes it more exact.",
  cta: "See my plan",
};

export const PLAN = {
  minutes: "{min} min a day",
  sound: "Sound {tones}",
  focus: "Focus: {focus}",
  startsToday: " · Starts today",
  includes: "**Includes:** a 2-minute warm-up before big calls",
  sprintNote: "We suggest 10 min a day until your {event}.",
  cta: "Get my plan",
  now: "Now",
  goal: "Goal",
  today: "Today",
  todayDate: "Today, {date}",
  path: "Your path from now to your goal on {date}",
};

export const GOALS = { line: "By {date}:", cta: "See my plan options" };

export const ERRORS = {
  crash: {
    title: "Something went wrong.",
    body: "Your answers are saved. Try again, and you’ll pick up where you left off.",
  },
  notFound: {
    title: "This page doesn’t exist.",
    body: "The link may be old or mistyped. Your quiz is still here.",
  },
  retry: "Try again",
  backToQuiz: "Back to the quiz",
  startOver: "Start over",
};
