import type { Metadata } from "next";
import { PRICE_SETS } from "@/config/funnel";
import { V1App } from "@/funnels/v1/V1App";
import { loadStripePlans, stripeKey } from "@/lib/stripe-plans";
import { THEMES } from "@/funnels/v1/keys";

export const metadata: Metadata = { title: "Unmuted v2" };

/** Re-read Stripe prices and coupons at most every 5 minutes (ISR); the key never reaches the browser. */
export const revalidate = 300;

/** Unmuted v2: v1's screens in the graphite / electric lime look, with its own saved run, for paywall experiments. */
export default async function Page() {
  const plans = await loadStripePlans(stripeKey(), PRICE_SETS.control);
  return (
    <>
      {/* Set the lime look before the first paint, so v2 never flashes in v1's blue. */}
      <script
        dangerouslySetInnerHTML={{
          __html: `document.documentElement.classList.add(${JSON.stringify(THEMES.v2)})`,
        }}
      />
      <link rel="preload" as="image" href="/img/people/p-man-mid.webp?v=2" fetchPriority="high" />
      <link
        rel="preload"
        as="image"
        href="/img/people/p-woman-blonde-mid.webp?v=2"
        fetchPriority="high"
      />
      <V1App plans={plans} funnel="v2" />
    </>
  );
}
