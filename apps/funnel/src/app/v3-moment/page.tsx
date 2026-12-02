import type { Metadata } from "next";
import { V3Page } from "@/funnels/v3/V3Page";

export const metadata: Metadata = { title: "The Moment" };

/** Re-read Stripe prices and coupons at most every 5 minutes (ISR); the key never reaches the browser. */
export const revalidate = 300;

/** Unmuted v3 "The Moment": rebuilds the last time the visitor held something back, and plans for the next one. */
export default function Page() {
  return <V3Page funnel="v3-moment" />;
}
