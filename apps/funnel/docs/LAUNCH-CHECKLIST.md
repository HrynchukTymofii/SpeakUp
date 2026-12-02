# Launch checklist

What must be true before paid traffic. Items marked **(backend)** wait for the server work in INTEGRATION.md.

## Business decisions

- [ ] Final prices in `src/config/funnel.ts` (`PRICE_SETS`), matching Stripe Prices. The handoff's are placeholders.
- [ ] Legal texts: Terms, Privacy (must name Meta Pixel / CAPI, Stripe, analytics and error tools as processors), Subscription terms. Replace `src/app/legal/[doc]`.
- [ ] `NEXT_PUBLIC_SUPPORT_EMAIL` and `NEXT_PUBLIC_LEGAL_LINE` set in Vercel.
- [ ] Decide what "I stutter or stammer" (Q16) should lead to. Today it's recorded as `Q16_stutter` and the quiz continues.
- [ ] More diverse portraits for the opener (HANDOFF #3).
- [ ] Which countries you advertise in → `NEXT_PUBLIC_CONSENT_MODE` (`eu` default, `all`, or `off`).

## Configuration (Vercel → Settings → Environment Variables, Production)

- [ ] `NEXT_PUBLIC_META_PIXEL_ID=1939034780796178` in the funnel's Vercel project, **Production scope only** (empty in Preview and locally so test traffic stays out of the ad account), then redeploy: it is inlined at build time
- [ ] `NEXT_PUBLIC_APP_URL` (the Unmuted app)
- [ ] `NEXT_PUBLIC_DEMO_TOOLS` **unset** (debug panel and test cards off on production; on for previews)
- [ ] Custom domain; Meta domain verification for that domain

## Backend (see INTEGRATION.md)

- [ ] **(backend)** Stripe: checkout endpoint, Payment Element, webhooks; remove mock card fields
- [ ] **(backend)** Conversions API relay, and `Purchase` from the `invoice.paid` webhook with event id `purchase.<subscriptionId>`
- [ ] **(backend)** Leads + answers stored; app `/welcome` reads them by `ref`, and the email is no longer put in the URL (`src/lib/handoff.ts`)
- [ ] **(backend)** Account creation and the app login link
- [ ] **(backend)** Error reporting (e.g. Sentry) behind `services.monitoring`; product analytics behind `services.tracking`'s analytics

## Quality

- [ ] CI green on `main`, and the Playwright suites (to be re-imported, see README) green
- [ ] Visual review against the design screenshots (in the source repo `handoff/design`)
- [ ] Real-device pass: docs/DEVICE-TESTING.md, all 7 rows
- [ ] Meta Pixel on production, checked in Meta Events Manager → Test events (or the Meta Pixel Helper extension): a `/v1` visit sends one `PageView`, then `Lead` after the email step and `InitiateCheckout` when the checkout sheet opens
- [ ] From an EU time zone (consent mode `eu`), nothing reaches Meta before **Accept** on the consent banner
- [ ] Meta Events Manager → Test events: each event arrives once (Pixel + CAPI deduplicated)
- [ ] A real card purchase and refund on production, then cancel
