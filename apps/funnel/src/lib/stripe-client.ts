/**
 * Stripe in the browser: only the PUBLISHABLE key lives here. The Payment Element runs in "deferred intent" mode
 * (mode + amount, no clientSecret), so it renders Google Pay / Apple Pay / PayPal / card and validates them without
 * a server. Creating the subscription and confirming the payment needs the server endpoint, which is still a mock
 * (services.billing.createCheckout); see the paywall's checkout sheet.
 */
import { loadStripe, type Stripe, type StripeElementsOptionsMode } from "@stripe/stripe-js";
import { z } from "zod";
import type { PricePlan } from "@/services/types";

/** NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY if it is a publishable key; a secret/restricted key here is refused. */
export function publishableKey(
  env: string | undefined = process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY,
): string | undefined {
  const r = z
    .string()
    .regex(/^pk_(test|live)_\w+$/)
    .safeParse(env);
  if (env && !r.success)
    console.error(
      "[stripe] NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY is not a pk_ key; checkout stays mocked",
    );
  return r.success ? r.data : undefined;
}

let stripe: Promise<Stripe | null> | null = null;
/** Loads Stripe.js once, on first use (the paywall's checkout), not on page load. */
export function getStripe(key: string): Promise<Stripe | null> {
  stripe ??= loadStripe(key);
  return stripe;
}

/** Colours handed to Stripe's iframes, which can't read our CSS variables. */
export interface StripeTokens {
  primary: string;
  background: string;
  text: string;
  muted: string;
  danger: string;
  line: string;
}

/** The funnel's tokens (styles/tokens.css) resolved from the page, so the fields match the design system. */
export function readTokens(el: Element = document.documentElement): StripeTokens {
  const css = getComputedStyle(el);
  const v = (name: string) => css.getPropertyValue(name).trim();
  return {
    primary: v("--cobalt"),
    background: v("--surface"),
    text: v("--ink"),
    muted: v("--muted"),
    danger: v("--danger"),
    line: v("--line"),
  };
}

const INTER = "https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap";

/** Deferred-intent options: today's amount for the chosen plan, themed like the funnel. */
export function elementsOptions(plan: PricePlan, t: StripeTokens): StripeElementsOptionsMode {
  return {
    mode: "subscription",
    amount: plan.introAmount,
    currency: plan.currency,
    fonts: [{ cssSrc: INTER }],
    appearance: {
      theme: "stripe",
      variables: {
        colorPrimary: t.primary,
        colorBackground: t.background,
        colorText: t.text,
        colorTextSecondary: t.muted,
        colorDanger: t.danger,
        fontFamily: "Inter, system-ui, sans-serif",
        fontSizeBase: "16px",
        borderRadius: "12px",
        spacingUnit: "4px",
      },
      rules: {
        ".AccordionItem": { boxShadow: "none", borderColor: t.line },
        ".Input": { boxShadow: "none", borderColor: t.line },
      },
    },
  };
}
