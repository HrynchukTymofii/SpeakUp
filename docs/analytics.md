# Product analytics (Amplitude)

How SpeakUp measures the landing page → funnel → paywall → app journey. Code:
[`apps/web/funnel/analytics.ts`](../apps/web/funnel/analytics.ts) (the only file that talks to
Amplitude) and [`apps/web/app/analytics-provider.tsx`](../apps/web/app/analytics-provider.tsx)
(starts it and keeps the user in step with Clerk).

## Consent (EU, EEA, UK, Switzerland)

Where the law asks for it, Amplitude starts only after the visitor accepts the cookie bar
(`components/cookie-banner.tsx`, `lib/consent.ts`). The proxy writes `consent_region` (`ask` or
`none`) from Vercel's `x-vercel-ip-country` header, and an unknown country is asked. The choice is
kept in `cookie_consent` for a year. Elsewhere Amplitude starts as before. Events from visitors
who decline are never sent, so funnel numbers from those countries cover only people who
accepted.

**Spec §6.2 names:** the Unmuted spec's events map onto the existing names so current charts
keep working:

- `screen_viewed` → `funnel_step_viewed`
- `answer_selected` → `funnel_answer`
- `email_submitted` → `funnel_email_submitted`
- `voice_check_skipped` → `funnel_voice_check_skipped`

`purchase_completed` from the payment webhook (server side) is not built yet (SPEC §12).

## Setup

1. Create an Amplitude project (the free Starter plan is enough to start). Use **two projects**,
   `SpeakUp (prod)` and `SpeakUp (dev)`, so test clicks never land in the real numbers.
2. Copy the project's **API key** (Settings → Projects → the project → General). It is a public
   browser key, not a secret.
3. Set `NEXT_PUBLIC_AMPLITUDE_API_KEY` in Vercel (Production: the prod key; Preview: the dev key or
   empty) and redeploy. Locally it can stay empty: events are then only logged to the browser
   console (`[analytics] …`).

Empty key = Amplitude is never started and nothing leaves the browser.

## Identity: one person across landing, funnel, app and (later) mobile

| Moment                     | What Amplitude knows                                                                                                                                                                                                                                                                                            |
| -------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| First visit (landing, `/`) | A random **device id** in a cookie on the parent domain (`.fibipals.com`), so the landing host and the app host share it. UTM parameters, referrer and ad click ids (`gclid`, `fbclid`…) are captured as attribution.                                                                                           |
| Funnel answers             | Each answer is also saved as a **user property** `funnel_<key>` (`funnel_goal`, `funnel_time`…), so any later chart can be split by goal.                                                                                                                                                                       |
| Sign-up in the funnel      | `setUserId(<Clerk user id>)`. Amplitude merges the anonymous device history into that user, so everything from the first ad click on belongs to the account.                                                                                                                                                    |
| Signed-in visits           | Same Clerk id on every page and every device where the person signs in. `plan` (`free`/`pro`) is kept as a user property.                                                                                                                                                                                       |
| Sign-out                   | `reset()`: a new anonymous device, so the next person on the same browser isn't counted as the previous account.                                                                                                                                                                                                |
| Mobile app (not built yet) | The app signs in with the same Clerk account and calls `setUserId(<Clerk user id>)` with Amplitude's React Native SDK in the **same Amplitude project**. Web funnel and app usage then show up as one user, with no extra data needed (no fingerprinting, no browser/location matching). See "Web → app" below. |

We never send emails, names, guest tokens, transcripts or recordings. The Clerk id (`user_…`) is
a pseudonymous id.

## What is captured automatically

- `[Amplitude] Page Viewed` on every page and every client-side route change, with the path only
  (no query string or hash), e.g. `/`, `/start/goal`, `/app`, `/app/practice/one-minute-topic`.
  This answers "what is the first screen, the second screen…" in Amplitude's **Journeys** chart.
- `[Amplitude] Start Session` / `End Session`, and attribution (UTM, referrer, click ids).
- Device, OS, browser and an approximate location (country, city) from the IP address.

Clicks, form fields, file downloads, network requests and web vitals are **not** autocaptured.
Autocaptured clicks and form fields could send text people type.

## Events

| Event                        | Where                                                    | Properties                                                                                                            |
| ---------------------------- | -------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| `funnel_started`             | the first screen of a visit                              | `step`                                                                                                                |
| `funnel_step_viewed`         | every funnel step                                        | `step` (id from `funnel/config.ts`), `index`, `variant_id` (the variation shown, if any), `section`, `screen_name`    |
| `funnel_answer`              | every answered question (incl. loader)                   | `step`, `value`                                                                                                       |
| `mic_permission_result`      | `mic` step                                               | `result`: `granted` · `denied` · `unsupported`                                                                        |
| `funnel_recording_submitted` | `exercise` step                                          | `durationMs`                                                                                                          |
| `funnel_signup_completed`    | `auth` step, after the anonymous check is claimed        | `step`                                                                                                                |
| `funnel_results_viewed`      | `results` step                                           | `score`                                                                                                               |
| `funnel_email_submitted`     | `email_gate` step, once the email is saved               | `step`, `domain` (never the address), `opt_in`                                                                        |
| `funnel_voice_check_skipped` | skippable `mic_permission` step, "Skip"                  | `step`                                                                                                                |
| `plan_selected`              | a plan picked on a paywall or /pricing                   | `plan_id`, `placement`                                                                                                |
| `timer_expired`              | the paywall's countdown runs out while it's shown        | —                                                                                                                     |
| `paywall_viewed`             | `paywall` step                                           | `placement`: `funnel`                                                                                                 |
| `funnel_free_plan_chosen`    | paywall, "Continue with the free plan"                   | —                                                                                                                     |
| `checkout_started`           | any "Upgrade to Pro" button                              | `placement`: `funnel` · `pricing` · `lesson`                                                                          |
| `checkout_closed`            | Paddle overlay closed without paying                     | `placement`                                                                                                           |
| `checkout_completed`         | Paddle reports a successful payment                      | `placement`, `currency`; **revenue** = the checkout total                                                             |
| `pro_activated`              | our API reports the account as Pro                       | `placement`                                                                                                           |
| `install_prompt_shown`       | the install card (`InstallCard`), once per screen        | `placement`: `landing` · `funnel` · `purchase` · `direct`; `platform`: `prompt` · `ios` · `in_app_browser` · `manual` |
| `install_prompt_accepted`    | the browser's install dialog, "Install" chosen           | `placement`                                                                                                           |
| `install_prompt_dismissed`   | the browser's install dialog, closed without installing  | `placement`                                                                                                           |
| `app_installed`              | the browser reports the app was installed (any way)      | —                                                                                                                     |
| `recording_submitted`        | any recording in the app (lessons, practice, challenges) | `exercise` (slug), `exerciseType`, `durationSec`                                                                      |
| `results_viewed`             | results page, once the analysis is done                  | `status`: `completed` · `failed`, `exercise`, `score`                                                                 |
| `lesson_completed`           | the "Lesson complete!" screen                            | `lesson`, `course`                                                                                                    |

**Funnel context.** While a funnel is open, every event (the `funnel_*` events above and also
`paywall_viewed`, `checkout_*` and `pro_activated` fired from it) carries two more properties, set
once with `setEventContext()` instead of by each caller:

| Property         | Value                                                                                            |
| ---------------- | ------------------------------------------------------------------------------------------------ |
| `funnel_id`      | the funnel's slug, e.g. `main`                                                                   |
| `funnel_version` | the funnel's content revision the visitor saw (`Funnel.version`), so edits can be compared       |
| `test_run`       | `true` only in an admin's test run (`/admin/funnels/<slug>/try`): filter it out of funnel charts |

The context is cleared when the funnel closes; a property passed to `track()` wins over it.

To add an event: add its name to `AnalyticsEvent` in `funnel/analytics.ts`, call `track()` and
add a row here.

## The funnel today, step by step

The paths below are the default funnel at `/start`. The same steps under `/f/<slug>/<step>` (ad
links) fire the same events; tell funnels apart with the `funnel_id` / `funnel_version`
properties, not the path.

Build this as one **Funnel Analysis** chart in Amplitude (conversion within 1 day, "any order" off).
Steps marked _optional_ are skipped by some visitors; leave them out of the chart or use a
separate one.

| #   | Screen (path)                          | Event to use in the chart                       |
| --- | -------------------------------------- | ----------------------------------------------- |
| 1   | Landing `/` (site host)                | `[Amplitude] Page Viewed` where page path = `/` |
| 2   | Goal `/start/goal`                     | `funnel_step_viewed` where step = `goal`        |
| 3   | Hard situations `/start/situations`    | `funnel_step_viewed` step = `situations`        |
| 4   | Reflection `/start/reflection-1`       | `funnel_step_viewed` step = `reflection-1`      |
| 5   | First language `/start/language`       | `funnel_step_viewed` step = `language`          |
| 6   | Nervous symptoms `/start/symptoms`     | `funnel_step_viewed` step = `symptoms`          |
| 7   | Reflection `/start/reflection-2`       | `funnel_step_viewed` step = `reflection-2`      |
| 8   | Self-rating `/start/self-rating`       | `funnel_step_viewed` step = `self-rating`       |
| 9   | Time per day `/start/time`             | `funnel_step_viewed` step = `time`              |
| 10  | Mini-lesson video `/start/mini-lesson` | `funnel_step_viewed` step = `mini-lesson`       |
| 11  | Microphone `/start/mic`                | `mic_permission_result` result = `granted`      |
| 12  | Speaking check `/start/exercise`       | `funnel_recording_submitted`                    |
| 13  | Sign-up `/start/auth`                  | `funnel_signup_completed`                       |
| 14  | Results `/start/results`               | `funnel_results_viewed`                         |
| 15  | Upcoming moment `/start/deadline`      | `funnel_step_viewed` step = `deadline`          |
| 16  | Focus `/start/focus`                   | `funnel_step_viewed` step = `focus`             |
| 17  | Plan loader `/start/plan-loader`       | `funnel_step_viewed` step = `plan-loader`       |
| 18  | Your plan `/start/plan`                | `funnel_step_viewed` step = `plan`              |
| 19  | Paywall `/start/paywall`               | `paywall_viewed` placement = `funnel`           |
| 20  | Checkout opened                        | `checkout_started` placement = `funnel`         |
| 21  | Paid                                   | `checkout_completed` placement = `funnel`       |
| 22  | Install screen `/install` (_optional_) | `install_prompt_shown` placement = `funnel`     |
| 23  | First screen in the app `/app`         | `[Amplitude] Page Viewed` page path = `/app`    |
| 24  | First recording in the app             | `recording_submitted`                           |

Visitors who are already signed in pass step 13 without a form (their check is claimed at once,
which still fires `funnel_signup_completed`). People who choose the free plan leave at step 19 with
`funnel_free_plan_chosen` and continue at step 22.

Both paywall exits — the free plan and a completed upgrade — open the install screen `/install`
(step 22) on the way to `/app`. In the chart, step 22 is `install_prompt_shown` with placement
`funnel` (free plan) or `purchase` (after paying); keep it _optional_: people already running the
installed app skip the screen and fire nothing there. On browsers that can't show a prompt (iOS,
desktop Firefox) only `install_prompt_shown` fires, never `install_prompt_accepted`. Chrome often
offers its prompt only after the page has hydrated, so `manual` is provisional: the card shows
its heading but not the install options, and `install_prompt_shown` waits until Chrome's prompt
arrives (`platform: prompt`) or 1.5 s after the page's `load` event, or after the card appears if
that is later (`platform: manual`). It fires once, with the platform the person actually saw.
Using up Chrome's prompt settles it at once: the fallback shows straight away. A second tap on "Install the app" while the first dialog is open fires
nothing (there is no prompt left to show).
`app_installed` also fires for installs from the browser's own menu, so it is the count of real
installs. Upgrades on `/pricing` and `/app/billing` show the same install card right under "You're
on SpeakUp Pro", with placement `purchase`.

Useful extra charts:

- **Journeys** starting at `/app`: what people open first, second, third in the app.
- **Retention**: start event `funnel_signup_completed`, return event `recording_submitted`,
  split by the user property `funnel_goal` or `plan`.
- **Revenue LTV** from `checkout_completed` (revenue), split by first-touch UTM campaign.

## Web → app (mobile) handoff

The funnel always creates an account before the paywall, so the account is the link between web
and app:

1. The visitor pays on the web. Paddle's webhook makes the account Pro in our database (`/v1/me`
   then reports `plan: pro`).
2. The mobile app signs in with the same Clerk account (same email, same sign-in method). It reads
   the plan from `/v1/me`, so Pro is already unlocked. There is no separate in-app purchase for
   web buyers.
3. Amplitude sees the same `user_id` (the Clerk id) on both platforms, so "paid on the web →
   first lesson in the app" is one funnel in the same project.

Location, browser and other device details are not needed to match people. They are only for
segmenting charts.

## Limits and caveats

- **Ad blockers** block Amplitude for some visitors, so counts are a lower bound. We don't proxy
  it through our domain: the proxy's IP would replace the visitor's, and locations would be wrong.
- **Revenue** is what the browser saw at checkout (taxes included). The source of truth for
  billing is Paddle; a server-side event from the Paddle webhook would also catch renewals and
  refunds (not built, see `SPEC.md` §12).
- **Development** runs React in strict mode, which mounts effects twice, so a dev build with a key
  sends some events twice. Use the dev project.
- **Funnel insights in the editor** don't come from Amplitude: the web app reports the wires each
  visitor walks through a funnel's graph (routers and splits included) to the API, which stores
  them in `FunnelHop` and counts them per screen, wire and split branch (`docs/api.md`, "Funnel
  admin"). They count only sessions linked to a live funnel (no test runs), and keep counting
  unclaimed visitors after the 7-day cleanup deletes their session (the hops stay, unlinked).
- **Consent:** analytics starts without a cookie banner. For EU/UK visitors a consent banner may be
  required before Amplitude is started. Not built yet (see `SPEC.md` §12).
