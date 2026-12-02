# Unmuted — web funnel (front end)

Meta ad → 3-minute quiz → result → plan → paywall → Stripe checkout → handoff to the Unmuted app.
Same stack and style as the app: Next.js 16 (App Router) · React 19 · TypeScript · CSS Modules on the Cobalt Glow tokens
(`src/styles/tokens.css`). Imported from the hand-coded funnel repo `andrikarpenko/unmuted-funnel`; built from its handoff (HANDOFF.md and the logic prototype are in `handoff/`).

Everything that needs a server is mocked behind service contracts — see **[INTEGRATION.md](INTEGRATION.md)**.

## Run

This app is `@speakup/funnel` in the SpeakUp monorepo. It is its own service (own Vercel project and
subdomain) and only renders funnels: no admin, no sign-in. From the repo root:

```bash
pnpm install
cp apps/funnel/.env.example apps/funnel/.env.local   # optional, all values have dev defaults
pnpm --filter @speakup/funnel dev                    # http://localhost:3200
```

| Command                                            | What it does                                                                                                                  |
| -------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| `pnpm --filter @speakup/funnel test`               | vitest: runs the handoff prototype in Node and compares 3000 random answer sets with our logic (`src/lib/quiz/logic.test.ts`) |
| `pnpm --filter @speakup/funnel lint` / `typecheck` | ESLint / `tsc --noEmit`                                                                                                       |
| `pnpm turbo run build --filter=@speakup/funnel`    | production build                                                                                                              |

Unlike `apps/web`, this app reads its env from its own folder (`apps/funnel/.env.local`), not the
repo-root `.env`: it is deployed on its own. The repo CI (`.github/workflows/ci.yml`) runs its
format check, lint, typecheck and test with every other package.

The Playwright suites (Instagram/Facebook/Safari flows, visual review) and the design screenshots
from the source repo were not imported; they come back with the launch phase.

## Try it

- `/` — the quiz. Ad hooks: `/?ctx=work|interview|presentation|english`.
- `/v1` — the Unmuted v1 funnel from [`docs/unmuted-v1-funnel.md`](../../docs/unmuted-v1-funnel.md) (4 sections, ~30 screens, its own paywall).
- `/v2` — Unmuted v2: the same screens and paywall as v1 for now (shared code: `V1App funnel="v2"`), with its own saved run (`STORAGE_KEYS` in `src/funnels/v1/keys.ts`). Every v1/v2 analytics event carries `funnel: "v1" | "v2"`. Where v2 diverges (the paywall first), it gets its own components. v2 has its own look, "Graphite / electric lime": `src/styles/theme-lime.css` re-maps the colour tokens under `html.theme-lime` (set by the page before paint, listed in `THEMES`); v1 and the quiz keep Cobalt Glow. Labels on accent fills read `--on-cobalt` / `--on-bright` so a theme can make them dark. Fixed-colour art reads a token too, e.g. the "Is this you?" quote marks use `--quote-mark`. Option rows in v2 show an emoji where v1 shows a picture, an object or the extrovert / introvert / ambivert art (`V2_EMOJI` in `src/funnels/v1/emoji.ts`, keyed by screen and answer, native emoji so each platform draws its own); yes / no answers keep their check / cross / dash icons, the agree scale shows 👎 / 👍 on its "somewhat" answers and keeps the cross / check on its "strongly" ones.
- `/v2-blue`, `/v2-green`, `/v2-graphite`, `/v2-violet` — the v2 screens (option emojis included) in four looks, each with its own saved run and analytics tag (`V2_VARIANTS` in `src/funnels/v1/keys.ts`; page body `V2Page`). Each look is a theme class on `<html>` (`THEMES`): `theme-blue`, `theme-lime` + `theme-green` (pill buttons; `/v2` keeps plain `theme-lime`), `theme-graphite` (Manrope) and `theme-violet` (Outfit), re-mapping colours, reflection-screen navy, button shape (`--r-btn`, `--glow-btn`) and font (`--font`; Manrope and Outfit load without preload). They show the new paywall from the design canvas (`screens/PaywallV2.tsx`, copy and plan rules in `paywall-v2.ts`) in their board's layout (`PAYWALL_LOOK`): F v2 for blue and green, G for graphite, H for violet. Its colours come from the theme's `--pw-*` tokens; plans, ended-timer prices, checkout and analytics events are v1's. A plan is named by its intro period ("12 weeks") when that matches the renewal, else by its Stripe name (a trial).
- `/v3-moment`, `/v3-gap` — the v3 funnels, on their own engine (`src/funnels/v3`): a funnel is a list of steps (data) rendered by one component per kind of step (`V3App`), with its own saved run and analytics tag (`funnel: "v3-moment" | "v3-gap"`, events `v3_*`). Copy can be a function of the answers so far, so later screens say back what the visitor told us; `showIf` hides a step and may only read earlier answers (a test checks it). Step kinds: `single` (also the opener, a row of big cells and a grid of picture cards), `multi`, `chips`, `statement`, `slider`, `rapid` (yes / no cards), `hold` (press and hold to commit), `info` (a reflection), `name`, `loader`, `email`, `result`, `paywall`.
  - **The Moment** (`moment/flow.ts`, look `styles/theme-v3-moment.css`: the app's light look straight from `tokens.css`, Red Hat Display headlines) rebuilds the last time the visitor didn't say what they meant and plans for the next one.
  - **The Gap** (`gap/flow.ts`, look `styles/theme-v3-gap.css`: the app's dark Stage with the cobalt glow, Lexend headlines) is an assessment that ends in a score. `gap/score.ts` works out four readings (presence, clarity, pace, composure) and a target from the answers; the screens say it is a reading of the answers, not a voice measurement, and that the target is a goal.
  - Both ask about what happened last time rather than for opinions and alternate rising questions with calmer reflections (`peak: true`; a test fails if two peaks follow each other). No emoji. The only numbers shown come from the visitor's own answers; the one research line reuses v1's wording and source.
  - Pictures come from the funnel's own library (`public/img/scenes`, `public/img/objects`, `public/video`). `v3/art.ts` maps answers to scenes: a place has a scene of how it went and one of how it can go; the replay shows the first, the result and paywall the pair. Picture cards take an object per option (`pic`). A reflection's `tone` (`light`, `navy`, `cobalt`, `stage`) and `art` (scene, clip, a year of dots, the practice demo, two waveforms) or `linesAs: "timeline"` are set per step, and a test fails if two reflections in one funnel share a tone and a shape. `screens/Visuals.tsx` draws them; `art.test.ts` checks every picture named is a real file.
  - The paywall (`v3/screens/Paywall.tsx`) has one structure in both looks: timer bar on scroll, the visitor's result, plans + button, what the plan does with their answers (`v3/plan.ts`), what every plan includes, reviews (draft: demo tools only), questions, plans again with the renewal terms, the guarantee. Plans, ended-timer prices, the checkout sheet and its copy are v1's (`v1/paywall-v2.ts`, `v1/screens/Paywall.tsx`).
- **Funnel switcher** — the dark tab on the right edge (dev and preview only, like the debug panel) lists every funnel in `src/funnels/registry.ts`, switches between them and restarts the current one.
- `/?debug=1` — QA panel: answers, scores, profile, Sound Gap, plan, experiments, consent, and every call the mocks made (Pixel, CAPI, Stripe, API, analytics, monitoring). Jump to any screen; restart.
- `/?v=default_plan:w4` — force an experiment variant (docs/EXPERIMENTS.md).
- `/plan` — paywall + checkout (needs a finished quiz). Test cards are one tap in the sheet.
- `/success?view=inapp|browser` — both success variants.

The debug panel and test cards are on locally and on Vercel preview links, off on production (`NEXT_PUBLIC_DEMO_TOOLS`).

## Structure

```
src/
  app/                  routes: / (quiz), /plan (paywall), /success, /legal/[doc], error + 404 pages
  screens/              one file per quiz screen + its CSS module; registry.ts maps screen id → component
    shared/             Frame (header + progress), shared parts (option rows, sheets, scene card, count-up)
  components/
    ui/                 buttons, rows, chips, Sheet (accessible), Rich (copy markup), icons
    funnel/             Boot (attribution, tracking, web vitals), ConsentBanner, NowGoal, DebugPanel, ErrorScreen
    checkout/           checkout sheet (+ mock card fields)
  content/              all copy: quiz.ts (questions, points, profiles), screens.ts, paywall.ts, images.ts
  config/funnel.ts      prices, experiments, flags, TTLs, footer details
  lib/
    quiz/               logic (path, scoring, profile, Sound Gap, habits, plan) — pure, tested against the prototype
    store.ts            persisted state: resume, expiry, migration
    nav.ts              history API: back/forward/reload inside the quiz
    consent.ts          who is asked, measurement gate
    experiments.ts      sticky variant assignment
    attribution.ts      fbclid → _fbc, _fbp, UTM
  services/             contracts, registry (index.ts), mocks, Meta Pixel adapter, tracking facade
  funnels/              registry.ts (the funnels the switcher lists) + one folder per extra funnel
    v3/                 the v3 engine: types.ts (step model), engine.ts (path, progress; tested), state.ts (own
                        store + history), shared.ts (closing questions), plan.ts (what is read back; tested),
                        art.ts (which picture goes with which answer; tested), moment/ and gap/ (the two
                        flows), screens/ (one component per step kind, Visuals.tsx, v3.module.css)
    v1/                 Unmuted v1: content.ts (all copy), logic.ts (path, dates, profile; tested), state.ts (own
                        store + history), screens/ (reuses the quiz's components, CSS modules and pictures)
docs/                   DEVICE-TESTING.md, EXPERIMENTS.md, LAUNCH-CHECKLIST.md
handoff/                HANDOFF.md + the logic prototype the parity test runs (design screenshots stay in the source repo)
```

## Behaviour worth knowing

- **Quiz logic** is a 1:1 port of the prototype. One intended difference: the prototype crashes when the event is 1–4 days away; here the plan blocks merge.
- **Saved progress** resumes on reload; it expires after 7 days, and an event date that has passed sends the visitor back to "When is it?".
- **Header** (both funnels): the Unmuted logo only on a funnel's first screen (v1 and the quiz: the colour `public/img/brand/unmuted-logo.webp`; `/v2` and its variants: the one-colour `unmuted-logo-mono.svg`, `logoFor` in `src/funnels/v1/keys.ts`, also on the new paywall, so it keeps its waves when drawn white on dark screens); later screens show the chapter name centred beside the back arrow. Under it, one rail with a circle at each chapter boundary: passed circles filled, the next one ringed, the rail filling within the chapter. In v1 / v2 each passed circle after the first also shows a white check (`Header` `checks`); the quiz keeps plain filled circles.
- **Navigation**: one history entry per screen, stamped with its step, so Back, Forward and the in-app browsers' own back all work; the loader is skipped on Back.
- **Consent**: EEA/UK/CH visitors (by device time zone) get a cookie banner on the opener of each funnel and on its paywall: in the page flow on the opener (quiz `/` at Q1, v1 hero), fixed at the bottom on the paywall (quiz `/plan`, v1 paywall screen). Boot places the quiz's paywall banner from the route; the v1 screens place their own, since all v1 screens share one route. Until they accept, nothing goes to Meta or analytics and no cookies are set; held events are sent on Accept and dropped on Decline.
- **Measurement**: every screen shown is an analytics event (with step, time on the previous screen, variants, ad context, in-app flag) → drop-off per question. Errors and web vitals go to `services.monitoring`.
- **Email step** (both funnels): suggestions show as a dropdown under the field (typed text + `@` + common domain, filtered after `@`), from `src/lib/email.ts`; typos get a "Did you mean" fix (v1 also fixes them on submit).
- **Portraits** (`public/img/people/`) are photos that fill their card (`object-fit: cover`). `/img/*` is cached for 30 days, so when you replace a portrait under the same name, bump the `?v=` on every path that uses it (a test fails on an unversioned path).
- **Paywall prices (v1)** come from Stripe when `STRIPE_SECRET_KEY` is set (read on the server, cached 5 min; any error falls back to `src/config/funnel.ts`). Each of the paywall's three cards is one Stripe Product, listed by id in `PRODUCT_IDS` (`src/lib/stripe-plans.ts`; test- and live-mode ids differ, so they must match the key's mode), charged at the Product's **default Price** (recurring, USD). For an intro discount, create a one-time ("once": off the first invoice) Coupon and restrict it to the Product ("Apply to specific products"), or put a Coupon's id in the Price's or Product's metadata as `intro_coupon` (that one wins). A restricted key needs Products, Prices and Coupons read. The paywall shows the price crossed out, price − coupon today, then the price; the name is the Price's nickname, else the Product's name, and the period ("every 3 months") comes from the Price. A product that can't be read falls back only its own card. Checkout: with `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY` set, "Get my plan" opens Stripe's Payment Element (deferred intent: mode `subscription`, today's amount, no clientSecret) themed with our tokens; "Pay" validates the details with `elements.submit()` and then stops — creating the subscription and `confirmPayment` need the server endpoint, so nothing is charged and the sheet says so. Wallet sheets (Google Pay, PayPal) may report an error after approval for the same reason.
- **Shared animations in CSS modules:** the keyframes in `src/styles/globals.css` (`f-rise`, `f-pop`, …) must be used as `animation: var(--f-rise) …` in a `.module.css`. Named directly, the module build renames them (`ui-module__x__f-rise`), they match nothing and silently don't play. `src/styles/keyframes.test.ts` fails on a direct name.
- **Q16 "I stutter or stammer"** (design only) is stored as `Q16_stutter` and continues; not scored. Decide what it should trigger.

Launch: **[docs/LAUNCH-CHECKLIST.md](docs/LAUNCH-CHECKLIST.md)**.
