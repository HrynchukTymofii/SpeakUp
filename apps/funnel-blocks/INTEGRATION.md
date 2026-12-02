# Unmuted block funnels · Backend integration guide

The app is front end only. Everything that needs a server is a mock behind an interface, marked
**`MOCK TO BE REPLACED`**:

```bash
grep -rn "MOCK TO BE REPLACED" src
```

Contracts are in `src/services/types.ts`, the one swap point is `src/services/index.ts`, mocks are in
`src/services/mock/*`. Screens and blocks only import `services` from `@/services`. The contracts and mocks are
the same as `apps/funnel`'s, so its [INTEGRATION.md](../funnel/INTEGRATION.md) is the reference for the
Stripe endpoints, the Conversions API forwarding and the app handoff.

| #   | Area                     | Contract            | Mock                                                                                                                            | Used on                                      |
| --- | ------------------------ | ------------------- | ------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------- |
| 1   | **Payments (Stripe)**    | `BillingService`    | `services/mock/billing.mock.ts`; prices from Stripe in `lib/stripe-plans.ts`, Payment Element options in `lib/stripe-client.ts` | Paywall, checkout                            |
| 2   | **Meta Pixel**           | `PixelAdapter`      | `services/meta/pixel.ts` — **real** when `NEXT_PUBLIC_META_PIXEL_ID` is set                                                     | Every event (after consent)                  |
| 3   | **Meta Conversions API** | `CapiTransport`     | `services/mock/capi.mock.ts`                                                                                                    | Every event (same `event_id` as the Pixel)   |
| 4   | **Product analytics**    | `AnalyticsService`  | `services/mock/analytics.mock.ts`                                                                                               | One `screen` per screen shown + named events |
| 5   | **Errors + web vitals**  | `MonitoringService` | `services/mock/monitoring.mock.ts`; hooks in `src/instrumentation-client.ts`, `app/error.tsx`, `components/funnel/Boot.tsx`     | Everywhere                                   |
| 6   | **Leads & answers**      | `LeadsService`      | `services/mock/leads.mock.ts` (answers keyed as the funnel definition names them)                                               | Email step, progress beacon                  |
| 7   | **Account handoff**      | `AccountService`    | `services/mock/account.mock.ts`; `APP_URL` in `lib/handoff.ts`                                                                  | After purchase                               |
| 8   | **Persistence**          | —                   | `lib/store.ts` (visitor; localStorage → sessionStorage → memory); each funnel's player saves its own progress                   | Whole funnel (resume on reload)              |

Screens never talk to the Pixel, CAPI or analytics directly: they call `services.tracking`
(`services/tracking.ts`), which adds experiment variants, ad context and the in-app flag to every event,
deduplicates Pixel/CAPI, and holds everything until cookie consent where it's required (`lib/consent.ts`).

## System screens (loader, paywall)

The block player draws block screens and the renderer's custom blocks; screens that need this app's services are
drawn by the app itself. `src/system/index.ts` exports them as `systemScreens`, by template id (the renderer's
`SystemScreens` contract): `loader_with_questions` and `loader_ring` → the plan loader, `paywall` → the paywall with
its Stripe checkout sheet. They are ports of `apps/funnel`'s v1 screens and get only the session from the player
(`answers`, `setAnswer`, `next`, `sessionId`):

- **Copy is code** (`src/system/copy.ts`), not the node's content: the node only places the screen.
- **Answer keys.** The screens read the definition's answers under the renderer's `UNMUTED_KEYS`
  (`@speakup/funnel-renderer/custom`: `situation`, `minutes`, `voice-now`, `voice-goal`, `big-moment`, …), the same
  keys the custom blocks read and the Unmuted v1 definition asks under, and score the profile with the renderer's
  `archetype`. The loader stores its three sheet answers with `setAnswer` under `LOADER_QUESTIONS` (`l-replay`,
  `l-warmup`, `l-practice`, also in `UNMUTED_KEYS`; option values, not labels) and leaves through `next()`.
- **Plans.** The page loads them (`loadStripePlans`, `lib/stripe-plans.ts`) and wraps the player in
  `PlansProvider` (`src/system/plans.tsx`); without it the paywall shows `PRICE_SETS.control`.
- **Visitor.** The picked plan and the email are the visitor's (`lib/store.ts`; the email is the lead the email
  screen saved through the player's `onLead`, never an answer). The discount deadline is kept per session under `PROGRESS_KEY_PREFIX`, so "start over" clears it.
- **Meta events.** `trackLead(sessionId, email)` and `trackInitiateCheckout` (`src/system/pixel.ts`) put the
  player's session id in their `eventId`, so a resubmitted email or a reload dedupes as on `/v1`. They go through
  `services.tracking`, so consent still gates the Pixel.
- **Checkout** is the same as `apps/funnel`'s: Stripe's Payment Element validates the details, the last step is
  **`MOCK TO BE REPLACED`** (`src/system/StripePay.tsx`), and nothing is charged.

## Consent

`NEXT_PUBLIC_CONSENT_MODE`: `eu` (default; asks visitors whose device time zone is in the EEA/UK/CH), `all`, or
`off`. The visitor's choice is stored in the visitor state; "Cookie settings" reopens the banner
(`openCookieSettings` in `components/funnel/ConsentBanner.tsx`).

## Env

Same names as `apps/funnel` (see `.env.example`): `NEXT_PUBLIC_META_PIXEL_ID`, `NEXT_PUBLIC_APP_URL`,
`NEXT_PUBLIC_SUPPORT_EMAIL`, `NEXT_PUBLIC_LEGAL_LINE`, `NEXT_PUBLIC_DEMO_TOOLS`, `NEXT_PUBLIC_CONSENT_MODE`,
`STRIPE_SECRET_KEY`, `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY`. Set them in `apps/funnel-blocks/.env.local` locally and
in this app's own Vercel project.
