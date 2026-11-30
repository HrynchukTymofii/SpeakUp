/**
 * Service contracts for the funnel. UI imports `services` from "@/funnel/quiz/services" only; mocks in ./mock implement these.
 * Swap a mock for a real implementation in ./index.ts — no screen changes needed (same pattern as the Unmuted app).
 */
import type { Variants } from "@/funnel/quiz/config/funnel";
import type { Answers, ProfileKey } from "@/funnel/quiz/lib/quiz/types";
import type { Attribution } from "@/funnel/quiz/lib/store";

/* ---------- Payments (Stripe) ---------- */

export type PlanId = "w1" | "w4" | "w12";

export interface PricePlan {
  id: PlanId;
  /** Stripe Price id of the intro price (mock: price_mock_*). */
  stripePriceId: string;
  name: string;
  introAmount: number; // cents
  introLabel: string; // "for 12 weeks"
  strikeAmount: number | null;
  renewAmount: number;
  renewLabel: string; // "every 12 weeks"
  perDay: number; // cents
  bestValue: boolean;
  currency: "usd";
}

/** Server: create Customer + Subscription (payment_behavior=default_incomplete) and return the PaymentIntent secret. */
export interface CheckoutIntent {
  clientSecret: string;
  subscriptionId: string;
  amount: number;
  currency: string;
}

export interface CardInput {
  number: string;
  expiry: string; // "MM / YY"
  cvc: string;
  zip: string;
}

export type ConfirmResult =
  | { status: "succeeded"; subscriptionId: string }
  | { status: "requires_action" } // 3-D Secure, rendered inside the sheet
  | { status: "declined"; code: string; message: string }
  | { status: "error"; message: string };

export interface BillingService {
  /** Plans of a price set (config/funnel.ts PRICE_SETS, chosen by the `price` experiment). */
  getPlans(priceSet?: string): PricePlan[];
  createCheckout(input: {
    planId: PlanId;
    priceSet: string;
    email: string;
    leadId: string | null;
    sessionId: string;
    attribution: Attribution;
    variants: Variants;
  }): Promise<CheckoutIntent>;
  /** stripe.paymentRequest(...).canMakePayment(). Wallets are not available in Meta in-app browsers. */
  walletSupport(): Promise<{ applePay: boolean; googlePay: boolean }>;
  confirmCard(intent: CheckoutIntent, card: CardInput): Promise<ConfirmResult>;
  confirmWallet(intent: CheckoutIntent): Promise<ConfirmResult>;
  /** Mock only: resolves the simulated 3DS frame. Real Stripe resolves it inside confirmCardPayment. */
  finish3ds(intent: CheckoutIntent, approved: boolean): Promise<ConfirmResult>;
}

/* ---------- Leads & answers ---------- */

export interface LeadsService {
  saveLead(input: {
    email: string;
    sessionId: string;
    answers: Answers;
    profile: ProfileKey;
    attribution: Attribution;
    variants: Variants;
  }): Promise<{ leadId: string }>;
  setMarketingConsent(leadId: string | null, optIn: boolean): Promise<void>;
  saveProgress(sessionId: string, screen: string, answers: Answers): void;
}

/* ---------- Account handoff to the app ---------- */

export interface AccountService {
  /** SU-browser: set a password for the account created at checkout, return the app URL to open. */
  setPassword(input: {
    email: string;
    password: string;
    subscriptionId: string;
  }): Promise<{ ok: true; appUrl: string } | { ok: false; message: string }>;
}

/* ---------- Product analytics (funnel drop-off) ---------- */

export interface AnalyticsService {
  /** One call per screen shown: the funnel report is built from these. */
  screen(id: string, props: Record<string, unknown>): void;
  /** Anything else worth counting (sheet opened, decline reason, back pressed…). */
  event(name: string, props?: Record<string, unknown>): void;
}

/* ---------- Errors and speed ---------- */

export interface WebVital {
  name: string; // LCP, INP, CLS, FCP, TTFB
  value: number;
  rating?: string;
  id: string;
}

export interface MonitoringService {
  captureException(error: unknown, context?: Record<string, unknown>): void;
  vital(metric: WebVital, context: Record<string, unknown>): void;
}

/* ---------- Meta Pixel + Conversions API ---------- */

export type MetaStandardEvent =
  | "PageView"
  | "ViewContent"
  | "Lead"
  | "CompleteRegistration"
  | "InitiateCheckout"
  | "AddPaymentInfo"
  | "Purchase";
export type MetaCustomEvent = "QuizStart" | "QuizComplete";

export interface TrackOptions {
  /** Shared by Pixel and CAPI for deduplication. Purchase uses `purchase.<subscriptionId>` so the Stripe webhook can reuse it. */
  eventId?: string;
  email?: string | null;
}

/** Browser Pixel adapter (real fbq, or a recorder when no Pixel id is set). */
export interface PixelAdapter {
  load(): void;
  revoke(): void;
  setUser(email: string, externalId: string): void;
  track(name: string, standard: boolean, data: Record<string, unknown>, eventId: string): void;
}

/** Conversions API event, as the backend should forward it to Meta. */
export interface CapiEvent {
  event_name: string;
  event_time: number;
  event_id: string;
  action_source: "website";
  event_source_url: string;
  user_data: {
    em?: string[];
    external_id?: string[];
    fbp?: string | null;
    fbc?: string | null;
    client_user_agent: string;
  };
  custom_data?: Record<string, unknown>;
}

export interface CapiTransport {
  send(event: CapiEvent): void;
}

/**
 * Measurement facade used by screens. Respects cookie consent: before consent nothing reaches Meta or analytics
 * (events wait in memory and are sent if the visitor accepts; dropped if they decline).
 */
export interface TrackingService {
  /** Call once per page load. */
  init(): void;
  /** Consent answered (or not required). */
  consentChanged(): void;
  /** After the email step: Pixel advanced matching + hashed email on CAPI events. */
  identify(email: string): void;
  track(
    name: MetaStandardEvent | MetaCustomEvent,
    data?: Record<string, unknown>,
    opts?: TrackOptions,
  ): void;
  screen(id: string, props?: Record<string, unknown>): void;
  event(name: string, props?: Record<string, unknown>): void;
}
