/**
 * The new paywall of the v2 variants (screens/PaywallV2), from the design canvas boards F v2 / L (look "f"), G ("g")
 * and H ("h"). Copy, plan rows and the cards built from the answers, kept apart from the markup so they can be
 * tested. Amounts come from Stripe (PricePlan); the boards' figures were examples.
 */
import { money } from "@/lib/handoff";
import type { PlanId, PricePlan } from "@/services/types";
import { VOICE_GOAL, VOICE_NOW } from "./content.ts";
import type { PaywallLook } from "./keys.ts";
import type { Answers } from "./types.ts";

/** The middle plan (12 weeks) is "Most popular" and preselected, as on every board. */
export const POPULAR_PLAN: PlanId = "w4";

/**
 * How a plan is named: "12 weeks" / "12-week" from its intro period when that is also its renewal period (the owner's
 * 4 / 12 / 24-week plans with an intro price); otherwise (a trial) its Stripe product name, so a 7-day trial that
 * renews every 4 weeks is never called "4 weeks". `intro` is the first period ("7 days").
 */
export function planLength(p: PricePlan): {
  name: string;
  short: string;
  intro: string;
  plain: boolean;
} {
  const intro = p.introLabel.replace(/^for\s+/, "");
  const plain = intro === p.renewLabel.replace(/^every\s+/, "");
  const short = intro.replace(/s$/, "").replace(/\s+/, "-");
  return plain
    ? { name: intro, short, intro, plain }
    : { name: p.name, short: p.name, intro, plain };
}

/** "your 12-week plan" / "your 1-week trial". */
export const planPhrase = (p: PricePlan) => {
  const l = planLength(p);
  return l.plain ? `${l.short} plan` : l.name;
};

const offPct = (p: PricePlan) =>
  p.strikeAmount ? Math.round((1 - p.introAmount / p.strikeAmount) * 100) : 0;

export interface PlanRow {
  id: PlanId;
  on: boolean;
  name: string;
  /** Label above or on the card ("" = none): F labels every plan, G and H only the popular / best-value ones. */
  label: string;
  /** The popular / best-value plans get the filled label; F's other plans an outline one. */
  featured: boolean;
  today: string;
  strike: string;
  perDay: string;
  dayInt: string;
  dayCents: string;
}

/**
 * The plan cards. Pass plans already re-priced for an ended timer (no strikeAmount, `expired`): then no saving is
 * claimed, the featured plans keep "Most popular" / "Best value" without it, and F's other plans read "Regular price".
 */
export function planRows(
  plans: PricePlan[],
  selected: PlanId,
  look: PaywallLook,
  expired: boolean,
): PlanRow[] {
  return plans.map((p) => {
    const off = offPct(p);
    const top = p.id === POPULAR_PLAN ? "Most popular" : p.bestValue ? "Best value" : "";
    const { name } = planLength(p);
    const day = (p.perDay / 100).toFixed(2);
    const label =
      look !== "f"
        ? top
        : expired
          ? top || "Regular price"
          : off
            ? `${top || "Intro offer ·"} ${off}% off`
            : top;
    return {
      id: p.id,
      on: p.id === selected,
      name: look === "g" && top && off ? `${name} & save ${off}%` : name,
      label,
      featured: !!top,
      today: money(p.introAmount),
      strike: p.strikeAmount ? money(p.strikeAmount) : "",
      perDay: `$${day}`,
      dayInt: day.split(".")[0],
      dayCents: day.split(".")[1],
    };
  });
}

/** Under the first button. */
export function fineText(p: PricePlan, look: PaywallLook): string {
  const today = money(p.introAmount);
  const renew = `${money(p.renewAmount)} ${p.renewLabel}`;
  if (look === "f") return `You pay ${today} today, then ${renew}. Cancel anytime.`;
  if (look === "g")
    return `${today} today, then ${renew}. Renews automatically until you cancel. Cancel anytime in two taps.`;
  return `${today} today, then ${renew} until you cancel. 30-day money-back guarantee.`;
}

/** Under the second button: the renewal terms in full. */
export function legalText(p: PricePlan): string {
  return `Your ${planPhrase(p)} starts at an intro price of ${money(p.introAmount)}. After the first ${planLength(p).intro}, it renews at ${money(p.renewAmount)} ${p.renewLabel} until you cancel. You can cancel anytime in your account settings. Deleting the app does not cancel your subscription.`;
}

const labelsOf = (opts: { v: string; t: string }[], picked: string[] | undefined) =>
  (picked ?? [])
    .map((v) => opts.find((o) => o.v === v)?.t.toLowerCase())
    .filter(Boolean) as string[];
const cap = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);

/** The goal voice ("calm & confident"); someone who skipped the question gets the most common goal. */
function goal(a: Answers): string {
  const g = labelsOf(VOICE_GOAL, a.voice_goal);
  return (g.length ? g : ["clear", "confident"]).join(" & ");
}
const minutes = (a: Answers) => Number(a.minutes_per_day ?? "10");

/** The plan box's headline: "Calm & confident · 10 min/day". */
export function goalLine(a: Answers): string {
  return `${cap(goal(a))} · ${minutes(a)} min/day`;
}

/** The moment the plan prepares for, by the situation answer: [card title, two points, text]. */
const MOMENT: Record<string, [string, [string, string], string]> = {
  work: [
    "Meetings at work",
    ["Say your point in the first sentence", "Keep the floor when someone talks over you"],
    "We rehearse your next meeting with you, so you say your point out loud before you’re in the room.",
  ],
  presentation: [
    "Your presentation",
    ["A calm, strong first 30 seconds", "Pauses between slides instead of rushing"],
    "Your plan builds up to your next presentation, so on the day you’ve already said it out loud.",
  ],
  interview: [
    "Your job interview",
    ["A calm answer to “Tell me about yourself”", "Short, clear answers under pressure"],
    "We rehearse the questions you’ll hear, so your answers come out calm and clear on the day.",
  ],
  new_people: [
    "Meeting new people",
    ["Easy openers you can actually say", "Keeping a conversation going"],
    "Short practice talks so starting a chat with someone new feels easy, not scary.",
  ],
  casual: [
    "Everyday talks",
    ["Joining in without waiting for a gap", "Telling a story people enjoy"],
    "Drills from real conversations, so you join in and get heard in everyday talks.",
  ],
  english: [
    "Speaking English",
    ["Sounds and words you find hard", "Speaking without translating in your head"],
    "Daily English speaking practice, so the words come out without translating first.",
  ],
  dating: [
    "Dates",
    ["Easy openers that sound like you", "A steady voice when you’re nervous"],
    "Practise the talk before the date, so on the night your voice sounds like you, not your nerves.",
  ],
  other: [
    "Your big moments",
    ["Rehearse what you need to say", "Stay calm when it counts"],
    "Practise what you need to say, out loud, before the moments that matter to you.",
  ],
};

/** What we'll work on, by the difficulties answer: [title, text]. */
const FOCUS: Record<string, [string, string]> = {
  fast: [
    "Speaking too fast",
    "Pace drills with live words-per-minute, until slower feels natural.",
  ],
  nervous: ["Nerves", "Breathing and warm-ups that settle your voice before you speak."],
  words: [
    "Finding the right words",
    "Quick-answer drills that train you to start talking before the perfect word arrives.",
  ],
  train: [
    "Losing your thread",
    "Simple structures (point, reason, example) so you always know what comes next.",
  ],
  pronunciation: [
    "Pronunciation",
    "Listen, repeat and compare: the sounds that trip you up, one at a time.",
  ],
  clearly: [
    "Saying it clearly",
    "Say your point first, then explain. Short drills that make it a habit.",
  ],
  quick: ["Answering quickly", "Rapid-fire questions with a timer, so pauses stop feeling scary."],
  fluent: ["Fluency", "Read-aloud and retell drills that make your speech flow."],
};

export interface IncludeCard {
  label: string;
  title: string;
  /** SVG path (24×24, stroked). */
  icon: string;
  text: string;
  points: string[];
}

/** "Your plan includes": four cards from the answers; each falls back to a sensible default when one was skipped. */
export function includeCards(a: Answers): IncludeCard[] {
  const min = minutes(a);
  const focus = (a.difficulties ?? []).map((d) => FOCUS[d]).filter(Boolean);
  const first = focus[0] ?? FOCUS.clearly;
  const [moment, momentPoints, momentText] = MOMENT[a.situation ?? ""] ?? MOMENT.other;
  const g = goal(a);
  const now = labelsOf(VOICE_NOW, a.voice_now).join(" & ");
  return [
    {
      label: "Every day",
      title: `${min} min a day`,
      icon: "M12 6v6l4 2M12 2a10 10 0 100 20 10 10 0 000-20z",
      text: `${min} minutes a day, as you chose: a warm-up, one drill and a short recording.`,
      points: ["2 min warm-up for your voice", `${min - 2} min drill and recording`],
    },
    {
      label: "We’ll work on",
      title: first[0],
      icon: "M3 12h3l3-7 4 14 3-7h5",
      text: first[1],
      points:
        focus.length >= 2
          ? focus.slice(0, 2).map((f) => f[0])
          : [first[0], "Feedback after every recording"],
    },
    {
      label: "We’ll prepare you for",
      title: moment,
      icon: "M3 4h18v12H3zM8 20h8M12 16v4",
      text: momentText,
      points: [...momentPoints],
    },
    {
      label: "Your new voice",
      title: cap(g),
      icon: "M12 2a3 3 0 00-3 3v7a3 3 0 006 0V5a3 3 0 00-3-3zM19 10v2a7 7 0 01-14 0v-2M12 19v3",
      text: now
        ? `Your friends would call your voice ${now} today. Your plan trains it towards ${g}.`
        : `Your plan trains your voice towards ${g}, a little every day.`,
      points: now ? [`From ${now}`, `To ${g}`] : [`Goal: ${g}`, "Checked after every recording"],
    },
  ];
}

/** Copy shared by the three looks, and what differs per look (headings, button). */
export const PW2 = {
  timer: "Intro price reserved for",
  expired: "Your intro price has ended",
  tag: "Intro offer: up to 50% off. Go to plans",
  sub: ["Your plan is built from your answers.", "Start today at the intro price."],
  /** The header's rolling line; the last one repeats the first so the roll can loop without a jump. */
  phrases: [
    "Speak so people wait for you",
    "Great speakers aren’t born. They’re made.",
    "You’re smarter than you sound",
    "Pause instead of “um”",
    "Calm, clear, and finally heard",
  ],
  personal: "Your personalized plan",
  guarantee: [
    "30-day money-back guarantee",
    "Not for you? Full refund within 30 days, no questions asked.",
  ],
  cancel: "Cancel anytime, in two taps",
  secure: "Secure checkout · Powered by Stripe",
  includesSub: "Built from your answers · tap a card",
  unlockSub: "Everything in every plan",
  unlock: [
    ["Short drills, 5–20 minutes a day", "Fits a coffee break or the way to work"],
    ["Pace and clarity feedback on your voice", "See your speed and pauses after every take"],
    ["A plan for your next real moment", "Built around the meeting or talk you told us about"],
    ["Unlimited recordings", "Practise a line as many times as you need"],
    ["Progress you can see week by week", "Your pace, pauses and “ums” over time"],
  ] as [string, string][],
  faq: [
    [
      "How do I get access to Unmuted?",
      "Right after payment you create your account with the same email. Your plan is waiting there, so you can start the first drill straight away.",
    ],
    [
      "How can I cancel my subscription?",
      "Anytime, in your account settings, in two taps. You keep access until the end of the period you already paid for.",
    ],
    [
      "Why Unmuted?",
      "It trains how you speak, not just what you say: pace, pauses and a steady voice, in short daily drills built around your next real moment.",
    ],
    [
      "What if it’s not for me?",
      "Ask for a refund within 30 days of your first payment and you get the full amount back.",
    ],
  ] as [string, string][],
  /**
   * DRAFT reviews written for layout, not from real users: like v1's, they only render where DEMO_TOOLS is on (local
   * + previews), because publishing invented reviews as genuine is illegal (FTC rule on fake reviews, 16 CFR 465).
   */
  reviews: [
    {
      title: "I finally stopped rushing",
      who: "@maria_k",
      text: "I used to rush through my updates. After two weeks of pause drills, people wait for me to finish.",
    },
    {
      title: "Ten minutes on the train",
      who: "@dan.r",
      text: "Ten minutes a day on the train. My last presentation was my clearest yet.",
    },
    {
      title: "Better than an accent course",
      who: "@lucia.m",
      text: "English is my second language. Slowing down did more than any accent course.",
    },
    {
      title: "Monday stand-ups, solved",
      who: "@tom.b",
      text: "I dreaded our Monday stand-ups. Now I say my part without my voice shaking.",
    },
  ],
  draftNote: "Draft reviews, to swap for real ones.",
  moneyBack: {
    title: "Money-Back Guarantee",
    body: "We stand behind every Unmuted plan. Practise with it, and if you don’t feel a difference within 30 days of your first payment, we’ll refund you in full.",
    ask: "To ask for a refund, write to {email} within 30 days of your first payment. For the full terms, see our",
    link: "Subscription Terms",
  },
  footer: "These documents describe the rules for using Unmuted and your subscription.",
  /** Section headings per look; [plain, accented] where the board colours part of the heading. */
  heads: {
    f: {
      includes: ["Your plan includes", ""],
      unlock: ["What you get with ", "Unmuted"],
      reviews: ["People like you", ""],
      faq: ["We’re ready to answer your questions", ""],
      again: null,
    },
    g: {
      includes: ["Your plan includes", ""],
      unlock: ["What you get with Unmuted", ""],
      reviews: ["What people say", ""],
      faq: ["Questions? We’ve got answers", ""],
      again: ["Ready to sound calm and clear?", ""],
    },
    h: {
      includes: ["Your plan ", "includes"],
      unlock: ["What you ", "unlock"],
      reviews: ["People ", "like you"],
      faq: ["Got ", "questions?"],
      again: ["Start speaking with ", "calm and clarity"],
    },
  } as Record<PaywallLook, Record<string, [string, string] | null>>,
  /** The main button, and the timer bar's link. */
  cta: {
    f: () => "Get my plan",
    g: () => "Continue",
    h: (p: PricePlan) => `Start my ${planPhrase(p)}`,
  } as Record<PaywallLook, (p: PricePlan) => string>,
  barCta: { f: "Get my plan", g: "Continue", h: "Get my plan" } as Record<PaywallLook, string>,
};

/**
 * SVG path of a starburst seal: `points` tips at radius `outer`, notches at `inner`, centred on (cx, cy), first tip at
 * the top. Replaces the boards' hand-drawn seal, which wasn't closed and sat above its own circle.
 */
export function starburst(
  cx: number,
  cy: number,
  outer: number,
  inner: number,
  points: number,
): string {
  const r2 = (n: number) => Math.round(n * 100) / 100;
  const pts = Array.from({ length: points * 2 }, (_, k) => {
    const r = k % 2 ? inner : outer;
    const a = (Math.PI * k) / points - Math.PI / 2;
    return `${r2(cx + r * Math.cos(a))} ${r2(cy + r * Math.sin(a))}`;
  });
  return `M${pts.join("L")}Z`;
}
