import type { FunnelDefinitionV2 } from "./funnel-graph.js";

/**
 * Unmuted v1 (docs/unmuted-v1-funnel.md, epic #92): about 31 screens in four sections, then the
 * paywall. It's data: the seed creates it as the draft of the funnel `unmuted`, to be reviewed,
 * given its creatives and plans in the editor, and published from there.
 *
 * Copy rule (SPEC §15.3): no invented numbers or testimonials. Where the spec has social-proof
 * figures or reviews, they're left out until the founder has real ones; the leaders are style
 * labels until legal approves real names and photos.
 */
export const UNMUTED_SLUG = "unmuted";
export const UNMUTED_NAME = "Unmuted v1";

const YOU = "You";
const SOUND = "How you sound";
const COST = "What it costs";
const PLAN = "Your plan";

const opt = (value: string, label: string, extra: object = {}) => ({
  id: value,
  value,
  label,
  ...extra,
});
const yesNo = [opt("yes", "Yes"), opt("no", "No")];

/** Days to the big moment: the date picked, else these presets, else four weeks. */
const calendar = {
  answer: "moment-date",
  days: { week: 7, "two-weeks": 14, month: 30, later: 60 },
  fallbackDays: 28,
};

export const UNMUTED_DEFINITION = {
  version: 2,
  start: "gender",
  nodes: {
    // ---------- Section 1: You ----------
    gender: {
      template: "single_choice",
      section: YOU,
      name: "Hero + gender",
      content: {
        heading: "You're smarter than you sound.",
        subtitle: "3-minute quiz · Get your personal voice plan",
        layout: "grid",
        question: { key: "gender" },
        options: [opt("man", "Man"), opt("woman", "Woman")],
      },
    },
    age: {
      template: "single_choice",
      section: YOU,
      content: {
        heading: "How old are you?",
        layout: "grid",
        question: { key: "age" },
        options: [
          opt("18-24", "18–24"),
          opt("25-34", "25–34"),
          opt("35-44", "35–44"),
          opt("45-54", "45–54"),
          opt("55-64", "55–64"),
          opt("65-plus", "65+"),
        ],
      },
    },
    "age-proof": {
      template: "reflection",
      section: YOU,
      name: "Reflection: people your age",
      content: {
        tone: "blue",
        art: "people",
        heading: "People aged {{q:age}} train their voice with Unmuted.",
        body: "A few minutes a day is enough to hear a difference.",
      },
    },
    "main-goal": {
      template: "single_choice",
      section: YOU,
      content: {
        heading: "What do you want to sound better at?",
        question: {
          key: "main-goal",
          savesTo: {
            field: "goal",
            map: {
              meetings: "meetings",
              interviews: "job-interviews",
              presentations: "presentations",
              pitching: "pitching",
              "small-talk": "conversations",
              dates: "conversations",
              english: "clarity",
            },
          },
        },
        options: [
          opt("meetings", "Meetings & calls at work"),
          opt("interviews", "Job interviews"),
          opt("presentations", "Presentations & public speaking"),
          opt("pitching", "Pitching (clients, investors)"),
          opt("small-talk", "Small talk & social life"),
          opt("dates", "Dates"),
          opt("english", "Speaking English clearly"),
        ],
      },
    },
    science: {
      template: "reflection",
      section: YOU,
      name: "Reflection: same words, different result",
      content: {
        tone: "blue",
        art: "read-vs-heard",
        heading: "Same words. Different result.",
        body: "In a study, people who heard a pitch rated the speaker as smarter than people who read the same words.",
        source: "Schroeder & Epley, Psychological Science, 2015",
      },
    },
    "weak-situations": {
      template: "multi_choice",
      section: YOU,
      content: {
        heading: "When do you feel least confident speaking?",
        subtitle: "Pick all that apply",
        question: { key: "weak-situations" },
        options: [
          opt("meetings", "In meetings"),
          opt("video-calls", "On video calls"),
          opt("groups", "Speaking to a group"),
          opt("boss", "With my boss"),
          opt("strangers", "With strangers"),
          opt("on-the-spot", "When I'm put on the spot"),
          opt("phone", "On the phone"),
          opt("second-language", "In a second language"),
        ],
      },
    },
    "role-model": {
      template: "single_choice",
      section: YOU,
      name: "Whose speaking inspires you",
      content: {
        heading: "Whose way of speaking inspires you most?",
        layout: "grid",
        question: { key: "role-model" },
        routeByAnswer: true,
        options: [
          opt("calm-leader", "The calm leader"),
          opt("storyteller", "The storyteller"),
          opt("visionary", "The visionary"),
          opt("warm-host", "The warm host"),
          opt("clear-teacher", "The clear teacher"),
          opt("someone-else", "Someone else"),
        ],
      },
    },
    "role-model-fact": {
      template: "reflection",
      section: YOU,
      name: "Reflection: the leader's habit",
      content: {
        tone: "blue",
        art: "speaker",
        heading: "Great speakers aren't born. They practise one habit at a time.",
        body: "We'll build those habits into your plan.",
      },
      variants: [
        { id: "default", default: true, content: {} },
        {
          id: "calm-leader",
          content: {
            heading: "Calm leaders pause. A pause before the key word makes people lean in.",
          },
        },
        {
          id: "storyteller",
          content: { heading: "Storytellers slow down on the words that matter." },
        },
        {
          id: "visionary",
          content: { heading: "Visionaries rehearse until three sentences sound effortless." },
        },
        {
          id: "warm-host",
          content: { heading: "Warm hosts smile with their voice: it lifts their pitch and pace." },
        },
        {
          id: "clear-teacher",
          content: { heading: "Clear teachers say one idea per sentence, then stop." },
        },
      ],
    },

    // ---------- Section 2: How you sound ----------
    "write-vs-talk": {
      template: "single_choice",
      section: SOUND,
      content: {
        heading: "Is this you?",
        quote: "I sound smarter when I write than when I talk.",
        question: { key: "write-vs-talk" },
        options: [
          opt("me", "That's me", {
            reaction: {
              heading: "You're not alone.",
              body: "It's a speaking skill, and it can be trained.",
            },
          }),
          opt("sometimes", "Sometimes"),
          opt("not-really", "Not really"),
        ],
      },
    },
    repeat: {
      template: "single_choice",
      section: SOUND,
      content: {
        heading: "Is this you?",
        quote: "People ask me to repeat myself.",
        question: { key: "repeat" },
        options: yesNo,
      },
    },
    fillers: {
      template: "single_choice",
      section: SOUND,
      content: {
        heading: "Is this you?",
        quote: "I say 'um', 'like' and 'you know' a lot.",
        question: { key: "fillers" },
        options: yesNo,
      },
    },
    "real-voice": {
      template: "reflection",
      section: SOUND,
      name: "Reflection: what they hear",
      content: {
        tone: "blue",
        art: "soundwave",
        heading: "You've never really heard your own voice.",
        compare: [
          { title: "What you hear", body: "Inside your head: deeper, fuller." },
          { title: "What they hear", body: "Through the air: the real you." },
        ],
        body: "Unmuted shows you what others hear.",
      },
    },
    "group-talk": {
      template: "single_choice",
      section: SOUND,
      content: {
        heading: "When people talk in a group, you usually…",
        question: { key: "group-talk" },
        options: [
          opt("talk-a-lot", "Talk a lot"),
          opt("listen", "Listen more"),
          opt("depends", "It depends"),
        ],
      },
    },
    "talked-over": {
      template: "single_choice",
      section: SOUND,
      content: {
        heading: "Someone talks over you. What do you do?",
        question: { key: "talked-over" },
        options: [
          opt("stop", "I stop talking", {
            reaction: {
              heading: "Ouch. That hurts.",
              body: "Good news: holding the floor is a technique. It's in your plan.",
            },
          }),
          opt("give-up", "I try, then give up", {
            reaction: {
              heading: "Ouch. That hurts.",
              body: "Good news: holding the floor is a technique. It's in your plan.",
            },
          }),
          opt("louder", "I keep talking, louder"),
          opt("calmly", "I keep talking, calmly"),
          opt("rarely", "It doesn't happen much"),
        ],
      },
    },
    "voice-now": {
      template: "multi_choice",
      section: SOUND,
      content: {
        heading: "How would a friend describe your voice?",
        subtitle: "Pick up to 2",
        layout: "chips",
        max: 2,
        question: { key: "voice-now" },
        options: [
          opt("quiet", "Quiet"),
          opt("fast", "Fast"),
          opt("flat", "Flat"),
          opt("soft", "Soft"),
          opt("nervous", "Nervous"),
          opt("clear", "Clear"),
          opt("warm", "Warm"),
          opt("loud", "Loud"),
        ],
      },
    },
    "calm-wins": {
      template: "reflection",
      section: SOUND,
      name: "Changing text: calm and clear",
      content: {
        tone: "navy",
        art: "soundwave",
        lines: [
          "Louder wins the moment.",
          "Faster sounds nervous.",
          "Calm and clear wins the room.",
        ],
      },
    },

    // ---------- Section 3: What it costs ----------
    "quiet-count": {
      template: "single_choice",
      section: COST,
      content: {
        heading: "Last month, how many times did you stay quiet when you had something to say?",
        question: { key: "quiet-count" },
        routeByAnswer: true,
        options: [
          opt("never", "Never"),
          opt("1-3", "1–3 times"),
          opt("4-10", "4–10 times"),
          opt("many", "Too many to count"),
        ],
      },
    },
    "quiet-cost": {
      template: "reflection",
      section: COST,
      name: "Reflection: ideas left unsaid",
      content: {
        tone: "navy",
        heading: "{{count}} times a year your best ideas stay in your head.",
        body: "People don't remember who had the idea. They remember who said it.",
        counter: { answer: "quiet-count", values: { "1-3": 2, "4-10": 7, many: 12 }, times: 12 },
      },
    },
    "big-moment": {
      template: "single_choice",
      section: COST,
      content: {
        heading: "Do you have a big moment coming up?",
        question: { key: "big-moment" },
        routeByAnswer: true,
        options: [
          opt("interview", "A job interview"),
          opt("presentation", "A presentation"),
          opt("pay-talk", "A talk about my job or pay"),
          opt("hard-talk", "A hard conversation"),
          opt("date", "A date"),
          opt("speech", "A speech at a wedding or party"),
          opt("none", "No, I just want to get better"),
        ],
      },
    },
    "moment-date": {
      template: "single_choice",
      section: COST,
      content: {
        heading: "When is it?",
        subtitle: "We'll plan backwards from that day.",
        question: { key: "moment-date" },
        options: [
          opt("week", "This week"),
          opt("two-weeks", "In 2 weeks"),
          opt("month", "In a month"),
          opt("later", "Later"),
          opt("date", "Pick a date", { pickDate: true }),
        ],
      },
    },
    "enough-time": {
      template: "reflection",
      section: COST,
      name: "Reflection: enough time",
      content: {
        tone: "blue",
        heading: "{{days}} days. That's enough time.",
        body: "{{days}} short practices before your big moment. To sound like you, on a good day.",
        calendar,
      },
      variants: [
        { id: "default", default: true, content: {} },
        {
          id: "no-moment",
          content: {
            heading: "4 weeks is enough to hear a real difference.",
            body: "A few minutes a day. To sound like you, on a good day.",
          },
        },
      ],
    },

    // ---------- Section 4: Your plan ----------
    "voice-goal": {
      template: "multi_choice",
      section: PLAN,
      content: {
        heading: "How do you want to sound?",
        subtitle: "Pick up to 2",
        layout: "chips",
        max: 2,
        question: { key: "voice-goal" },
        options: [
          opt("calm", "Calm"),
          opt("clear", "Clear"),
          opt("confident", "Confident"),
          opt("warm", "Warm"),
          opt("convincing", "Convincing"),
          opt("strong", "Strong"),
          opt("friendly", "Friendly"),
          opt("relaxed", "Relaxed"),
          opt("smart", "Smart"),
          opt("interesting", "Interesting"),
          opt("natural", "Natural"),
        ],
      },
    },
    minutes: {
      template: "single_choice",
      section: PLAN,
      content: {
        heading: "How much time can you practise each day?",
        subtitle: "A little every day works better than a lot once a week.",
        layout: "grid",
        question: { key: "minutes", savesTo: { field: "time" } },
        options: [
          opt("5", "5 min", { hint: "Easy" }),
          opt("10", "10 min", { hint: "Normal" }),
          opt("15", "15 min", { hint: "Serious" }),
          opt("20", "20 min", { hint: "Intense" }),
        ],
      },
    },
    "voice-check-test": {
      template: "split",
      content: {
        branches: [
          { id: "no-check", label: "No voice check", weight: 50 },
          { id: "check", label: "Optional voice check", weight: 50 },
        ],
      },
    },
    "voice-check": {
      template: "mic_permission",
      section: PLAN,
      name: "Optional voice check",
      content: {
        heading: "Want a free 30-second voice check?",
        subtitle: "Read one short sentence out loud. We'll measure pace, pauses and filler words.",
        buttonLabel: "Try it (30 sec)",
        skipLabel: "Skip for now",
      },
    },
    recording: { template: "recording", section: PLAN, content: {} },
    loader: {
      template: "loader_with_questions",
      section: PLAN,
      content: {
        heading: "Building your plan…",
        checklist: [
          "Checking your speaking habits",
          "Picking practice for {{q:main-goal|your goal}}",
          "Planning around your big moment",
        ],
        durationMs: 9000,
        fact: "Practising out loud trains different skills from reading about speaking.",
        questions: [
          {
            atPct: 30,
            heading: "Do you replay talks in your head afterwards?",
            question: { key: "replay" },
            options: [
              { value: "often", label: "Often" },
              { value: "sometimes", label: "Sometimes" },
              { value: "rarely", label: "Rarely" },
            ],
          },
          {
            atPct: 65,
            heading: "Would a 2-minute warm-up before big calls help?",
            question: { key: "warm-up" },
          },
        ],
      },
    },
    email: {
      template: "email_gate",
      section: PLAN,
      content: {
        heading: "Your plan is ready. Where should we send it?",
        optInLabel: "Send me 1 short speaking tip a week",
        buttonLabel: "Show my plan",
      },
    },
    profile: {
      template: "profile",
      section: PLAN,
      content: {
        heading: "You're {{q:archetype}}.",
        art: "person",
        question: { key: "archetype" },
        archetypes: [
          {
            id: "rusher",
            name: "The Rusher",
            tagline: "You have lots to say, but you say it fast.",
            habits: ["A fast voice", "'Um' and 'like'"],
            signs: [
              { answer: "voice-now", values: ["fast", "nervous"] },
              { answer: "fillers", values: ["yes"] },
            ],
          },
          {
            id: "quiet-expert",
            name: "The Quiet Expert",
            tagline: "You know your stuff, but the room doesn't hear it.",
            habits: ["A quiet voice", "Giving up the floor"],
            signs: [
              { answer: "voice-now", values: ["quiet", "soft"] },
              { answer: "talked-over", values: ["stop", "give-up"] },
              { answer: "quiet-count", values: ["4-10", "many"] },
            ],
          },
          {
            id: "over-explainer",
            name: "The Over-Explainer",
            tagline: "You say it three ways, to be sure. People stop listening at two.",
            habits: ["Long answers", "No clear point"],
            signs: [
              { answer: "write-vs-talk", values: ["me"] },
              { answer: "group-talk", values: ["talk-a-lot"] },
            ],
          },
          {
            id: "mumbler",
            name: "The Mumbler",
            tagline: "Your ideas are good. They just don't reach the back of the room.",
            habits: ["Swallowed words", "A voice that drops at the end"],
            signs: [
              { answer: "repeat", values: ["yes"] },
              { answer: "voice-now", values: ["soft"] },
            ],
          },
          {
            id: "monotone",
            name: "The Monotone",
            tagline: "Everything you say sounds equally important, so nothing stands out.",
            habits: ["A flat voice", "No pauses"],
            signs: [{ answer: "voice-now", values: ["flat"] }],
          },
        ],
      },
    },
    "plan-ready": {
      template: "plan_ready",
      section: PLAN,
      content: {
        heading: "Your plan is ready: {{q:main-goal|Speaking}}, by {{date}}",
        now: "voice-now",
        goal: "voice-goal",
        calendar,
        steps: [
          { title: "Slowing down and pausing", days: "Days 1–3" },
          { title: "Fewer 'ums'", days: "Days 4–6" },
          { title: "Breathing", days: "Days 7–9" },
          { title: "Staying clear under pressure", days: "Days 10–13" },
        ],
        buttonLabel: "Get my plan",
      },
    },
    commitment: {
      template: "reflection",
      section: PLAN,
      name: "Changing text: the commitment",
      content: {
        tone: "navy",
        lines: ["First: pause when it matters.", "In {{days}} days: say it once, be understood."],
        calendar,
        buttonLabel: "See my plan options",
      },
    },

    // ---------- Paywall ----------
    paywall: {
      template: "paywall",
      content: {
        heading: "Your personal voice plan is ready",
        timer: { minutes: 10 },
        recap: [
          { label: "Moment", value: "{{q:big-moment|Everyday talks}}" },
          { label: "Profile", value: "{{q:archetype}}" },
          { label: "Focus", value: "{{q:main-goal}}" },
          { label: "Daily time", value: "{{q:minutes}}" },
        ],
        chart: { now: "voice-now", goal: "voice-goal", calendar },
        inside: [
          "A short daily session: 3 drills, about 5 minutes",
          "Feedback on your pace, pauses and filler words",
          "A plan that adapts to your big moment",
        ],
        science:
          "Hearing a pitch made people rate the speaker as smarter than reading the same words (Schroeder & Epley, 2015).",
        guarantee: "30-day money-back guarantee",
        faq: [
          {
            question: "How do I get the app?",
            answer:
              "Right after payment you create your account, and the app opens in your browser.",
          },
          {
            question: "Is my voice private?",
            answer:
              "Yes. Recordings are used only to analyze your speaking, and you can delete them.",
          },
          {
            question: "Will it work with my accent?",
            answer: "Yes. Unmuted works on pace, pauses, filler words and clarity, not on accents.",
          },
          {
            question: "How much time does it take?",
            answer: "As much as you chose: {{q:minutes|a few minutes}} a day.",
          },
          {
            question: "How do I cancel?",
            answer:
              "Any time, from Billing in your account. You keep your plan until the period ends.",
          },
          {
            question: "What if it's not for me?",
            answer: "Write to us within 30 days and we'll refund you.",
          },
        ],
        freeExit: false,
      },
    },
  },
  edges: [
    { from: "gender", exit: "next", to: "age" },
    { from: "age", exit: "next", to: "age-proof" },
    { from: "age-proof", exit: "next", to: "main-goal" },
    { from: "main-goal", exit: "next", to: "science" },
    { from: "science", exit: "next", to: "weak-situations" },
    { from: "weak-situations", exit: "next", to: "role-model" },
    // Each style leads to the same reflection, in its own words.
    ...["calm-leader", "storyteller", "visionary", "warm-host", "clear-teacher"].map((style) => ({
      from: "role-model",
      exit: style,
      to: "role-model-fact",
      variant: style,
    })),
    { from: "role-model", exit: "someone-else", to: "role-model-fact" },
    { from: "role-model-fact", exit: "next", to: "write-vs-talk" },
    { from: "write-vs-talk", exit: "next", to: "repeat" },
    { from: "repeat", exit: "next", to: "fillers" },
    { from: "fillers", exit: "next", to: "real-voice" },
    { from: "real-voice", exit: "next", to: "group-talk" },
    { from: "group-talk", exit: "next", to: "talked-over" },
    { from: "talked-over", exit: "next", to: "voice-now" },
    { from: "voice-now", exit: "next", to: "calm-wins" },
    { from: "calm-wins", exit: "next", to: "quiet-count" },
    // "Never" skips the cost of staying quiet.
    { from: "quiet-count", exit: "never", to: "big-moment" },
    ...["1-3", "4-10", "many"].map((exit) => ({ from: "quiet-count", exit, to: "quiet-cost" })),
    { from: "quiet-cost", exit: "next", to: "big-moment" },
    // No big moment: no date to ask for, and four weeks instead of a countdown.
    ...["interview", "presentation", "pay-talk", "hard-talk", "date", "speech"].map((exit) => ({
      from: "big-moment",
      exit,
      to: "moment-date",
    })),
    { from: "big-moment", exit: "none", to: "enough-time", variant: "no-moment" },
    { from: "moment-date", exit: "next", to: "enough-time" },
    { from: "enough-time", exit: "next", to: "voice-goal" },
    { from: "voice-goal", exit: "next", to: "minutes" },
    { from: "minutes", exit: "next", to: "voice-check-test" },
    // A/B (spec §7, test 1): the optional voice check, or none.
    { from: "voice-check-test", exit: "no-check", to: "loader" },
    { from: "voice-check-test", exit: "check", to: "voice-check" },
    { from: "voice-check", exit: "next", to: "recording" },
    { from: "voice-check", exit: "skip", to: "loader" },
    { from: "recording", exit: "next", to: "loader" },
    { from: "loader", exit: "next", to: "email" },
    { from: "email", exit: "next", to: "profile" },
    { from: "profile", exit: "next", to: "plan-ready" },
    { from: "plan-ready", exit: "next", to: "commitment" },
    { from: "commitment", exit: "next", to: "paywall" },
  ],
} as const satisfies FunnelDefinitionV2 as unknown as FunnelDefinitionV2;
