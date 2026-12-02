import type { Metadata } from "next";
import { V2Page } from "@/funnels/v1/V2Page";

export const metadata: Metadata = { title: "Unmuted v2" };

/** Re-read Stripe prices and coupons at most every 5 minutes (ISR); the key never reaches the browser. */
export const revalidate = 300;

/** Unmuted v2: v1's screens in the graphite / electric lime look, with its own saved run, for paywall experiments. */
export default function Page() {
  return <V2Page funnel="v2" />;
}
