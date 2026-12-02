import type { Metadata } from "next";
import { PRICE_SETS } from "@/config/funnel";
import { UnmutedV1 } from "@/funnels/unmuted-v1/UnmutedV1";
import { loadStripePlans, stripeKey } from "@/lib/stripe-plans";

export const metadata: Metadata = { title: "Unmuted v1 (blocks)" };

/** Re-read Stripe prices and coupons at most every 5 minutes (ISR); the key never reaches the browser. */
export const revalidate = 300;

/** The Unmuted v1 funnel, played from its block definition (as apps/funnel's /v1). */
export default async function Page() {
  const plans = await loadStripePlans(stripeKey(), PRICE_SETS.control);
  return (
    <>
      <link rel="preload" as="image" href="/img/people/p-man-mid.webp" fetchPriority="high" />
      <link
        rel="preload"
        as="image"
        href="/img/people/p-woman-blonde-mid.webp"
        fetchPriority="high"
      />
      <UnmutedV1 plans={plans} />
    </>
  );
}
