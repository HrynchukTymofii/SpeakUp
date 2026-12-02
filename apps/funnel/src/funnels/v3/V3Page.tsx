import { PRICE_SETS } from "@/config/funnel";
import { loadStripePlans, stripeKey } from "@/lib/stripe-plans";
import { v3Theme } from "./keys";
import type { V3Funnel } from "./types";
import { V3App } from "./V3App";

/**
 * Page body of a v3 funnel: Stripe plans read on the server, and the look set before the first paint, so the page
 * never flashes in the quiz's colours.
 */
export async function V3Page({ funnel }: { funnel: V3Funnel }) {
  const plans = await loadStripePlans(stripeKey(), PRICE_SETS.control);
  return (
    <>
      <script
        dangerouslySetInnerHTML={{
          __html: `document.documentElement.classList.add(${JSON.stringify(v3Theme(funnel))})`,
        }}
      />
      <V3App plans={plans} funnel={funnel} />
    </>
  );
}
