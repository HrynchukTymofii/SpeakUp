/**
 * Unmuted v1 funnel: screens, options and copy, from unmuted_v1_funnel_spec.md (draft v1: copy, answers and prices
 * are starting points to test). Markup: *cobalt emphasis*, **bold**, {placeholders}.
 *
 * Text in [brackets] is a placeholder the spec says must be real before launch (user counts, ratings, press,
 * reviews). Leader lines need a fact-check (spec §4.8).
 */
import type { Archetype, Option, ScreenDef, ScreenId, Section } from "./types.ts";

export const SECTIONS: Record<Section, string> = {
  1: "Profile",
  2: "How you sound",
  3: "How others hear you",
  4: "Your plan",
};

const yesNo: Option[] = [
  { v: "yes", t: "Yes" },
  { v: "no", t: "No" },
];

/** Screen 3: the last time speaking didn't go well. Drives the plan topic and the loader / plan-ready lines. */
export const SITUATIONS: Option[] = [
  { v: "work", t: "At work or in a meeting", img: "laptop-call" },
  { v: "presentation", t: "During a presentation", img: "podium" },
  { v: "interview", t: "In a job interview", img: "handshake" },
  { v: "new_people", t: "Talking to someone new", img: "bubbles-two" },
  { v: "casual", t: "In a casual conversation", img: "tea" },
  { v: "english", t: "Speaking English", img: "mouth-waves" },
  { v: "other", t: "Other situations", img: "bubble-dots" },
];

/**
 * Screen 3's dating option, by the gender picked on screen 1 (optionsFor places it): men see it right under the job
 * interview, where it's most painful for them; women see it just before "Other situations".
 */
export const DATING_OPTION: Record<"man" | "woman", Option> = {
  man: { v: "dating", t: "Talking to a girl", img: "bubble-heart" },
  woman: { v: "dating", t: "Talking to a guy", img: "bubble-heart" },
};

/** situation as it reads inside a sentence ("Picking practice for {goal}"). */
export const GOAL_PHRASE: Record<string, string> = {
  work: "meetings & calls",
  presentation: "presentations",
  interview: "job interviews",
  new_people: "meeting new people",
  casual: "everyday conversations",
  english: "clear English",
  dating: "dates",
};

/** Headline on the plan: "{x}-ready by {date}". */
export const GOAL_READY: Record<string, string> = {
  work: "Meeting",
  presentation: "Presentation",
  interview: "Interview",
  new_people: "Conversation",
  casual: "Conversation",
  english: "Call",
  dating: "Date",
};

/** situation as the paywall's plan topic ("Your plan: Public speaking"); "other" or none reads "Communication". */
export const PLAN_TOPIC: Record<string, string> = {
  work: "Meetings & calls",
  presentation: "Public speaking",
  interview: "Job interviews",
  new_people: "First impressions",
  casual: "Everyday conversations",
  english: "Clear English",
  dating: "Dating",
};

/**
 * Screen 5's line, chosen by scienceQuote() from screen 3 (screen 4 as a fallback). The lines are OUR copy (the
 * owner's), not quotes: they render without quotation marks and the source reads "Based on: …", so no researcher is
 * credited with words they didn't write. Source check (2026-12-01) — VERIFY BEFORE LAUNCH where marked:
 *   interview      HBR "The Science of Sounding Smart" (2015) by Schroeder & Epley: found
 *   fast           Guyer et al., J Nonverbal Behav (DOI 10.1007/s10919-024-00477-6): found
 *   meetings       Reitz & Edmondson, HBR 2024: found
 *   words          Burke et al., JML 30 (1991): found
 *   pronunciation  Chau & Huensch, SSLA 47(1) (2025): found
 *   dating         Hughes, Farley & Rhodes, J Nonverbal Behav 34 (2010), voices change toward an attractive partner: found
 *   small_talk     no 2021 JSPR paper by Sandstrom & Boothby found: UNVERIFIED
 *   presentations  "LeVasseur & Munz · BCCA, 2025" not found anywhere: UNVERIFIED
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

/** big_moment inside a sentence ("before your {moment}"). */
export const MOMENT_PHRASE: Record<string, string> = {
  interview: "interview",
  presentation: "presentation",
  review: "pay talk",
  conversation: "hard conversation",
  date: "date",
  speech: "speech",
};

export const VOICE_NOW: Option[] = [
  { v: "quiet", t: "Quiet" },
  { v: "fast", t: "Fast" },
  { v: "flat", t: "Flat" },
  { v: "soft", t: "Soft" },
  { v: "nervous", t: "Nervous" },
  { v: "clear", t: "Clear" },
  { v: "warm", t: "Warm" },
  { v: "loud", t: "Loud" },
];

export const VOICE_GOAL: Option[] = [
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

/**
 * Screen 7 leaders, 3×3, with the owner's portraits (public/img/leaders, 256px; bump ?v= when replacing one).
 * LEGAL: real people's likeness and names in an ad funnel need clearance before launch (spec legal note); without a
 * file a tile shows initials. `line` is screen 8's text for the first leader picked: fact-check before launch.
 */
export const LEADERS: { v: string; name: string; initials: string; img?: string; line: string }[] =
  [
    {
      v: "jobs",
      name: "Steve Jobs",
      initials: "SJ",
      img: "/img/leaders/jobs.webp?v=1",
      line: "Jobs rehearsed for weeks so a few sentences sounded effortless.",
    },
    {
      v: "obama",
      name: "Barack Obama",
      initials: "BO",
      img: "/img/leaders/obama.webp?v=1",
      line: "Obama’s secret? Pauses. He lets the big lines land in silence.",
    },
    {
      v: "brown",
      name: "Brené Brown",
      initials: "BB",
      img: "/img/leaders/brown.webp?v=1",
      line: "Brené Brown tells it like a story, not a lecture.",
    },
    {
      v: "hart",
      name: "Kevin Hart",
      initials: "KH",
      img: "/img/leaders/hart.webp?v=1",
      line: "Kevin Hart’s timing does the work: a beat of silence, then the line.",
    },
    {
      v: "rowling",
      name: "J.K. Rowling",
      initials: "JKR",
      img: "/img/leaders/rowling.webp?v=1",
      line: "Rowling’s best-known speech uses plain words, said slowly.",
    },
    {
      v: "mcconaughey",
      name: "Matthew McConaughey",
      initials: "MM",
      img: "/img/leaders/mcconaughey.webp?v=1",
      line: "McConaughey slows right down. Unhurried sounds sure of itself.",
    },
    {
      v: "robbins",
      name: "Tony Robbins",
      initials: "TR",
      img: "/img/leaders/robbins.webp?v=1",
      line: "Robbins changes pace and volume to keep a whole room awake.",
    },
    {
      v: "williams",
      name: "Serena Williams",
      initials: "SW",
      img: "/img/leaders/williams.webp?v=1",
      line: "Serena speaks like she plays: direct, steady, no wasted words.",
    },
    {
      v: "nadella",
      name: "Satya Nadella",
      initials: "SN",
      img: "/img/leaders/nadella.webp?v=1",
      line: "Nadella stays calm and clear, even when the news is hard.",
    },
  ];

/** The flow, in order (spec §3–4). Screens with kind "screen" have their own component. */
export const SCREENS: ScreenDef[] = [
  // ---------- Section 1 · You ----------
  { id: "hero", section: 1, kind: "screen", key: "gender" },
  {
    id: "age",
    section: 1,
    kind: "screen",
    key: "age_range",
    title: "How old are you?",
    sub: "This makes your assessment more accurate.",
    opts: [
      { v: "18-34", t: "18–34" },
      { v: "35-44", t: "35–44" },
      { v: "45-54", t: "45–54" },
      { v: "55+", t: "55+" },
    ],
  },
  {
    id: "situation",
    section: 1,
    kind: "single",
    key: "situation",
    lead: "Think about the last time speaking didn’t go as you wanted.",
    title: "What was the situation?",
    opts: SITUATIONS,
  },
  {
    id: "difficulties",
    section: 1,
    kind: "multi",
    key: "difficulties",
    title: "What exactly was difficult for you?",
    sub: "Select all that apply",
    opts: [
      { v: "words", t: "Finding the right words", img: "book-sound" },
      { v: "fast", t: "Speaking too fast", img: "stopwatch" },
      { v: "train", t: "Losing my train of thought", img: "bubble-dots" },
      { v: "pronunciation", t: "Pronunciation & accent", img: "mouth-waves" },
      { v: "clearly", t: "Expressing ideas clearly", img: "bubble-check" },
      { v: "nervous", t: "Feeling nervous", img: "spotlight" },
      { v: "quick", t: "Responding quickly", img: "bubble-bolt" },
      { v: "fluent", t: "Speaking fluently", img: "waveform" },
    ],
  },
  { id: "science", section: 1, kind: "screen" },
  {
    id: "personality",
    section: 1,
    kind: "single",
    key: "personality",
    title: "How would you describe yourself?",
    opts: [
      { v: "extrovert", t: "Extrovert", art: "/img/options/kind/extrovert.webp?v=1" },
      { v: "introvert", t: "Introvert", art: "/img/options/kind/introvert.webp?v=1" },
      { v: "both", t: "A bit of both", art: "/img/options/kind/ambivert.webp?v=1" },
    ],
  },
  { id: "personality_fit", section: 1, kind: "screen" },

  // ---------- Section 2 · How you sound ----------
  {
    id: "q_write",
    section: 2,
    kind: "yesno",
    key: "q_write_vs_talk",
    title: "I sound smarter when I write than when I talk.",
    opts: [
      {
        v: "me",
        t: "That’s me",
        drawer: {
          title: "You’re not alone.",
          body: "7 in 10 people say this. It’s a speaking skill, and it can be trained.",
          img: "quill",
        },
      },
      { v: "sometimes", t: "Sometimes" },
      { v: "no", t: "Not really" },
    ],
  },
  {
    id: "q_repeat",
    section: 2,
    kind: "yesno",
    key: "q_repeat",
    title: "People ask me to repeat myself.",
    opts: yesNo,
  },
  {
    id: "q_fillers",
    section: 2,
    kind: "yesno",
    key: "q_fillers",
    title: "I say “um”, “like” and “you know” a lot.",
    opts: yesNo,
  },
  { id: "own_voice", section: 2, kind: "screen" },
  {
    id: "group",
    section: 2,
    kind: "single",
    key: "group_style",
    title: "When people talk in a group, you usually…",
    opts: [
      { v: "talk", t: "Talk a lot", img: "megaphone" },
      { v: "listen", t: "Listen more", img: "hand-to-ear" },
      { v: "depends", t: "It depends", img: "masks" },
    ],
  },
  {
    id: "talked_over",
    section: 2,
    kind: "single",
    key: "talked_over",
    title: "Someone talks over you. What do you do?",
    opts: [
      {
        v: "stop",
        t: "I stop talking",
        img: "bubble-dots",
        drawer: {
          title: "Ouch. That hurts.",
          body: "Good news: holding the floor is a technique. It’s in your plan.",
          img: "mic-handheld",
        },
      },
      {
        v: "give",
        t: "I try, then give up",
        img: "bubble-bolt",
        drawer: {
          title: "Ouch. That hurts.",
          body: "Good news: holding the floor is a technique. It’s in your plan.",
          img: "mic-handheld",
        },
      },
      { v: "louder", t: "I keep talking, louder", img: "megaphone" },
      { v: "calm", t: "I keep talking, calmly", img: "mic-studio" },
      { v: "rare", t: "It doesn’t happen much", img: "bubble-check" },
    ],
  },
  {
    id: "quiet",
    section: 2,
    kind: "single",
    key: "quiet_count",
    title: "Last month, how many times did you stay quiet when you had something to say?",
    opts: [
      { v: "never", t: "Never", img: "bubble-check" },
      { v: "1-3", t: "1–3 times", img: "hourglass" },
      { v: "4-10", t: "4–10 times", img: "bubble-dots" },
      { v: "lots", t: "Too many to count", img: "gong" },
    ],
  },
  { id: "quiet_cost", section: 2, kind: "screen" },
  { id: "quiet_never", section: 2, kind: "screen" },

  // ---------- Section 3 · How others hear you ----------
  {
    id: "native",
    section: 3,
    kind: "yesno",
    plain: true,
    key: "native_speaker",
    title: "Are you a native English speaker?",
    opts: yesNo,
  },
  {
    id: "voice_now",
    section: 3,
    kind: "chips",
    key: "voice_now",
    title: "How would a friend describe your voice?",
    sub: "Pick up to 2",
    opts: VOICE_NOW,
    max: 2,
  },
  { id: "voice_perception", section: 3, kind: "screen" },

  // ---------- Section 4 · Your plan ----------
  {
    id: "voice_goal",
    section: 4,
    kind: "chips",
    key: "voice_goal",
    title: "How do you want to sound?",
    sub: "Pick up to 2",
    opts: VOICE_GOAL,
    max: 2,
  },
  {
    id: "leaders",
    section: 4,
    kind: "screen",
    key: "role_models",
    title: "Which of these leaders inspires you most?",
  },
  { id: "leader_line", section: 4, kind: "screen" },
  {
    id: "minutes",
    section: 4,
    kind: "screen",
    key: "minutes_per_day",
    title: "How much time can you practice each day?",
    sub: "A little every day works better than a lot once a week.",
    opts: [
      { v: "5", t: "Easy" },
      { v: "10", t: "Normal" },
      { v: "15", t: "Serious" },
      { v: "20", t: "Intense" },
    ],
  },
  { id: "predict", section: 4, kind: "screen" },
  { id: "loader", section: 4, kind: "screen" },
  { id: "email", section: 4, kind: "screen" },
  { id: "plan", section: 4, kind: "screen" },
  { id: "commit", section: 4, kind: "screen" },
  { id: "paywall", section: 4, kind: "screen" },
];

export const ORDER: ScreenId[] = SCREENS.map((s) => s.id);
export const SCREEN: Record<ScreenId, ScreenDef> = Object.fromEntries(
  SCREENS.map((s) => [s.id, s]),
) as Record<ScreenId, ScreenDef>;

/** Archetypes (screen 27). */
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

/** Copy for screens with their own component. */
export const COPY = {
  continue: "Continue",
  continueCount: "Continue ({n})",
  terms: "Terms",
  privacy: "Privacy",

  hero: {
    chip: "3-minute quiz",
    title: ["You’re smarter ", "than you sound."],
    sub: "Get your personal voice plan",
    man: { label: "Man", alt: "Portrait of a smiling man" },
    woman: { label: "Woman", alt: "Portrait of a smiling woman" },
    links: [
      { doc: "terms", label: "Terms of Service" },
      { doc: "privacy", label: "Privacy Policy" },
      { doc: "cookies", label: "Cookie Policy" },
    ],
  },
  science: {
    /** The short clip at the top (a /public path, e.g. "/video/science.mp4"). null shows the placeholder. */
    video: "/video/science.mp4",
    videoPlaceholder: "Short video goes here",
    /** Before the source: the line is ours, based on that research (not a quote from it). */
    basedOn: "Based on:",
    chart: {
      aria: "Chart: with daily practice, speaking confidence climbs over a month; without it, it slips.",
      with: "With Unmuted daily",
      without: "Doing nothing",
      today: "Today",
      month: "In 1 month",
    },
  },
  /** Reflection after "How would you describe yourself?", one message per answer. */
  personalityFit: {
    /** Silent 10 s loop shown for every answer (audio stripped; 1280×720). */
    video: "/video/personality.mp4",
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
  },
  leaders: {
    none: "Pick at least one",
  },
  predict: {
    title: "We predict you’ll",
    sub: "Speak clearly and confidently by {date} with the Unmuted plan",
    start: "Now",
    end: "New skill",
    today: "Today",
    weeks: "{n} weeks",
    caption: "Based on {min} minutes of practice a day.",
  },
  leaderLine: {
    title: "To become your best, you have to learn from the best",
    /** The clip under the title (a /public path). null shows the placeholder. */
    video: "/video/leader.mp4",
    videoPlaceholder: "Video goes here",
    body: "Your plan is built on the habits of great speakers like *{name}*.",
    fallback: "Great speakers aren’t born. They practise a few habits on purpose.",
  },
  ownVoice: {
    figure:
      "What you hear inside your head is deeper and fuller than what others hear through the air.",
    inner: { pill: "What you hear", cap: "Inside your head", foot: "Deeper, fuller" },
    outer: { pill: "What they hear", cap: "Through the air", foot: "The real you" },
    title: "You’ve never really heard your own voice.",
    body: "Unmuted shows you what others hear.",
  },
  friend: {
    says: "“If I had to describe how you sound, I’d say… *{words}*”",
    empty: "…",
    alt: "A friend thinking about how you sound",
  },
  /**
   * After the friend question (owner's ref: VocalImage's "people describe their voice wrongly"). Source check
   * (2026-12-01): Wikipedia's "Voice confrontation" states "In a 1967 study, only 38% of people were able to identify
   * recordings of their own voice within 5 seconds", citing Rousey & Holzman, "Recognition of one's own voice",
   * J Pers Soc Psychol 6(4), 464–466 (1967). The paper itself was not read: VERIFY BEFORE LAUNCH.
   */
  voicePerception: {
    /** The owner's illustration (Firefly, 560px WebP; bump ?v= when replacing it). */
    art: "/img/scenes/voice-mic.webp?v=1",
    /** The study's 38% who did recognise themselves, said the other way round. */
    title: "62% of people don’t recognise their own recorded voice right away",
    body: "It’s called voice confrontation: the voice you hear in your head isn’t the one others hear. Unmuted lets you hear yourself the way they do.",
    source: "Based on: Rousey & Holzman · JPSP, 1967",
  },
  quietCost: {
    /** The owner's picture on top: a man thinking under a cloud of ideas (560px WebP; bump ?v= when replacing). */
    art: "/img/scenes/quiet-ideas.webp?v=1",
    title: "times a year your best ideas stay in your head.",
    sub: "People don’t remember who had the idea. They remember who said it.",
  },
  /** In place of quietCost after "Never": praise, then on. */
  quietNever: {
    /** The owner's picture: a man in a hoodie, arms crossed, smiling (560px WebP; bump ?v= when replacing). */
    art: "/img/scenes/quiet-never.webp?v=1",
    title: "Impressive",
    sub: "You speak up when it counts. Your plan makes sure you’re heard clearly every time.",
  },
  minutes: { min: "min", aria: "{min} minutes a day, {label}" },
  voiceCheck: {
    title: "Want a free 30-second voice check?",
    sub: "Read one short sentence out loud. We’ll measure pace, pauses and filler words.",
    sentence: "“I’d like to share one idea that could save us a week of work.”",
    try: "Try it (30 sec)",
    skip: "Skip for now",
    privacy: "Your recording is private and deleted if you don’t sign up.",
    recording: "Recording… read the sentence",
    stop: "Done",
    noMic: "We couldn’t use your microphone. You can skip this for now.",
    done: "Got it. We’ll add your results to your plan.",
  },
  loader: {
    title: "Building your plan…",
    steps: [
      "Checking your speaking habits",
      "Picking practice for {goal}",
      "Planning around your {moment} on {date}",
    ],
    stepNoMoment: "Planning your first 4 weeks",
    quick: "To improve your recommendations, please specify",
    questions: [
      {
        key: "l_replay",
        q: "Do you replay talks in your head afterwards?",
        options: ["Often", "Sometimes", "Rarely"],
      },
      {
        key: "l_warmup",
        q: "Would a 2-minute warm-up before big calls help?",
        options: ["Yes", "No"],
      },
      { key: "l_practice", q: "Do you practice speaking out loud now?", options: ["Yes", "No"] },
    ] as const,
    /** Over the review marquee. The Trustpilot name/logo goes here only once the reviews really come from there. */
    reviewsTitle: "What people say after a few weeks",
    /** DRAFT reviews (see COPY.paywall.reviewsDraft): shown on local / previews only until real ones replace them. */
    reviews: [
      ["Ten minutes a day and my team stopped talking over me in stand-ups.", "@sarah.k"],
      ["I finally pause instead of saying “um”. My last pitch felt calm.", "@marco_d"],
      ["Short drills I can do on the bus. My voice sounds steadier on calls.", "@aisha.r"],
      ["I used to rush everything. Now people actually wait for my point.", "@tom.w"],
      ["English isn’t my first language. Clients ask me to repeat myself far less.", "@yuki.n"],
      ["Two weeks in, my interview answers sound like me, just clearer.", "@ben.l"],
    ] as [string, string][],
  },
  email: {
    title: "Enter your email to receive your personal",
    titleBlue: "Unmuted plan",
    label: "Email",
    placeholder: "you@example.com",
    privacy: "We respect your privacy and protect your data",
    bonus: "Make sure your email is valid – don’t miss your *BONUS!*",
    noSpam: "We’ll only use it to save your plan. No spam.",
    cta: "Show my plan",
    saving: "Saving…",
    invalid: "Please check your email.",
    failed: "That didn’t work. Check your connection and try again.",
    didYouMean: "Did you mean *{domain}*?",
  },
  profile: {
    label: "Your speaking profile",
    youre: "You’re",
    showed: "You showed *{n} of {max}* signs we look for",
    habits: "Habits to change first",
    voiceCheck:
      "Your voice check is being analysed. Your pace, pauses and filler words will be in your plan.",
    cta: "See my plan",
  },
  plan: {
    id: "Plan #UM-{n}",
    title: "Your personal Unmuted plan is ready!",
    chartCaption: "Your confidence level",
    now: "Now",
    after: "After {n} weeks",
    week: "Week {n}",
    blocks: [
      "Slowing down and pausing",
      "Fewer “ums”",
      "Breathing",
      "Staying clear under pressure",
    ],
    blockNotes: [
      "Speak at a pace people can follow.",
      "Swap filler words for a short pause.",
      "Breathe so your voice stays steady.",
      "Stay clear when it counts.",
    ],
    profileTitle: "Your speaking profile",
    factsTitle: "What you told us",
    cta: "Get my plan",
  },

  /** Screen 29: three slides that land one by one, then the paywall. {early} / {date} read "January 17". */
  commit: {
    slides: [
      { lead: "By {early}", main: "Pause", accent: "when it matters." },
      { lead: "By {date}", main: "Say it once.", accent: "Be understood." },
      { lead: "", main: "Let’s go!", accent: "" },
    ],
  },
  paywall: {
    /** Creative at the top (a /public path, e.g. "/video/paywall.mp4"). null shows the placeholder. */
    video: null as string | null,
    videoPlaceholder: "Your plan video goes here",
    timer: "Your personal discount is reserved for",
    expired: "Your discount has expired",
    title: "Your voice plan is ready",
    recap: { profile: "Profile", focus: "Focus", daily: "Daily time" },
    minutes: "{min} min a day",
    choose: "Choose your plan",
    popular: "Most popular",
    bestValue: "Best value",
    cta: "Get my plan",
    pay: "Pay with card, Apple Pay or Google Pay",
    then: "Then {price} {period}",
    perDay: "per day",
    fine: "You’ll be charged {intro} today for your first {period}. Then {renew} {renewPeriod} until you cancel. Cancel anytime. 30-day money-back guarantee.",
    proofTitle: "People like you",
    rating: "[4.7] ★ · [App Store / Trustpilot]",
    users: "[N] people use Unmuted",
    /**
     * DRAFT reviews written for layout, not from real users. Publishing invented reviews as genuine is illegal
     * (FTC rule on fake reviews, 16 CFR 465), so they only render where DEMO_TOOLS is on (local + previews).
     * Replace with real reviews (with permission), then set reviewsDraft to false.
     */
    reviewsDraft: true,
    reviews: [
      [
        "I used to rush through my updates in meetings. After two weeks of the pause drills, people actually wait for me to finish.",
        "@maria_k",
      ],
      [
        "Ten minutes a day on the train. My manager said my last presentation was the clearest one I’ve given.",
        "@dan.r",
      ],
      [
        "English is my second language. Slowing down and stressing the key words did more than any accent course.",
        "@lucia.m",
      ],
    ] as [string, string][],
    /** "Your plan" block: three tabs that rotate on their own, each with its own animation. Numbers are examples. */
    yourPlan: {
      title: "Your plan:",
      fallbackTopic: "Communication",
      sub: "A personal plan for the next {period} to strengthen how you speak in real-life moments.",
      tabs: [
        { id: "daily", label: "Daily plan" },
        { id: "progress", label: "Progress" },
        { id: "community", label: "Community" },
      ],
      daily: {
        day: "Day 5",
        meta: "3 drills · {min} min",
        drills: ["Slow down", "Pause on purpose", "Say it once"],
        start: "Start",
      },
      progress: {
        caption: "Example: clarity score over 4 weeks",
        weeks: ["Week 1", "Week 2", "Week 3", "Week 4"],
        values: [38, 52, 66, 81],
      },
      community: {
        caption: "Example: this week’s practice streaks",
        you: "You",
        others: ["Alex", "Maya", "Sam"],
        scores: [21, 18, 16, 12],
        unit: "days",
      },
    },
    science: "People who *heard* a pitch rated the speaker as smarter than people who *read* it.",
    scienceSource: "Schroeder & Epley, Psychological Science, 2015",
    guarantee: "30-day money-back guarantee",
    guaranteeBody: "Not for you? Ask for a refund within 30 days of your first payment.",
    faqTitle: "Questions",
    faq: [
      ["How do I get the app?", "[Decide: web app link or app store download (spec §8).]"],
      ["Is my voice private?", "Your recordings are private to you. You can delete them anytime."],
      [
        "Will it work with my accent?",
        "Yes. We train clarity, so people understand you the first time.",
      ],
      ["How much time does it take?", "5 to 20 minutes a day, as you chose."],
      ["How do I cancel?", "Anytime, in two taps. No emails or calls."],
      ["What if it’s not for me?", "Ask for a refund within 30 days of your first payment."],
    ] as [string, string][],
    again: "Start today",
    payTitle: "Payment method",
    payCta: "Pay {price}",
    paying: "Checking…",
    payError: "Check your payment details and try again.",
    mockNote:
      "Test checkout: payment isn’t connected to our server yet, so nothing will be charged.",
    mockDoneTitle: "Details accepted",
    mockDoneBody:
      "Stripe accepted your payment details. The payment server isn’t connected yet, so *{price} was not charged*.",
    checkoutTitle: "Checkout isn’t connected yet",
    checkoutBody:
      "This funnel is in development: Stripe is mocked. You picked the *{plan}* for *{price}*.",
    close: "Close",
  },
};
