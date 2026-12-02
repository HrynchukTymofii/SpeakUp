# Unmuted funnel · Backend integration guide

The funnel is front end only. Everything that needs a server is a mock behind an interface, marked **`MOCK TO BE REPLACED`**:

```bash
grep -rn "MOCK TO BE REPLACED" src
```

Same pattern as the Unmuted app: contracts in `src/services/types.ts`, the one swap point in `src/services/index.ts`,
mocks in `src/services/mock/*`. Screens only import `services` from `@/services`.

| #   | Area                     | Contract            | Mock                                                                                                                        | Used on                                                        |
| --- | ------------------------ | ------------------- | --------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------- |
| 1   | **Payments (Stripe)**    | `BillingService`    | `services/mock/billing.mock.ts`; card fields `CardFields` + `validateCard.ts` in `components/checkout/`                     | Paywall, checkout sheet                                        |
| 2   | **Meta Pixel**           | `PixelAdapter`      | `services/meta/pixel.ts` — **real** when `NEXT_PUBLIC_META_PIXEL_ID` is set                                                 | Every event (after consent)                                    |
| 3   | **Meta Conversions API** | `CapiTransport`     | `services/mock/capi.mock.ts`                                                                                                | Every event (same `event_id` as the Pixel)                     |
| 4   | **Product analytics**    | `AnalyticsService`  | `services/mock/analytics.mock.ts`                                                                                           | One `screen` per screen shown + named events → drop-off report |
| 5   | **Errors + web vitals**  | `MonitoringService` | `services/mock/monitoring.mock.ts`; hooks in `src/instrumentation-client.ts`, `app/error.tsx`, `components/funnel/Boot.tsx` | Everywhere                                                     |
| 6   | **Leads & answers**      | `LeadsService`      | `services/mock/leads.mock.ts`                                                                                               | Email step, tips opt-in, progress beacon                       |
| 7   | **Account handoff**      | `AccountService`    | `services/mock/account.mock.ts` + `lib/handoff.ts`                                                                          | Success page                                                   |
| 8   | **Persistence**          | —                   | `lib/store.ts` (localStorage → sessionStorage → memory)                                                                     | Whole quiz (resume on reload)                                  |

Screens never talk to the Pixel, CAPI or analytics directly: they call `services.tracking` (`services/tracking.ts`), which adds
experiment variants, ad context and the in-app flag to every event, deduplicates Pixel/CAPI, and holds everything until
cookie consent where it's required (`lib/consent.ts`).

`?debug=1` opens a panel that shows answers, scores, profile, gap, plan, experiments, consent, and every call the mocks "sent".

## 1 · Stripe

Never call Stripe secret APIs from the browser. Endpoints to add:

- `POST /api/billing/checkout` `{ planId, email, leadId, sessionId, attribution }` → create a Customer (metadata: leadId, sessionId, fbp, fbc, utm) and a Subscription with `payment_behavior: "default_incomplete"`, `expand: ["latest_invoice.payment_intent"]`. Return `{ clientSecret, subscriptionId, amount, currency }`.
  The intro price (e.g. $39.99 for 12 weeks, then $59.99 every 12 weeks) is a Subscription Schedule, or a first-period coupon on the renewal price.
- Front end: load Stripe.js **only when the checkout sheet opens** (not on the quiz) and mount the **Payment Element** where `Checkout.tsx` renders the mock card fields. Confirm with `stripe.confirmPayment({ elements, clientSecret, redirect: "if_required" })`.
- **3-D Secure** opens Stripe's modal inside the page. Keep `redirect: "if_required"`: redirects are fragile in Instagram/Facebook webviews.
- **Wallets**: `stripe.paymentRequest(...).canMakePayment()`. Apple Pay / Google Pay don't work in Meta in-app browsers; `walletSupport()` already returns none there, and the sheet hides the button.
- **Webhooks** (`invoice.paid`, `invoice.payment_failed`, `customer.subscription.deleted`) are the source of truth. On `invoice.paid` for the first invoice: create the app account, email the login link, and send the CAPI `Purchase` (see 3).
- Prices are placeholders from the handoff (`PLANS` in `billing.mock.ts`). Confirm before launch.

The mock follows Stripe's test cards: `4242…` succeeds, `4000 0027 6000 3184` asks for 3-D Secure, `4000 0000 0000 0002` declines, `…9995` insufficient funds, `…0069` expired.

## 2 · Meta Pixel (browser)

Set `NEXT_PUBLIC_META_PIXEL_ID` (digits only; set it in the funnel's Vercel project for Production only, it is inlined at build so redeploy after a change). An ID that isn't 10–20 digits turns the Pixel off, with a console warning in development. Once measurement is allowed, `pixel.ts` installs the `fbq` stub (events queue) and loads `fbevents.js` after the first paint (idle or first tap, max 3 s), so it never slows the opener down on 4G inside Instagram/Facebook. Declining consent calls `fbq('consent', 'revoke')`.
The Pixel sends **one `PageView` per page load**. The funnels `pushState` on every screen, so `fbq.disablePushState = true` is set before `init` to stop `fbevents.js` sending a `PageView` per screen; screens are measured by the funnel's own events instead.
After the email step it re-inits with advanced matching (`em`, `external_id`).

## 3 · Conversions API (server)

`tracking.track()` sends each event to the Pixel **and** to CAPI with the same `event_id`, so Meta deduplicates the pair. Replace `mockCapi.send` with `navigator.sendBeacon("/api/meta/events", JSON.stringify(event))`; the server adds `client_ip_address`, hashes `em` / `external_id` (SHA-256, if not already), and forwards to `POST https://graph.facebook.com/v{version}/{PIXEL_ID}/events`.

| Event                   | When                  | `event_id`                  | Data                           |
| ----------------------- | --------------------- | --------------------------- | ------------------------------ |
| `PageView`              | Pixel init            | (Pixel)                     |                                |
| `QuizStart` (custom)    | first answer on Q1    | auto                        | gender, ctx                    |
| `QuizComplete` (custom) | loader reached        | auto                        |                                |
| `Lead`                  | email submitted       | `lead.<sessionId>`          | profile; `em`                  |
| `CompleteRegistration`  | tips yes/no           | auto                        | status                         |
| `ViewContent`           | paywall shown         | auto                        | content_ids                    |
| `InitiateCheckout`      | checkout sheet opened | auto                        | value, currency, content_ids   |
| `AddPaymentInfo`        | Pay tapped            | auto                        | value, currency                |
| `Purchase`              | payment succeeded     | `purchase.<subscriptionId>` | value, currency, predicted_ltv |

**Purchase** should also be sent by the server from the `invoice.paid` webhook with the same `event_id` — it fires even if the buyer closes the webview right after paying.

`_fbp` / `_fbc` are computed in `lib/attribution.ts` (from `fbclid`) on the first page view and written as first-party cookies once measurement is allowed; they travel with every CAPI event and into Stripe metadata.

## 3b · Product analytics, errors, speed

- `analytics.screen(id, props)` fires once per screen shown with `{ step, stage, ms_on_previous, direction, variants, ctx, in_app }`. A funnel by screen id in PostHog/Amplitude gives drop-off per question, per ad context and per variant. Named events: `sheet_shown`, `email_invalid`, `plan_selected`, `checkout_opened`, `checkout_declined`, `checkout_3ds`, `faq_opened`, `cookie_consent`, `open_in_browser`, `account_password_set`.
- `monitoring.captureException` receives errors from React (`app/error.tsx`, `app/global-error.tsx`) and from outside React (`src/instrumentation-client.ts`). Init Sentry in `instrumentation-client.ts` and point the mock at it.
- `monitoring.vital` receives LCP, INP, CLS, FCP and TTFB from real users (`useReportWebVitals` in `components/funnel/Boot.tsx`), tagged with path, screen and in-app flag.

## 3c · Consent

`NEXT_PUBLIC_CONSENT_MODE`: `eu` (default; asks visitors whose device time zone is in the EEA/UK/CH), `all`, or `off`.
With a backend, use the edge's country header (Vercel: `x-vercel-ip-country`) instead of the time zone.
The visitor's choice is stored with the funnel state; "Cookie settings" in the paywall footer reopens the banner.

## 4 · Leads & answers

- `saveLead` → `POST /api/leads` with the email, all answers, profile and attribution. Keep the answers server-side: the app's `/welcome` reads them by checkout ref, and abandoned-quiz emails need them.
- `setMarketingConsent` → store the tips opt-in (double opt-in where the law requires it).
- `saveProgress` → optional beacon for drop-off analytics.

## 5 · App handoff

After payment the buyer goes to the app's documented entry (`unmuted/INTEGRATION.md` #4):
`{NEXT_PUBLIC_APP_URL}/welcome?email=…&ref=<subscriptionId>&goal=…&niche=…&minutes=…` (`lib/handoff.ts`).
In production pass only `ref` and let the app look up the rest.

- **In a Meta in-app browser** (`/success`, SU-inapp) the microphone doesn't work, so the page sends the buyer to Safari (`x-safari-https://`, iOS 17+) or Chrome (Android intent), with "Copy link" and two-tap instructions as fallback. The app's `/welcome` then sets the password.
- **In a normal browser** (SU-browser) the password is set here (`account.setPassword` → `POST /api/account/password`), then the app opens.

## Meta in-app browser notes (what the front end already does)

- Opener is static HTML (prerendered) with both portraits preloaded; JS isn't needed for first paint. The ad hook (`?ctx=`) is applied by an inline script before paint.
- No route changes inside the quiz: screens swap instantly, with one `history.pushState` per step, so Android back / iOS swipe / the webview's back step through the quiz. After a reload a guard entry keeps Back inside the quiz.
- Answers are written on every change and on `pagehide` (webviews get killed without warning); storage falls back to sessionStorage, then memory.
- Next screen's pictures are prefetched on idle; the paywall route is prefetched during the loader.
- Heights use `100dvh` with `-webkit-fill-available` fallback; CTAs sit in flow (sticky only on Q16, result, plan), never `position: fixed`, so the webview toolbars and keyboard don't cover them.
- Inputs are ≥16 px (no iOS zoom), use the right `inputMode`/`autocomplete`, and the checkout sheet scrolls inside itself with a body scroll-lock that works in WKWebView.
- Animations use only transform/opacity, run once, respect reduced motion; count-ups and the loader have timer fallbacks because `requestAnimationFrame` pauses in background webviews.
- Third-party scripts: none on the first paint (Pixel deferred, Stripe only in checkout once real).
