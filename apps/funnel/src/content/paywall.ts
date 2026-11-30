/**
 * Copy for the paywall, checkout sheet, success pages and cookie banner.
 * Markup: *cobalt emphasis*, **bold**, {placeholders}. Prices live in config/funnel.ts (PRICE_SETS).
 */

export const PAYWALL = {
  title: "Your plan is ready",
  summary: {
    moment: "Moment",
    noDeadline: "No deadline · 28-day plan",
    profile: "Profile",
    focus: "Focus",
    daily: "Daily time",
    minutes: "{min} min a day",
  },
  choose: "Choose your plan",
  chooseAgain: "Choose your plan again",
  cta: "Get my plan",
  bestValue: "Best value",
  then: "Then {price} {period}",
  perDay: "per day",
  fine: "You’ll be charged {intro} today for your first {period}. Then {renew} {renewPeriod} until you cancel. Cancel anytime in Profile → Subscription. 30-day money-back guarantee.",
  guarantee: {
    title: "30-day money-back guarantee",
    body: "Not for you? Ask for a refund within 30 days of your first payment, right in the app: Profile → Subscription → Request a refund.",
  },
  inside: {
    title: "Inside Unmuted",
    session: {
      aria: "Today's session card",
      label: "Today’s session",
      day: "Day 5",
      meta: "3 drills · {min} min",
      drills: ["Ship or sheep?", "The very best job", "Tell me about yourself"],
      start: "Start",
      caption: "A short session every day",
    },
    feedback: {
      aria: "Feedback on a drill",
      verdict: "Almost.",
      score: "61",
      tip: "Put your tongue between your teeth for th.",
      you: "You",
      ref: "Ref",
      caption: "Feedback on every take",
    },
    progress: {
      aria: "Week 1 compared with today",
      label: "Same sentence",
      week1: "Week 1",
      today: "Today",
      caption: "Hear your own progress",
    },
  },
  research: {
    label: "Why voice matters",
    body: "People who *heard* job pitches thought the speaker was smarter than people who *read* the exact same words.",
    source: "Schroeder & Epley, Psychological Science, 2015",
  },
  faqTitle: "Questions",
  faq: [
    [
      "How do I get the app?",
      "Unmuted runs in your browser — no download. After you pay, we email you a link; open it in Safari or Chrome and add it to your home screen.",
    ],
    ["Is my voice private?", "Your recordings are private to you. You can delete them anytime."],
    [
      "Will it work with my accent?",
      "Yes. We train clarity, so people understand you the first time. Keeping your accent is a perfectly good goal.",
    ],
    ["How much time does it take?", "10 minutes a day, 3 short drills."],
    [
      "How do I cancel?",
      "In Profile → Subscription → Manage billing. Two taps, no emails or calls.",
    ],
    ["What if it’s not for me?", "Ask for a refund within 30 days of your first payment."],
  ] as [string, string][],
  footer: {
    support: "Support:",
    copy: "Copy",
    copied: "Copied",
    terms: "Terms",
    privacy: "Privacy",
    subscription: "Subscription terms",
    cookies: "Cookie settings",
  },
};

export const CHECKOUT = {
  today: "{price} today",
  then: "Then {price} {period} until you cancel.",
  close: "Close",
  email: "Email",
  edit: "Edit",
  done: "Done",
  bank: "Confirm with your bank",
  orCard: "or pay with card",
  card: "Card number",
  expiry: "Expiry",
  cvc: "CVC",
  zip: "ZIP code",
  pay: "Pay {price}",
  processing: "Processing…",
  confirmed: "Payment confirmed",
  secure: "Payments are handled by Stripe. 30-day money-back guarantee.",
  startFailed: "We couldn’t start the payment. Check your connection and try again.",
  failed: "Something went wrong. You haven’t been charged. Try again.",
  test: "Test mode. Cards:",
  threeDS: {
    title: "Bank verification",
    body: "Stripe’s 3-D Secure frame renders here, inside the sheet. This mock lets you pick the bank’s answer.",
    ok: "Complete",
    fail: "Fail",
  },
};

export const SUCCESS = {
  title: "You’re in.",
  inapp: {
    body: "One last step: open Unmuted in {browser} so it can use your microphone.",
    open: "Open in {browser}",
    fallback: "Button didn’t work? Two taps:",
    step1: "Tap {dots} at the {corner}",
    step2: "Choose **Open in {target}**",
    copy: "Copy link",
    copied: "Link copied",
    emailed: "We also emailed you a link to **{email}**",
  },
  browser: {
    body: "Set a password so you can sign in on any device.",
    email: "Email",
    locked: "Locked",
    password: "Password",
    show: "Show password",
    hide: "Hide password",
    hint: "At least 8 characters.",
    short: "Use at least 8 characters.",
    cta: "Open Unmuted",
    footnote: "Your {plan} plan starts today. We sent the receipt to your email.",
  },
};

export const COOKIES = {
  title: "Cookies for measurement",
  body: "We use cookies to measure which ads bring people here and to improve the quiz.",
  accept: "Accept",
  decline: "Decline",
  privacy: "Privacy",
};
