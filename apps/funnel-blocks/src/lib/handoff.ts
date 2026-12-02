/**
 * Where buyers go after purchase: the Unmuted app's documented funnel entry (unmuted/INTEGRATION.md #4),
 * /welcome?ref=<checkout ref>. In production pass only `ref` and let the app read the answers server-side.
 */
export const APP_URL = (process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000").replace(
  /\/$/,
  "",
);

export function money(cents: number, currency = "usd"): string {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: currency.toUpperCase(),
  }).format(cents / 100);
}
