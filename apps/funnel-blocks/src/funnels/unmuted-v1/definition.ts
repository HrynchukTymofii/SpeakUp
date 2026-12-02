/**
 * The Unmuted v1 funnel as a block definition: the screens of apps/funnel's /v1
 * (apps/funnel/src/funnels/v1/content.ts, copied word for word; that funnel stays as it is) built
 * from blocks, the renderer's Unmuted custom blocks, and this app's system screens (the loader and
 * the paywall). Questions are asked under the renderer's UNMUTED_KEYS, the keys the custom blocks
 * and the system screens read; option values are v1's.
 *
 * Where v1 branches:
 *   - hero routes by gender to its own age and situation screens (the age photos and the dating
 *     option follow the gender; block variations can change labels and pictures, not add an option);
 *   - personality routes to the matching personality-fit variation;
 *   - quiet routes "Never" to quiet-never and every other count to quiet-cost (v1's visible());
 *   - leaders routes to the leader-line variation of the leader picked.
 *
 * Site image paths drop v1's `?v=` cache-busters, which a block image path doesn't take.
 */
import { UNMUTED_KEYS as K } from "@speakup/funnel-renderer/custom";
import { BlockFunnelDefinitionSchema, type BlockFunnelDefinition } from "@speakup/funnel-renderer";
import { UNMUTED_THEME } from "./theme";

/** v1's chapters (content.ts SECTIONS), the `section` of each screen. */
export const SECTIONS = {
  profile: "Profile",
  sound: "How you sound",
  heard: "How others hear you",
  plan: "Your plan",
} as const;

/** Keys v1 asks that no custom block or system screen reads (saved only, like v1). */
export const OWN_KEYS = { age: "age-range", native: "native-speaker" } as const;

/** Each v1 screen (apps/funnel/src/funnels/v1/types.ts ScreenId) and the node(s) that draw it. */
export const V1_SCREENS = {
  hero: ["hero"],
  age: ["age-man", "age-woman"],
  situation: ["situation-man", "situation-woman"],
  difficulties: ["difficulties"],
  science: ["science"],
  personality: ["personality"],
  personality_fit: ["personality-fit"],
  leaders: ["leaders"],
  leader_line: ["leader-line"],
  q_write: ["q-write"],
  q_repeat: ["q-repeat"],
  q_fillers: ["q-fillers"],
  own_voice: ["own-voice"],
  group: ["group"],
  talked_over: ["talked-over"],
  quiet: ["quiet"],
  quiet_cost: ["quiet-cost"],
  quiet_never: ["quiet-never"],
  native: ["native"],
  voice_now: ["voice-now"],
  voice_perception: ["voice-perception"],
  voice_goal: ["voice-goal"],
  minutes: ["minutes"],
  predict: ["predict"],
  loader: ["loader"],
  email: ["email"],
  plan: ["plan"],
  commit: ["commit"],
  paywall: ["paywall"],
} as const;

/* ---------- Helpers: the few shapes every screen repeats ---------- */

type Json = Record<string, unknown>;

const heading = (id: string, text: string, extra: Json = {}) => ({
  type: "heading",
  id,
  text,
  ...extra,
});
const text = (id: string, body: string, extra: Json = {}) => ({
  type: "text",
  id,
  text: body,
  ...extra,
});
/** v1's Continue, pinned to the bottom of the screen. */
const CONTINUE = {
  type: "button",
  id: "continue",
  label: "Continue",
  action: { type: "next" },
  margin: { top: "auto" },
};
/** An object illustration (public/img/objects). */
const object = (name: string) => ({ src: `/img/objects/${name}.webp`, alt: "" });
const opt = (value: string, label: string, extra: Json = {}) => ({
  id: value,
  value,
  label,
  ...extra,
});
/** A screen in a chapter (its name and the rail head it); `undefined`: outside, under the logo. */
const screen = (section: string | undefined, blocks: Json[], extra: Json = {}) => ({
  template: "blocks",
  ...(section && { section }),
  content: { blocks, ...extra },
});
/** A dark ("navy") reflection screen. */
const dark = (section: string | undefined, blocks: Json[]) =>
  screen(section, blocks, { background: "dark" });
/** The title and grey sub line of a question (v1 Title). */
const title = (titleText: string, sub?: string) => [
  heading("title", titleText),
  ...(sub ? [text("sub", sub, { color: "mutedText", margin: { top: 0 } })] : []),
];

/* ---------- Copy and options (v1 content.ts) ---------- */

const PORTRAIT = {
  man: "/img/people/p-man-mid.webp",
  woman: "/img/people/p-woman-blonde-mid.webp",
};

const AGES = [
  ["18-34", "18–34"],
  ["35-44", "35–44"],
  ["45-54", "45–54"],
  ["55+", "55+"],
] as const;
const AGE_PEOPLE = {
  man: ["p-man-young", "p-man-mid", "p-man-older", "p-man-silver"],
  woman: ["p-woman-blonde-young", "p-woman-mid", "p-woman-older", "p-woman-silver"],
};

const SITUATIONS = [
  opt("work", "At work or in a meeting", { image: object("laptop-call") }),
  opt("presentation", "During a presentation", { image: object("podium") }),
  opt("interview", "In a job interview", { image: object("handshake") }),
  opt("new_people", "Talking to someone new", { image: object("bubbles-two") }),
  opt("casual", "In a casual conversation", { image: object("tea") }),
  opt("english", "Speaking English", { image: object("mouth-waves") }),
  opt("other", "Other situations", { image: object("bubble-dots") }),
];
/** v1 optionsFor: men see the dating option under the job interview, women just before "Other". */
function situationsFor(gender: "man" | "woman") {
  const dating = opt("dating", gender === "man" ? "Talking to a girl" : "Talking to a guy", {
    image: object("bubble-heart"),
  });
  const at = gender === "man" ? 3 : SITUATIONS.length - 1;
  return [...SITUATIONS.slice(0, at), dating, ...SITUATIONS.slice(at)];
}

const FIT = {
  extrovert: {
    title: "People give you energy. Let’s aim it.",
    body: "Extroverts think out loud. We’ll train your pace, pauses and how you land a point, so that energy comes across as confidence.",
  },
  introvert: {
    title: "Many great speakers are introverts.",
    body: "You think before you speak, and that’s a strength. We’ll build a calm, prepared delivery that doesn’t drain you.",
  },
  both: {
    title: "Welcome to the ambivert team!",
    body: "Outgoing in some rooms, reserved in others. We’ll shape your training around both sides of you.",
  },
};

const LEADERS = [
  ["jobs", "Steve Jobs", "Jobs rehearsed for weeks so a few sentences sounded effortless."],
  ["obama", "Barack Obama", "Obama’s secret? Pauses. He lets the big lines land in silence."],
  ["brown", "Brené Brown", "Brené Brown tells it like a story, not a lecture."],
  ["hart", "Kevin Hart", "Kevin Hart’s timing does the work: a beat of silence, then the line."],
  ["rowling", "J.K. Rowling", "Rowling’s best-known speech uses plain words, said slowly."],
  [
    "mcconaughey",
    "Matthew McConaughey",
    "McConaughey slows right down. Unhurried sounds sure of itself.",
  ],
  ["robbins", "Tony Robbins", "Robbins changes pace and volume to keep a whole room awake."],
  ["williams", "Serena Williams", "Serena speaks like she plays: direct, steady, no wasted words."],
  ["nadella", "Satya Nadella", "Nadella stays calm and clear, even when the news is hard."],
] as const;

const YES_NO = [opt("yes", "Yes", { icon: "check" }), opt("no", "No", { icon: "close" })];

const VOICE_NOW = [
  ["quiet", "Quiet"],
  ["fast", "Fast"],
  ["flat", "Flat"],
  ["soft", "Soft"],
  ["nervous", "Nervous"],
  ["clear", "Clear"],
  ["warm", "Warm"],
  ["loud", "Loud"],
] as const;
const VOICE_GOAL = [
  ["calm", "Calm"],
  ["clear", "Clear"],
  ["confident", "Confident"],
  ["warm", "Warm"],
  ["convincing", "Convincing"],
  ["strong", "Strong"],
  ["friendly", "Friendly"],
  ["relaxed", "Relaxed"],
  ["smart", "Smart"],
  ["interesting", "Interesting"],
  ["natural", "Natural"],
] as const;

const TALKED_OVER_REACTION = {
  heading: "Ouch. That hurts.",
  body: "Good news: holding the floor is a technique. It’s in your plan.",
};

/** The commitment slides (v1 COPY.commit): plain words lead, **bold** is the line, *accent* under it. */
export const COMMIT_SLIDES = [
  "By {{date}} **Pause** *when it matters.*",
  "By {{date}} **Say it once.** *Be understood.*",
  "**Let’s go!**",
];

/* ---------- Screens ---------- */

/** "Is this you?" and a statement, answered yes / no (v1 YesNoQ). */
function statement(key: string, says: string, options: Json[]) {
  return screen(SECTIONS.sound, [
    text("is-you", "Is this you?", { style: "label", color: "mutedText" }),
    // The statement is the screen's title (its h1), so it names the yes / no answers.
    heading("statement", says, { size: "lg" }),
    {
      type: "options",
      id: "answer",
      mode: "single",
      layout: "yesno",
      autoAdvance: true,
      question: { key },
      margin: { top: "auto" },
      options,
    },
  ]);
}

function ageScreen(gender: "man" | "woman") {
  return screen(SECTIONS.profile, [
    ...title("How old are you?", "This makes your assessment more accurate."),
    {
      type: "options",
      id: "age",
      mode: "single",
      layout: "grid",
      columns: 2,
      imageStyle: "card",
      autoAdvance: true,
      question: { key: OWN_KEYS.age },
      margin: { top: "auto" },
      options: AGES.map(([value, label], i) => ({
        // Option ids are exits' names elsewhere: no "+".
        id: value.replace("+", "-plus"),
        value,
        label,
        image: { src: `/img/people/${AGE_PEOPLE[gender][i]}.webp`, alt: "" },
      })),
    },
  ]);
}

function situationScreen(gender: "man" | "woman") {
  return screen(SECTIONS.profile, [
    // A lead-in at the title's size (v1 Title), but an h2: the h1 below names the question.
    heading("lead", "Think about the last time speaking didn’t go as you wanted.", {
      level: 2,
      size: "xl",
      color: "mutedText",
    }),
    heading("title", "What was the situation?", { margin: { top: 0 } }),
    {
      type: "options",
      id: "situation",
      mode: "single",
      layout: "list",
      imageStyle: "tile",
      autoAdvance: true,
      question: { key: K.situation },
      margin: { top: "auto" },
      options: situationsFor(gender),
    },
  ]);
}

const nodes = {
  hero: screen(SECTIONS.profile, [
    text("chip", "3-minute quiz", { style: "label", icon: "clock", color: "accent" }),
    heading("title", "You’re smarter *than you sound.*", { size: "3xl" }),
    text("sub", "Get your personal voice plan", { color: "mutedText", margin: { top: 0 } }),
    {
      type: "options",
      id: "gender",
      mode: "single",
      layout: "grid",
      columns: 2,
      imageStyle: "card",
      autoAdvance: true,
      routeByAnswer: true,
      question: { key: K.gender },
      margin: { top: 16 },
      options: [
        opt("man", "Man", { image: { src: PORTRAIT.man, alt: "Portrait of a smiling man" } }),
        opt("woman", "Woman", {
          image: { src: PORTRAIT.woman, alt: "Portrait of a smiling woman" },
        }),
      ],
    },
    {
      type: "custom",
      id: "consent",
      component: "consent_banner",
      props: { termsHref: "/legal/terms", privacyHref: "/legal/privacy" },
    },
    text("company", "1250 Mission St, San Francisco, CA · +1 (415) 555-0142", {
      style: "small",
      color: "mutedText",
      align: "center",
      margin: { top: "auto" },
    }),
    text(
      "legal",
      "[Terms of Service](/legal/terms) · [Privacy Policy](/legal/privacy) · [Cookie Policy](/legal/cookies)",
      { style: "small", color: "mutedText", align: "center", margin: { top: 0 } },
    ),
  ]),

  "age-man": ageScreen("man"),
  "age-woman": ageScreen("woman"),
  "situation-man": situationScreen("man"),
  "situation-woman": situationScreen("woman"),

  difficulties: screen(SECTIONS.profile, [
    ...title("What exactly was difficult for you?", "Select all that apply"),
    {
      type: "options",
      id: "difficulties",
      mode: "multi",
      layout: "list",
      imageStyle: "tile",
      question: { key: K.difficulties },
      margin: { top: "auto" },
      options: [
        opt("words", "Finding the right words", { image: object("book-sound") }),
        opt("fast", "Speaking too fast", { image: object("stopwatch") }),
        opt("train", "Losing my train of thought", { image: object("bubble-dots") }),
        opt("pronunciation", "Pronunciation & accent", { image: object("mouth-waves") }),
        opt("clearly", "Expressing ideas clearly", { image: object("bubble-check") }),
        opt("nervous", "Feeling nervous", { image: object("spotlight") }),
        opt("quick", "Responding quickly", { image: object("bubble-bolt") }),
        opt("fluent", "Speaking fluently", { image: object("waveform") }),
      ],
    },
    { ...CONTINUE, margin: { top: 16 } },
  ]),

  science: dark(SECTIONS.profile, [
    { type: "video", id: "clip", src: "/video/science.mp4", alt: "" },
    {
      type: "custom",
      id: "quote",
      component: "science_quote",
      props: { from: K.situation, fallback: K.difficulties },
    },
    CONTINUE,
  ]),

  personality: screen(SECTIONS.profile, [
    heading("title", "How would you describe yourself?"),
    {
      type: "options",
      id: "personality",
      mode: "single",
      layout: "list",
      imageStyle: "art",
      autoAdvance: true,
      routeByAnswer: true,
      question: { key: K.personality },
      margin: { top: "auto" },
      options: [
        opt("extrovert", "Extrovert", {
          image: { src: "/img/options/kind/extrovert.webp", alt: "" },
        }),
        opt("introvert", "Introvert", {
          image: { src: "/img/options/kind/introvert.webp", alt: "" },
        }),
        opt("both", "A bit of both", {
          image: { src: "/img/options/kind/ambivert.webp", alt: "" },
        }),
      ],
    },
  ]),

  "personality-fit": {
    ...dark(SECTIONS.profile, [
      { type: "video", id: "clip", src: "/video/personality.mp4", alt: "" },
      heading("title", FIT.both.title, { color: "darkText", margin: { top: 24 } }),
      text("body", FIT.both.body, { color: "darkMutedText" }),
      CONTINUE,
    ]),
    variants: [
      ...(["extrovert", "introvert", "both"] as const).map((id) => ({
        id,
        content: { blocks: { title: { text: FIT[id].title }, body: { text: FIT[id].body } } },
      })),
      { id: "default", default: true, content: {} },
    ],
  },

  "q-write": statement(K.writeVsTalk, "I sound smarter when I write than when I talk.", [
    opt("me", "That’s me", {
      icon: "check",
      reaction: {
        heading: "You’re not alone.",
        body: "7 in 10 people say this. It’s a speaking skill, and it can be trained.",
      },
    }),
    opt("sometimes", "Sometimes", { icon: "minus" }),
    opt("no", "Not really", { icon: "close" }),
  ]),
  "q-repeat": statement(K.repeat, "People ask me to repeat myself.", YES_NO),
  "q-fillers": statement(K.fillers, "I say “um”, “like” and “you know” a lot.", YES_NO),

  "own-voice": screen(SECTIONS.sound, [
    { type: "custom", id: "figure", component: "own_voice_figure", props: {} },
    heading("title", "You’ve never really heard your own voice.", { margin: { top: 24 } }),
    text("body", "Unmuted shows you what others hear.", { color: "accent" }),
    CONTINUE,
  ]),

  group: screen(SECTIONS.sound, [
    heading("title", "When people talk in a group, you usually…"),
    {
      type: "options",
      id: "group",
      mode: "single",
      layout: "list",
      imageStyle: "tile",
      autoAdvance: true,
      question: { key: K.groupStyle },
      margin: { top: "auto" },
      options: [
        opt("talk", "Talk a lot", { image: object("megaphone") }),
        opt("listen", "Listen more", { image: object("hand-to-ear") }),
        opt("depends", "It depends", { image: object("masks") }),
      ],
    },
  ]),

  "talked-over": screen(SECTIONS.sound, [
    heading("title", "Someone talks over you. What do you do?"),
    {
      type: "options",
      id: "talked-over",
      mode: "single",
      layout: "list",
      imageStyle: "tile",
      autoAdvance: true,
      question: { key: K.talkedOver },
      margin: { top: "auto" },
      options: [
        opt("stop", "I stop talking", {
          image: object("bubble-dots"),
          reaction: TALKED_OVER_REACTION,
        }),
        opt("give", "I try, then give up", {
          image: object("bubble-bolt"),
          reaction: TALKED_OVER_REACTION,
        }),
        opt("louder", "I keep talking, louder", { image: object("megaphone") }),
        opt("calm", "I keep talking, calmly", { image: object("mic-studio") }),
        opt("rare", "It doesn’t happen much", { image: object("bubble-check") }),
      ],
    },
  ]),

  quiet: screen(SECTIONS.sound, [
    heading(
      "title",
      "Last month, how many times did you stay quiet when you had something to say?",
    ),
    {
      type: "options",
      id: "quiet",
      mode: "single",
      layout: "list",
      imageStyle: "tile",
      autoAdvance: true,
      routeByAnswer: true,
      question: { key: K.quietCount },
      margin: { top: "auto" },
      options: [
        opt("never", "Never", { image: object("bubble-check") }),
        opt("1-3", "1–3 times", { image: object("hourglass") }),
        opt("4-10", "4–10 times", { image: object("bubble-dots") }),
        opt("lots", "Too many to count", { image: object("gong") }),
      ],
    },
  ]),

  "quiet-cost": dark(SECTIONS.sound, [
    {
      type: "image",
      id: "art",
      image: { src: "/img/scenes/quiet-ideas.webp", alt: "" },
      maxWidth: "2xl",
    },
    {
      type: "custom",
      id: "count",
      component: "quiet_cost_counter",
      props: { answer: K.quietCount },
    },
    heading("title", "times a year your best ideas stay in your head.", { color: "darkText" }),
    text("sub", "People don’t remember who had the idea. They remember who said it.", {
      color: "darkMutedText",
    }),
    CONTINUE,
  ]),

  "quiet-never": dark(SECTIONS.sound, [
    {
      type: "image",
      id: "art",
      image: { src: "/img/scenes/quiet-never.webp", alt: "" },
      maxWidth: "2xl",
    },
    heading("title", "Impressive", { color: "darkText" }),
    text(
      "sub",
      "You speak up when it counts. Your plan makes sure you’re heard clearly every time.",
      { color: "darkMutedText" },
    ),
    CONTINUE,
  ]),

  native: screen(SECTIONS.heard, [
    heading("title", "Are you a native English speaker?"),
    {
      type: "options",
      id: "native",
      mode: "single",
      layout: "yesno",
      autoAdvance: true,
      question: { key: OWN_KEYS.native },
      margin: { top: "auto" },
      options: YES_NO,
    },
  ]),

  "voice-now": screen(SECTIONS.heard, [
    { type: "custom", id: "friend", component: "friend_says", props: { answer: K.voiceNow } },
    ...title("How would a friend describe your voice?", "Pick up to 2"),
    {
      type: "options",
      id: "voice-now",
      mode: "multi",
      layout: "chips",
      max: 2,
      question: { key: K.voiceNow },
      margin: { top: "auto" },
      options: VOICE_NOW.map(([value, label]) => opt(value, label)),
    },
    { ...CONTINUE, margin: { top: 16 } },
  ]),

  "voice-perception": dark(SECTIONS.heard, [
    {
      type: "image",
      id: "art",
      image: { src: "/img/scenes/voice-mic.webp", alt: "" },
      maxWidth: "2xl",
    },
    heading("title", "62% of people don’t recognise their own recorded voice right away", {
      color: "darkText",
      align: "center",
    }),
    text(
      "body",
      "It’s called voice confrontation: the voice you hear in your head isn’t the one others hear. Unmuted lets you hear yourself the way they do.",
      { color: "darkMutedText", align: "center" },
    ),
    text("source", "Based on: Rousey & Holzman · JPSP, 1967", {
      style: "small",
      color: "darkMutedText",
      align: "center",
    }),
    CONTINUE,
  ]),

  "voice-goal": screen(SECTIONS.plan, [
    ...title("How do you want to sound?", "Pick up to 2"),
    {
      type: "options",
      id: "voice-goal",
      mode: "multi",
      layout: "chips",
      max: 2,
      question: { key: K.voiceGoal },
      margin: { top: "auto" },
      options: VOICE_GOAL.map(([value, label]) => opt(value, label)),
    },
    { ...CONTINUE, margin: { top: 16 } },
  ]),

  leaders: screen(SECTIONS.plan, [
    heading("title", "Which of these leaders inspires you most?"),
    {
      type: "options",
      id: "leaders",
      mode: "single",
      layout: "grid",
      columns: 3,
      imageStyle: "round",
      autoAdvance: true,
      routeByAnswer: true,
      question: { key: K.roleModel },
      margin: { top: "auto" },
      options: LEADERS.map(([value, name]) =>
        opt(value, name, { image: { src: `/img/leaders/${value}.webp`, alt: "" } }),
      ),
    },
  ]),

  "leader-line": {
    ...screen(SECTIONS.plan, [
      heading("title", "To become your best, you have to learn from the best", {
        align: "center",
      }),
      { type: "video", id: "clip", src: "/video/leader.mp4", alt: "" },
      text("body", "Great speakers aren’t born. They practise a few habits on purpose.", {
        align: "center",
      }),
      CONTINUE,
    ]),
    variants: [
      ...LEADERS.map(([id, name, line]) => ({
        id,
        content: {
          blocks: {
            body: {
              text: `Your plan is built on the habits of great speakers like *${name}*. ${line}`,
            },
          },
        },
      })),
      { id: "default", default: true, content: {} },
    ],
  },

  minutes: screen(SECTIONS.plan, [
    ...title(
      "How much time can you practice each day?",
      "A little every day works better than a lot once a week.",
    ),
    {
      type: "custom",
      id: "dials",
      component: "minutes_dials",
      props: { question: { key: K.minutes }, minutes: [5, 10, 15, 20] },
      margin: { top: "auto" },
    },
    { ...CONTINUE, margin: { top: 16 } },
  ]),

  predict: screen(SECTIONS.plan, [
    heading("title", "We predict you’ll", { align: "center" }),
    {
      type: "custom",
      id: "prediction",
      component: "predict_summary",
      props: { minutesKey: K.minutes },
      margin: { top: 0 },
    },
    CONTINUE,
  ]),

  /** Drawn by the app (src/system Loader): its copy and questions are code, this places it. */
  loader: {
    template: "loader_ring",
    section: SECTIONS.plan,
    content: {
      heading: "Building your plan…",
      checklist: [
        "Checking your speaking habits",
        "Picking practice for {{q:situation}}",
        "Planning your first 4 weeks",
      ],
      durationMs: 5460,
      questions: [
        {
          atPct: 18,
          question: { key: K.replay },
          heading: "Do you replay talks in your head afterwards?",
          options: [
            { value: "often", label: "Often" },
            { value: "sometimes", label: "Sometimes" },
            { value: "rarely", label: "Rarely" },
          ],
        },
        {
          atPct: 51,
          question: { key: K.warmup },
          heading: "Would a 2-minute warm-up before big calls help?",
          options: [
            { value: "yes", label: "Yes" },
            { value: "no", label: "No" },
          ],
        },
        {
          atPct: 84,
          question: { key: K.practice },
          heading: "Do you practice speaking out loud now?",
          options: [
            { value: "yes", label: "Yes" },
            { value: "no", label: "No" },
          ],
        },
      ],
    },
  },

  // Email, plan and commit sit outside the chapters, under the logo (v1 NO_PROGRESS).
  email: screen(undefined, [
    heading("title", "Enter your email to receive your personal *Unmuted plan*"),
    {
      type: "input",
      id: "email",
      kind: "email",
      label: "Email",
      placeholder: "you@example.com",
      required: true,
    },
    text("privacy", "We respect your privacy and protect your data", {
      style: "small",
      color: "mutedText",
      icon: "lock",
    }),
    text("bonus", "Make sure your email is valid – don’t miss your *BONUS!*", {
      style: "small",
      icon: "gift",
    }),
    {
      type: "button",
      id: "submit",
      label: "Show my plan",
      variant: "primary",
      action: { type: "next" },
      margin: { top: "auto" },
    },
    text("no-spam", "We’ll only use it to save your plan. No spam.", {
      style: "small",
      color: "mutedText",
      align: "center",
    }),
  ]),

  plan: screen(undefined, [
    heading("title", "Your personal Unmuted plan is ready!"),
    { type: "custom", id: "summary", component: "plan_summary", props: { goalKey: K.voiceGoal } },
    { ...CONTINUE, label: "Get my plan", margin: { top: 24 } },
  ]),

  commit: dark(undefined, [
    { type: "custom", id: "slides", component: "commit_slides", props: { slides: COMMIT_SLIDES } },
  ]),

  /** Drawn by the app (src/system Paywall, with Stripe): nobody gets past it. */
  paywall: { template: "paywall", section: SECTIONS.plan, content: {} },
};

const linear = (pairs: [string, string][]) =>
  pairs.map(([from, to]) => ({ from, exit: "next", to }));

const edges = [
  { from: "hero", exit: "man", to: "age-man" },
  { from: "hero", exit: "woman", to: "age-woman" },
  ...linear([
    ["age-man", "situation-man"],
    ["age-woman", "situation-woman"],
    ["situation-man", "difficulties"],
    ["situation-woman", "difficulties"],
    ["difficulties", "science"],
    ["science", "personality"],
  ]),
  ...(["extrovert", "introvert", "both"] as const).map((exit) => ({
    from: "personality",
    exit,
    to: "personality-fit",
    variant: exit,
  })),
  ...linear([
    ["personality-fit", "q-write"],
    ["q-write", "q-repeat"],
    ["q-repeat", "q-fillers"],
    ["q-fillers", "own-voice"],
    ["own-voice", "group"],
    ["group", "talked-over"],
    ["talked-over", "quiet"],
  ]),
  { from: "quiet", exit: "never", to: "quiet-never" },
  ...(["1-3", "4-10", "lots"] as const).map((exit) => ({ from: "quiet", exit, to: "quiet-cost" })),
  ...linear([
    ["quiet-cost", "native"],
    ["quiet-never", "native"],
    ["native", "voice-now"],
    ["voice-now", "voice-perception"],
    ["voice-perception", "voice-goal"],
    ["voice-goal", "leaders"],
  ]),
  ...LEADERS.map(([exit]) => ({ from: "leaders", exit, to: "leader-line", variant: exit })),
  ...linear([
    ["leader-line", "minutes"],
    ["minutes", "predict"],
    ["predict", "loader"],
    ["loader", "email"],
    ["email", "plan"],
    ["plan", "commit"],
    ["commit", "paywall"],
  ]),
];

/** Checked once at load: a definition that doesn't parse fails the build's page render, not a visitor. */
export const UNMUTED_V1: BlockFunnelDefinition = BlockFunnelDefinitionSchema.parse({
  version: 2,
  start: "hero",
  nodes,
  edges,
  theme: UNMUTED_THEME,
});
