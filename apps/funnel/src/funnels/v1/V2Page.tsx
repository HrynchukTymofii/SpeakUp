import { PRICE_SETS } from "@/config/funnel";
import { loadStripePlans, stripeKey } from "@/lib/stripe-plans";
import { themeClasses, type V1Funnel } from "./keys";
import { V1App } from "./V1App";

/**
 * Page body of a themed funnel on the v1 screens (/v2 and its variants): Stripe plans read on the server, the look
 * set before the first paint (so it never flashes in v1's blue), the hero portraits preloaded.
 */
export async function V2Page({ funnel }: { funnel: Exclude<V1Funnel, "v1"> }) {
  const plans = await loadStripePlans(stripeKey(), PRICE_SETS.control);
  const classes = themeClasses(funnel);
  return (
    <>
      {classes.length > 0 && (
        <script
          dangerouslySetInnerHTML={{
            __html: `document.documentElement.classList.add(...${JSON.stringify(classes)})`,
          }}
        />
      )}
      <link rel="preload" as="image" href="/img/people/p-man-mid.webp?v=2" fetchPriority="high" />
      <link
        rel="preload"
        as="image"
        href="/img/people/p-woman-blonde-mid.webp?v=2"
        fetchPriority="high"
      />
      <V1App plans={plans} funnel={funnel} />
    </>
  );
}
