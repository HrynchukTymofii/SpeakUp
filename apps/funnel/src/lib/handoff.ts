import { GOAL_LABEL } from "@/content/quiz";
import type { Goal } from "./quiz/types";
import type { FunnelState } from "./store";

/**
 * Link into the Unmuted app after purchase, using the app's documented funnel entry
 * (unmuted/INTEGRATION.md #4): /welcome?email=…&ref=<checkout ref>&goal=…&niche=…&minutes=…
 * In production pass only `ref` and let the app read the answers server-side.
 */
export const APP_URL = (process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000").replace(
  /\/$/,
  "",
);

const NICHE: Record<Goal, "confidence" | "clarity" | "presentation" | "presence"> = {
  work: "presence",
  interview: "confidence",
  presentation: "presentation",
  english: "clarity",
  friends: "presence",
  dates: "presence",
  confidence: "confidence",
};

export function appHandoffUrl(s: FunnelState): string {
  const q = new URLSearchParams();
  const email = s.purchase?.email ?? s.email;
  if (email) q.set("email", email);
  if (s.purchase) q.set("ref", s.purchase.subscriptionId);
  const goal = s.answers.Q3;
  if (goal) {
    q.set("goal", GOAL_LABEL[goal]);
    q.set("niche", NICHE[goal]);
  }
  // The app offers 5 / 10 / 15 minutes.
  const m = Math.min(15, Number(s.answers.Q22 ?? 10));
  q.set("minutes", String(m));
  return `${APP_URL}/welcome?${q.toString()}`;
}

export function money(cents: number, currency = "usd"): string {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: currency.toUpperCase(),
  }).format(cents / 100);
}
