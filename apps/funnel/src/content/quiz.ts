/**
 * Quiz content: every screen, option, point and copy string.
 * Source of truth: handoff/logic/quiz-prototype-v3.1.html (copy, order, points, branching).
 * Pictures per option come from handoff/design/source/*.dc.html (or HANDOFF.md "Suggested" for reused screens).
 */
import type {
  Answers,
  Ctx,
  EventKind,
  Goal,
  Option,
  ProfileKey,
  ScreenDef,
  ScreenId,
} from "../lib/quiz/types.ts";

export const STAGES: Record<1 | 2 | 3 | 4, string> = {
  1: "You",
  2: "How you sound",
  3: "What it costs",
  4: "Your plan",
};

export const GOAL_LABEL: Record<Goal, string> = {
  work: "work talks",
  interview: "job interviews",
  presentation: "public speaking",
  english: "speaking English clearly",
  friends: "talking with friends",
  dates: "dates",
  confidence: "feeling confident",
};

/** Opener hook by ad context (?ctx=…). [plain part, cobalt part] */
export const HOOK: Record<Ctx | "none", [string, string]> = {
  none: ["You’re smarter ", "than you sound."],
  work: ["You have the idea. ", "Does the room hear it?"],
  interview: ["Your answers are good. ", "Do they sound good?"],
  presentation: ["Your slides are ready. ", "Is your voice?"],
  english: ["Your English is good. ", "Does it sound as smart as you?"],
};

export const EVENT: Record<EventKind, string> = {
  interview: "interview",
  presentation: "presentation",
  review: "talk",
  conversation: "conversation",
  date: "date",
  speech: "speech",
};

export const EVENT_LABEL: Record<EventKind, string> = {
  interview: "Job interview",
  presentation: "Presentation",
  review: "Talk about job or pay",
  conversation: "Hard conversation",
  date: "Date",
  speech: "Speech",
};

export const READY: Record<EventKind, string> = {
  interview: "Interview-ready",
  presentation: "Presentation-ready",
  review: "Ready for your talk",
  conversation: "Ready for your conversation",
  date: "Date-ready",
  speech: "Speech-ready",
};

export const REM: Record<string, string> = {
  "5": "Easy",
  "10": "Normal",
  "15": "Serious",
  "20": "Intense",
};

export interface ProfileDef {
  name: string;
  tag: string;
  hear: string;
  truth: string;
  focus: [string, string, string, string];
  goals: [string, string];
}

export const PROFILES: Record<ProfileKey, ProfileDef> = {
  QE: {
    name: "The Quiet Expert",
    tag: "You know a lot, but you say little.",
    hear: "No opinion.",
    truth: "You think before you talk. Your ideas are often the best ones.",
    focus: [
      "Speaking up early",
      "Short, clear points",
      "Keeping the floor",
      "Practice for the big day",
    ],
    goals: ["Speak up in the first 10 minutes", "Keep talking until your point lands"],
  },
  RU: {
    name: "The Rusher",
    tag: "You have lots to say, but you say it fast.",
    hear: "Nervous. Hard to follow.",
    truth: "You think fast and have a lot to share.",
    focus: ["Slowing down and pausing", "Fewer “ums”", "Breathing", "Staying clear under pressure"],
    goals: ["Pause when it matters", "Say it once, be understood"],
  },
  SO: {
    name: "The Softener",
    tag: "You soften everything you say.",
    hear: "Not sure. Easy to talk over.",
    truth: "You’re kind and you care about others.",
    focus: [
      "Dropping “sorry” and “maybe”",
      "Sounding sure",
      "Handling interruptions",
      "Saying what you think",
    ],
    goals: ["Say it like you mean it", "Give your answer, not a maybe"],
  },
  OP: {
    name: "The Over-Preparer",
    tag: "Great with a script. Shaky without one.",
    hear: "Flat. Shaky with questions.",
    truth: "You’re careful and you prepare well.",
    focus: [
      "Making your voice lively",
      "Talking without a script",
      "Handling questions",
      "Telling stories",
    ],
    goals: ["Sound alive, not rehearsed", "Stay calm with surprise questions"],
  },
  L2: {
    name: "The Second-Language Self",
    tag: "Sharp in your language. Quieter in English.",
    hear: "Less smart than you are.",
    truth: "You’re just as smart in English. It just doesn’t show yet.",
    focus: [
      "Clear sounds",
      "The rhythm of English",
      "Handy phrases for meetings",
      "Thinking fast in English",
    ],
    goals: ["Be understood the first time", "Sound as smart as you are"],
  },
};

/** What listeners hear for a habit: [habit as said to the user, what people hear]. */
export const HEARD: Record<string, [string, string]> = {
  repeat: ["“Could you repeat that?”", "Your point didn’t land the first time."],
  sure: ["“Are you sure?”", "Doubt, even when you’re right."],
  sorry: ["Saying “sorry” first", "“It’s OK to take me less seriously.”"],
  uptalk: ["Statements that sound like questions", "A question, not a point."],
  fillers: ["“Um” and “like”", "You’re not sure what to say."],
  speed: ["Talking fast", "Nerves. And they miss your point."],
  fast: ["A fast voice", "Nerves. And they miss your point."],
  trail: ["Trailing off", "Your best part gets lost."],
  lookaway: ["Looking away", "You don’t believe it yourself."],
  rehearse: ["Practicing in your head", "Silence. Like you have no opinion."],
  blank: ["Going blank", "You know less than you really do."],
  flat: ["A flat voice", "You don’t care."],
  bored: ["“You sound bored”", "You don’t care."],
};

/**
 * Short chip labels for habits (result + plan "Now"). The design shows HEARD’s short form ("Practicing in your head");
 * picks without a HEARD entry get a short form here. Keyed "screen:value" because Q13 and Q15 share "nervous".
 */
export const HABIT_SHORT: Record<string, string> = {
  "Q15:sorrywhat": "“Sorry, what?”",
  "Q15:speakup": "“Can you speak up?”",
  "Q15:slowdown": "“Slow down a little”",
  "Q15:mean": "“What do you mean?”",
  "Q15:nervous": "“You seem nervous”",
  "Q13:quiet": "A quiet voice",
  "Q13:soft": "A soft voice",
  "Q13:nervous": "A nervous voice",
  "Q13:hard": "Hard to understand",
};

export const LANGS_PINNED: [string, string][] = [
  ["Spanish", "Español"],
  ["Portuguese", "Português"],
  ["Hindi", "हिन्दी"],
  ["Chinese", "中文"],
  ["Arabic", "العربية"],
  ["French", "Français"],
  ["German", "Deutsch"],
];

export const LANGS_ALL: string[] = [
  "Afrikaans",
  "Albanian",
  "Amharic",
  "Arabic",
  "Armenian",
  "Azerbaijani",
  "Bengali",
  "Bosnian",
  "Bulgarian",
  "Burmese",
  "Cantonese",
  "Catalan",
  "Chinese",
  "Croatian",
  "Czech",
  "Danish",
  "Dutch",
  "Estonian",
  "Farsi",
  "Filipino",
  "Finnish",
  "French",
  "Georgian",
  "German",
  "Greek",
  "Gujarati",
  "Hausa",
  "Hebrew",
  "Hindi",
  "Hungarian",
  "Icelandic",
  "Igbo",
  "Indonesian",
  "Italian",
  "Japanese",
  "Kannada",
  "Kazakh",
  "Khmer",
  "Korean",
  "Kurdish",
  "Lao",
  "Latvian",
  "Lithuanian",
  "Macedonian",
  "Malay",
  "Malayalam",
  "Mandarin",
  "Marathi",
  "Mongolian",
  "Nepali",
  "Norwegian",
  "Pashto",
  "Polish",
  "Portuguese",
  "Punjabi",
  "Romanian",
  "Russian",
  "Serbian",
  "Sinhala",
  "Slovak",
  "Slovenian",
  "Somali",
  "Spanish",
  "Swahili",
  "Swedish",
  "Tagalog",
  "Tamil",
  "Telugu",
  "Thai",
  "Turkish",
  "Ukrainian",
  "Urdu",
  "Uzbek",
  "Vietnamese",
  "Yoruba",
  "Zulu",
  "Other",
];

export const nonNative = (a: Answers) => a.Q6 === "no";

const Q4_OPTS: Record<Goal, [string, string][]> = {
  work: [
    ["Speaking up in meetings", "bubble-dots"],
    ["Leading my team", "megaphone"],
    ["Talking to my boss", "two-chairs"],
    ["Calls with clients", "headset"],
    ["Giving hard feedback", "bubble-bolt"],
  ],
  interview: [
    ["“Tell me about yourself”", "mirror"],
    ["Hard questions", "bubble-bolt"],
    ["Video interviews", "laptop-call"],
    ["Asking for more money", "handshake"],
    ["Small talk", "tea"],
  ],
  presentation: [
    ["Starting strong", "spotlight"],
    ["Keeping people interested", "masks"],
    ["Answering questions", "hand-to-ear"],
    ["Nerves before I start", "stopwatch"],
    ["Pitching an idea", "flipchart"],
  ],
  english: [
    ["Being understood the first time", "ear-waves"],
    ["Sounding as smart as I am", "book-sound"],
    ["Calls and video meetings", "laptop-call"],
    ["Small talk", "tea"],
    ["Thinking fast in English", "bubble-bolt"],
  ],
  friends: [
    ["Talking to new people", "bubbles-two"],
    ["Being heard in a group", "megaphone"],
    ["Making small talk", "tea"],
    ["Telling good stories", "book-sound"],
    ["Hard talks", "two-chairs"],
  ],
  dates: [
    ["First dates", "bubble-heart"],
    ["Keeping the conversation going", "bubbles-two"],
    ["Sounding relaxed", "tea"],
    ["Being playful", "masks"],
    ["Talking about myself", "mirror"],
  ],
  confidence: [
    ["Sounding sure", "bubble-check"],
    ["Speaking without practicing first", "mic-handheld"],
    ["Standing my ground", "trumpet"],
    ["Being taken seriously", "ribbon"],
    ["Saying sorry less", "bubble-star"],
  ],
};

export const SCREENS: Record<ScreenId, ScreenDef> = {
  Q1: {
    id: "Q1",
    stage: 1,
    type: "tiles",
    opts: [
      { v: "man", t: "Man" },
      { v: "woman", t: "Woman" },
    ],
  },
  Q2: {
    id: "Q2",
    stage: 1,
    type: "age",
    title: "How old are you?",
    opts: [
      { v: "18", t: "18–24" },
      { v: "25", t: "25–34" },
      { v: "35", t: "35–44" },
      { v: "45", t: "45–54" },
      { v: "55", t: "55–64" },
      { v: "65", t: "65+" },
    ],
  },
  Q3: {
    id: "Q3",
    stage: 1,
    type: "single",
    title: "What do you want to get better at?",
    opts: [
      { v: "work", t: "Work talks (meetings, calls)", img: "laptop-call" },
      { v: "interview", t: "Job interviews", img: "handshake" },
      { v: "presentation", t: "Public speaking and presentations", img: "podium" },
      { v: "english", t: "Speaking English clearly", img: "mouth-waves" },
      { v: "friends", t: "Talking with friends", img: "bubbles-two" },
      { v: "dates", t: "Dates", img: "bubble-heart" },
      { v: "confidence", t: "Feeling confident", img: "trophy" },
    ],
  },
  Q4: {
    id: "Q4",
    stage: 1,
    type: "multi",
    title: "What matters most to you?",
    sub: "Pick all that apply.",
    opts: (a) => Q4_OPTS[a.Q3 || "work"].map(([t, img], i) => ({ v: "m" + i, t, img })),
  },
  I1: { id: "I1", stage: 1, type: "info", title: "Great choice. This is where it counts." },
  Q5: {
    id: "Q5",
    stage: 1,
    type: "single",
    title: "What do you do?",
    opts: [
      { v: "ic", t: "I work for a company", img: "keyboard" },
      { v: "manager", t: "I manage people", img: "baton" },
      { v: "founder", t: "I run a business or sell", img: "target" },
      { v: "job", t: "I’m looking for a job", img: "paper-plane" },
      { v: "student", t: "I’m a student", img: "book-sound" },
      { v: "other", t: "Something else", img: "bubble-dots" },
    ],
  },
  I2: { id: "I2", stage: 1, type: "info", title: "Same words. Different result." },
  Q6: {
    id: "Q6",
    stage: 1,
    type: "single",
    title: "Is English your first language?",
    opts: [
      { v: "yes", t: "Yes", img: "bubble-check" },
      { v: "no", t: "No", img: "mouth-waves" },
      { v: "both", t: "I grew up with two languages", img: "bubbles-two" },
    ],
  },
  Q6a: {
    id: "Q6a",
    stage: 1,
    type: "lang",
    title: "What is your first language?",
    show: nonNative,
  },
  I3: { id: "I3", stage: 1, type: "info", title: "Same you. Smaller voice?", show: nonNative },

  Q7: {
    id: "Q7",
    stage: 2,
    type: "single",
    title: "When people talk in a group, you usually…",
    opts: [
      { v: "talk", t: "Talk a lot", img: "megaphone", p: { RU: 1 } },
      { v: "listen", t: "Listen", img: "hand-to-ear", p: { QE: 2 } },
      { v: "depends", t: "It depends", img: "masks" },
    ],
  },
  Q8: {
    id: "Q8",
    stage: 2,
    type: "statement",
    title: "Small talk makes me uncomfortable.",
    opts: [
      { v: "me", t: "That’s me", p: { QE: 1, SO: 1 }, s: 1 },
      { v: "some", t: "Sometimes", p: { QE: 1 } },
      { v: "no", t: "Not really" },
    ],
  },
  Q9: {
    id: "Q9",
    stage: 2,
    type: "single",
    title: "A conversation goes quiet. What do you do?",
    opts: [
      { v: "fill", t: "I talk to fill the silence", img: "waveform", p: { RU: 2 }, s: 1 },
      { v: "wait", t: "I wait, but it feels awkward", img: "hourglass", p: { SO: 1, QE: 1 }, s: 1 },
      { v: "fine", t: "I don’t mind the quiet", img: "tea" },
    ],
  },
  I4: { id: "I4", stage: 2, type: "info" },
  Q10: {
    id: "Q10",
    stage: 2,
    type: "statement",
    title: "I sound smarter when I write than when I talk.",
    opts: [
      { v: "me", t: "That’s me", p: { QE: 2, OP: 1 }, s: 1 },
      { v: "some", t: "Sometimes", p: { QE: 1 } },
      { v: "no", t: "Not really" },
    ],
  },
  Q11: {
    id: "Q11",
    stage: 2,
    type: "single",
    title: "Did you ever keep an idea to yourself, then hear someone else say it?",
    opts: [
      {
        v: "more",
        t: "Yes, more than once",
        p: { QE: 2 },
        s: 1,
        sheet: {
          title: "Ouch. That hurts.",
          body: "Good news: you can fix this. ",
          em: "Your plan starts here.",
          scene: "/img/scenes/meeting-neg.webp",
          alt: "At a meeting, a man presents an idea while the woman who had it sits quietly",
          backdrop: "cool",
        },
      },
      { v: "once", t: "Once or twice", p: { QE: 1 }, s: 1 },
      { v: "no", t: "No" },
    ],
  },
  Q12: {
    id: "Q12",
    stage: 2,
    type: "single",
    title: "Someone talks over you. What do you do?",
    opts: [
      { v: "stop", t: "I stop talking", img: "bubble-dots", p: { SO: 2 }, s: 1 },
      { v: "give", t: "I try, then give up", img: "bubble-bolt", p: { SO: 1, RU: 1 }, s: 1 },
      { v: "louder", t: "I keep talking, louder", img: "megaphone", p: { RU: 1 }, s: 1 },
      { v: "hold", t: "I keep talking, calmly", img: "mic-handheld" },
      { v: "rare", t: "It doesn’t happen much", img: "bubble-check" },
    ],
  },
  I5: { id: "I5", stage: 2, type: "info" },
  Q13: {
    id: "Q13",
    stage: 2,
    type: "chips",
    max: 2,
    title: "How would a friend describe your voice?",
    sub: "Pick up to 2.",
    opts: (a) => {
      const base: Option[] = [
        { v: "quiet", t: "Quiet", p: { QE: 1 }, s: 1 },
        { v: "fast", t: "Fast", p: { RU: 2 }, s: 1 },
        { v: "flat", t: "Flat", p: { OP: 2 }, s: 1 },
        { v: "soft", t: "Soft", p: { SO: 1 }, s: 1 },
        { v: "nervous", t: "Nervous", p: { OP: 1, SO: 1 }, s: 1 },
        { v: "clear", t: "Clear" },
        { v: "warm", t: "Warm" },
      ];
      return nonNative(a)
        ? base.concat({ v: "hard", t: "Hard to understand sometimes", p: { L2: 2 }, s: 1 })
        : base;
    },
  },
  I6: { id: "I6", stage: 2, type: "info", title: "You’ve never really heard your own voice." },
  Q14: {
    id: "Q14",
    stage: 2,
    type: "single",
    title: "Have you ever listened to a recording of your voice?",
    opts: [
      {
        v: "hated",
        t: "Yes, and I hated it",
        img: "recorder",
        sheet: {
          title: "Almost everyone does.",
          body: "",
          em: "It gets easier after a few times.",
          scene: "/img/objects/recorder.webp",
          alt: "",
          backdrop: "warm",
        },
      },
      { v: "ok", t: "Yes, it was OK", img: "headphones" },
      { v: "no", t: "Not really", img: "cassette" },
      { v: "avoid", t: "I avoid it", img: "masks" },
    ],
  },
  Q15: {
    id: "Q15",
    stage: 2,
    type: "multi",
    title: "What have people told you?",
    sub: "Pick all that apply.",
    opts: [
      { v: "sorrywhat", t: "“Sorry, what?”", p: { RU: 1, L2: 1 }, s: 1 },
      { v: "repeat", t: "“Could you repeat that?”", p: { L2: 2, SO: 1 }, s: 1 },
      { v: "speakup", t: "“Can you speak up a bit?”", p: { QE: 2 }, s: 1 },
      { v: "slowdown", t: "“Slow down a little”", p: { RU: 2 }, s: 1 },
      { v: "mean", t: "“What do you mean?”", p: { RU: 1, OP: 1 }, s: 1 },
      { v: "sure", t: "“Are you sure?”", p: { SO: 2 }, s: 1 },
      { v: "nervous", t: "“You seem nervous”", p: { OP: 1, RU: 1 }, s: 1 },
      { v: "none", t: "No one says anything", x: true },
    ],
  },
  Q16: {
    id: "Q16",
    stage: 2,
    type: "multi",
    title: "What do you catch yourself doing?",
    sub: "Pick all that apply.",
    opts: [
      { v: "sorry", t: "Saying “sorry” before I talk", img: "palm", p: { SO: 2 }, s: 1 },
      {
        v: "uptalk",
        t: "Making statements sound like questions",
        img: "question",
        p: { SO: 2 },
        s: 1,
      },
      { v: "fillers", t: "Saying “um” and “like” a lot", img: "dots", p: { RU: 1 }, s: 1 },
      { v: "speed", t: "Talking faster when people look at me", img: "ff", p: { RU: 2 }, s: 1 },
      { v: "trail", t: "Trailing off at the end", img: "trend", p: { SO: 1, QE: 1 }, s: 1 },
      { v: "lookaway", t: "Looking away when I talk", img: "eyeSlash", p: { SO: 1 }, s: 1 },
      {
        v: "rehearse",
        t: "Practicing in my head until it’s too late",
        img: "loop",
        p: { QE: 2 },
        s: 1,
      },
      { v: "blank", t: "Going blank on surprise questions", img: "dashed", p: { OP: 2 }, s: 1 },
    ],
  },
  I7: { id: "I7", stage: 2, type: "info" },
  Q17: {
    id: "Q17",
    stage: 2,
    type: "single",
    title: "You know what you want to say, but the words don’t come. How often?",
    opts: [
      { v: "often", t: "Often", img: "bubble-dots", p: { L2: 1, OP: 1 }, s: 1 },
      { v: "some", t: "Sometimes", img: "hourglass", p: { L2: 1 } },
      { v: "rare", t: "Rarely", img: "bubble-check" },
    ],
  },

  Q18: {
    id: "Q18",
    stage: 3,
    type: "single",
    title: "It’s your turn to speak in front of people. How do you feel?",
    opts: [
      { v: "excited", t: "Excited", img: "spotlight" },
      { v: "calm", t: "Calm", img: "tea" },
      { v: "ok", t: "A bit nervous, but OK", img: "metronome", p: { RU: 1 } },
      {
        v: "very",
        t: "Very nervous. Shaky voice, blank mind",
        img: "stopwatch",
        p: { OP: 2, RU: 1 },
        s: 1,
      },
      { v: "out", t: "I try to get out of it", img: "masks", p: { QE: 2 }, s: 1 },
    ],
  },
  I8: { id: "I8", stage: 3, type: "info" },
  Q19: {
    id: "Q19",
    stage: 3,
    type: "single",
    title: "Last month, how many times did you stay quiet when you had something to say?",
    opts: [
      { v: "never", t: "Never", img: "bubble-check" },
      { v: "low", t: "1–3 times", img: "hourglass" },
      { v: "mid", t: "4–10 times", img: "bubble-dots", p: { QE: 1 } },
      { v: "high", t: "Too many to count", img: "gong", p: { QE: 2 } },
    ],
  },
  I9: { id: "I9", stage: 3, type: "stat" },
  Q20: {
    id: "Q20",
    stage: 3,
    type: "single",
    title: "Do you have a big moment coming up?",
    opts: [
      { v: "interview", t: "A job interview", img: "handshake" },
      { v: "presentation", t: "A presentation", img: "flipchart" },
      { v: "review", t: "A talk about my job or pay", img: "two-chairs" },
      { v: "conversation", t: "A hard conversation", img: "bubble-bolt" },
      { v: "date", t: "A date", img: "bubble-heart" },
      { v: "speech", t: "A speech at a wedding or party", img: "mic-handheld" },
      { v: "none", t: "No, I just want to get better", img: "target" },
    ],
  },
  Q20a: {
    id: "Q20a",
    stage: 3,
    type: "date",
    title: "When is it?",
    sub: "We’ll plan backwards from that day.",
    show: (a) => !!a.Q20 && a.Q20 !== "none",
  },
  I10: { id: "I10", stage: 3, type: "info" },

  Q21: {
    id: "Q21",
    stage: 4,
    type: "chips",
    max: 2,
    title: "How do you want to sound?",
    sub: "Pick up to 2.",
    opts: [
      "Calm",
      "Clear",
      "Confident",
      "Warm",
      "Convincing",
      "Strong",
      "Friendly",
      "Relaxed",
      "Smart",
      "Interesting",
      "Natural",
    ].map((t) => ({ v: t.toLowerCase(), t })),
  },
  Q22: {
    id: "Q22",
    stage: 4,
    type: "time",
    title: "How much time can you practice each day?",
    sub: "A little every day works better than a lot once a week.",
    opts: [
      { v: "5", t: "Easy" },
      { v: "10", t: "Normal" },
      { v: "15", t: "Serious" },
      { v: "20", t: "Intense" },
    ],
  },
  LOAD: { id: "LOAD", stage: 4, type: "loader" },
  EMAIL: { id: "EMAIL", stage: 4, type: "email" },
  CONSENT: { id: "CONSENT", stage: 4, type: "consent" },
  RESULT: { id: "RESULT", stage: 4, type: "result" },
  PLAN: { id: "PLAN", stage: 4, type: "plan" },
  I11: { id: "I11", stage: 4, type: "sequence" },
};

export const ORDER: ScreenId[] = [
  "Q1",
  "Q2",
  "Q3",
  "Q4",
  "I1",
  "Q5",
  "I2",
  "Q6",
  "Q6a",
  "I3",
  "Q7",
  "Q8",
  "Q9",
  "I4",
  "Q10",
  "Q11",
  "Q12",
  "I5",
  "Q13",
  "I6",
  "Q14",
  "Q15",
  "Q16",
  "I7",
  "Q17",
  "Q18",
  "I8",
  "Q19",
  "I9",
  "Q20",
  "Q20a",
  "I10",
  "Q21",
  "Q22",
  "LOAD",
  "EMAIL",
  "CONSENT",
  "RESULT",
  "PLAN",
  "I11",
];

export function optsOf(id: ScreenId, a: Answers): Option[] {
  const o = SCREENS[id].opts;
  return typeof o === "function" ? o(a) : (o ?? []);
}
