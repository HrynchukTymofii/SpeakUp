/**
 * Copy of the app-drawn screens (loader, paywall), ported from apps/funnel/src/funnels/v1/content.ts
 * (COPY.loader, COPY.paywall and the phrase maps they use). It lives in code, not in the block
 * definition, because these screens are code: the definition only says where they sit.
 */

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

/** big moment inside a sentence ("before your {moment}"). */
export const MOMENT_PHRASE: Record<string, string> = {
  interview: "interview",
  presentation: "presentation",
  review: "pay talk",
  conversation: "hard conversation",
  date: "date",
  speech: "speech",
};

/** Voice goal labels, for the paywall's "Focus" line. */
export const VOICE_GOAL: Record<string, string> = {
  calm: "Calm",
  clear: "Clear",
  confident: "Confident",
  warm: "Warm",
  convincing: "Convincing",
  strong: "Strong",
  friendly: "Friendly",
  relaxed: "Relaxed",
  smart: "Smart",
  interesting: "Interesting",
  natural: "Natural",
};

/** Archetype names (the plan screen's profile), for the paywall recap. */
export const ARCHETYPE_NAMES = {
  rusher: "The Rusher",
  quiet_expert: "The Quiet Expert",
  over_explainer: "The Over-Explainer",
  mumbler: "The Mumbler",
  monotone: "The Monotone",
} as const;
export type Archetype = keyof typeof ARCHETYPE_NAMES;

/** One question the loader asks in a sheet, stored under `key` as one of the option values. */
export interface LoaderQuestion {
  key: string;
  q: string;
  options: readonly { value: string; label: string }[];
}

const yesNo = [
  { value: "yes", label: "Yes" },
  { value: "no", label: "No" },
] as const;

export const LOADER_COPY = {
  /** The chapter the loader sits in (the header's stage). */
  section: { n: 4, label: "Your plan" },
  title: "Building your plan…",
  steps: [
    "Checking your speaking habits",
    "Picking practice for {goal}",
    "Planning around your {moment} on {date}",
  ],
  stepNoMoment: "Planning your first 4 weeks",
  quick: "To improve your recommendations, please specify",
  /** One per step, asked at LOADER_ASK_AT of it. v1 stored the label; blocks store the value. */
  questions: [
    {
      key: "l-replay",
      q: "Do you replay talks in your head afterwards?",
      options: [
        { value: "often", label: "Often" },
        { value: "sometimes", label: "Sometimes" },
        { value: "rarely", label: "Rarely" },
      ],
    },
    { key: "l-warmup", q: "Would a 2-minute warm-up before big calls help?", options: yesNo },
    { key: "l-practice", q: "Do you practice speaking out loud now?", options: yesNo },
  ] satisfies LoaderQuestion[],
  /** Over the review marquee. The Trustpilot name/logo goes here only once the reviews really come from there. */
  reviewsTitle: "What people say after a few weeks",
  /** DRAFT reviews (see PAYWALL_COPY.reviewsDraft): shown on local / previews only until real ones replace them. */
  reviews: [
    ["Ten minutes a day and my team stopped talking over me in stand-ups.", "@sarah.k"],
    ["I finally pause instead of saying “um”. My last pitch felt calm.", "@marco_d"],
    ["Short drills I can do on the bus. My voice sounds steadier on calls.", "@aisha.r"],
    ["I used to rush everything. Now people actually wait for my point.", "@tom.w"],
    ["English isn’t my first language. Clients ask me to repeat myself far less.", "@yuki.n"],
    ["Two weeks in, my interview answers sound like me, just clearer.", "@ben.l"],
  ] as [string, string][],
};

export const PAYWALL_COPY = {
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
  mockNote: "Test checkout: payment isn’t connected to our server yet, so nothing will be charged.",
  mockDoneTitle: "Details accepted",
  mockDoneBody:
    "Stripe accepted your payment details. The payment server isn’t connected yet, so *{price} was not charged*.",
  checkoutTitle: "Checkout isn’t connected yet",
  checkoutBody:
    "This funnel is in development: Stripe is mocked. You picked the *{plan}* for *{price}*.",
  close: "Close",
};
