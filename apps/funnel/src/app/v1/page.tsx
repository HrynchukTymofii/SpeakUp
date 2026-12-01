import type { Metadata } from "next";
import { PRICE_SETS } from "@/config/funnel";
import { V1App } from "@/funnels/v1/V1App";
import { loadStripePlans, stripeKey } from "@/lib/stripe-plans";

export const metadata: Metadata = { title: "Unmuted v1" };

/** Re-read Stripe prices and coupons at most every 5 minutes (ISR); the key never reaches the browser. */
export const revalidate = 300;

/** The Unmuted v1 funnel (unmuted_v1_funnel_spec.md), built next to the quiz at /. */
export default async function Page() {
  const plans = await loadStripePlans(stripeKey(), PRICE_SETS.control);
  return (
    <>
      <link rel="preload" as="image" href="/img/people/p-man-mid.webp?v=2" fetchPriority="high" />
      <link
        rel="preload"
        as="image"
        href="/img/people/p-woman-blonde-mid.webp?v=2"
        fetchPriority="high"
      />
      <V1App plans={plans} />
    </>
  );
}
