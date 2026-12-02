import type { Metadata } from "next";
import { V2Page } from "@/funnels/v1/V2Page";

export const metadata: Metadata = { title: "Unmuted v2 green" };

/** Re-read Stripe prices and coupons at most every 5 minutes (ISR); the key never reaches the browser. */
export const revalidate = 300;

/** Unmuted v2 green: v2's screens in the graphite + lime look, paywall board L, with its own saved run. */
export default function Page() {
  return <V2Page funnel="v2-green" />;
}
