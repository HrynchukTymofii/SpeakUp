/**
 * Funnel configuration: environment flags, prices, footer details, experiments.
 * Everything a marketer or PM changes without touching screens lives here or in src/content/.
 */
import type { PricePlan } from "@/services/types";

/* ---------- Environment ---------- */

/** "production" | "preview" | "development". Vercel exposes NEXT_PUBLIC_VERCEL_ENV to Next.js automatically. */
export const DEPLOY_ENV =
  process.env.NEXT_PUBLIC_VERCEL_ENV ||
  (process.env.NODE_ENV === "production" ? "production" : "development");

/**
 * Demo tools: Stripe test-card shortcuts.
 * Default: on locally and on Vercel preview links, off on production. Force with NEXT_PUBLIC_DEMO_TOOLS=1 / 0.
 */
export const DEMO_TOOLS =
  process.env.NEXT_PUBLIC_DEMO_TOOLS === "1" ||
  (process.env.NEXT_PUBLIC_DEMO_TOOLS !== "0" && DEPLOY_ENV !== "production");

/**
 * Cookie consent before Meta Pixel / Conversions API / product analytics.
 *  - "eu":  ask visitors whose device time zone is in the EEA, UK or Switzerland (default)
 *  - "all": ask everyone
 *  - "off": never ask (only where you are sure no consent is required)
 */
export const CONSENT_MODE =
  (process.env.NEXT_PUBLIC_CONSENT_MODE as "eu" | "all" | "off" | undefined) ?? "eu";

/** localStorage key of the visitor state (id, attribution, experiments, consent, purchase). */
export const STORAGE_KEY = "unmuted-blocks:visitor";

/**
 * Prefix of the localStorage keys a funnel player saves its answers and path under. "Start over" clears every
 * key with this prefix, so give each funnel's player a storage key that starts with it.
 */
export const PROGRESS_KEY_PREFIX = "unmuted-blocks:progress:";

/** A saved, unfinished visit older than this starts over (answers like event dates go stale). */
export const RESUME_TTL_DAYS = 7;
/** After this, even a finished purchase is forgotten on this device. */
export const PURCHASE_TTL_DAYS = 30;

/* ---------- Footer & legal (HANDOFF "decide before build" #2) ---------- */

export const SUPPORT_EMAIL = process.env.NEXT_PUBLIC_SUPPORT_EMAIL || "[support email]";
export const LEGAL_LINE =
  process.env.NEXT_PUBLIC_LEGAL_LINE || "[Legal entity name], [registered address]";

/* ---------- Prices ---------- */

/**
 * Price sets. The `price` experiment picks one. Amounts in cents; `stripePriceId` is the Stripe Price charged today.
 * Placeholder prices from the handoff: confirm before launch.
 */
export const PRICE_SETS: Record<string, PricePlan[]> = {
  control: [
    {
      id: "w1",
      stripePriceId: "price_mock_trial_1w",
      name: "1-week trial",
      introAmount: 699,
      introLabel: "for 7 days",
      strikeAmount: null,
      renewAmount: 2999,
      renewLabel: "every 4 weeks",
      perDay: 100,
      bestValue: false,
      currency: "usd",
    },
    {
      id: "w4",
      stripePriceId: "price_mock_4w",
      name: "4-week plan",
      introAmount: 1999,
      introLabel: "for 4 weeks",
      strikeAmount: 2999,
      renewAmount: 2999,
      renewLabel: "every 4 weeks",
      perDay: 71,
      bestValue: false,
      currency: "usd",
    },
    {
      id: "w12",
      stripePriceId: "price_mock_12w",
      name: "12-week plan",
      introAmount: 3999,
      introLabel: "for 12 weeks",
      strikeAmount: 5999,
      renewAmount: 5999,
      renewLabel: "every 12 weeks",
      perDay: 48,
      bestValue: true,
      currency: "usd",
    },
  ],
};

/* ---------- Experiments ---------- */

export interface Experiment {
  /** Variant → traffic weight. Weight 0 = off, but still reachable with ?v=<experiment>:<variant> for QA or a dedicated ad. */
  variants: Record<string, number>;
}

/**
 * Active experiments. Assignment is sticky per visitor, can be forced from the ad URL (?v=price:b,default_plan:w4)
 * and is attached to every analytics, Pixel and CAPI event and to the lead / checkout. See docs/EXPERIMENTS.md.
 */
export const EXPERIMENTS = {
  /** Which entry in PRICE_SETS the paywall shows. Add a set above, then give it weight here. */
  price: { variants: { control: 100 } },
  /** Plan preselected on the paywall. */
  default_plan: { variants: { w12: 100, w4: 0 } },
} satisfies Record<string, Experiment>;

export type ExperimentId = keyof typeof EXPERIMENTS;
export type Variants = Partial<Record<ExperimentId, string>>;
