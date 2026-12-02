# Unmuted — block funnels (front end)

Plays funnels built from blocks ([`docs/funnel-blocks.md`](../../docs/funnel-blocks.md)): a definition of
screens, each a list of blocks, rendered by one generic player instead of hand-coded screens. Same stack as
`apps/funnel`: Next.js 16 (App Router) · React 19 · TypeScript · CSS Modules on the Cobalt Glow tokens
(`src/styles/tokens.css`).

This app started as a trimmed copy of `apps/funnel`: it keeps the shell every funnel needs (layout, error and
legal pages, consent, tracking, Meta Pixel, Stripe price loading, the UI kit and styles) and drops the quiz, the
hand-coded v1/v2 funnels, the funnel switcher and the debug panel. `apps/funnel` stays as it is; the two apps
share no code at runtime.

Everything that needs a server is mocked behind service contracts — see **[INTEGRATION.md](INTEGRATION.md)**.

## Run

This app is `@speakup/funnel-blocks` in the SpeakUp monorepo. It is its own service (own Vercel project and
subdomain) and only renders funnels: no admin, no sign-in. From the repo root:

```bash
pnpm install
cp apps/funnel-blocks/.env.example apps/funnel-blocks/.env.local   # optional, all values have dev defaults
pnpm --filter @speakup/funnel-blocks dev                           # http://localhost:3300
```

| Command                                                   | What it does            |
| --------------------------------------------------------- | ----------------------- |
| `pnpm --filter @speakup/funnel-blocks test`               | vitest                  |
| `pnpm --filter @speakup/funnel-blocks lint` / `typecheck` | ESLint / `tsc --noEmit` |
| `pnpm turbo run build --filter=@speakup/funnel-blocks`    | production build        |

Like `apps/funnel`, this app reads its env from its own folder (`apps/funnel-blocks/.env.local`), not the
repo-root `.env`. The variable names are the same as `apps/funnel`'s; each app has its own `.env.local` and its
own Vercel project, so their values can differ.

Workspace packages (`@speakup/shared`, and the block renderer once it lands) are compiled by Next with the app
(`transpilePackages` in `next.config.ts`).

## Try it

- `/` — a placeholder until the first block funnel (Unmuted v1) is wired in.
- `/legal/terms|privacy|cookies|subscription` — placeholder legal pages.

## Structure

```
src/
  app/                  routes: / (placeholder), /legal/[doc], error + 404 pages
  components/
    ui/                 buttons, rows, chips, Sheet (accessible), EmailField, Rich (copy markup), icons
    funnel/             Boot (attribution, tracking, web vitals), ConsentBanner, ErrorScreen
  content/              consent.ts, errors.ts, legal.ts (copy)
  config/funnel.ts      prices, experiments, flags, TTLs, storage keys, footer details
  lib/
    store.ts            visitor state: id, attribution, experiments, consent, email, purchase (persisted)
    consent.ts          who is asked, measurement gate
    experiments.ts      sticky variant assignment
    attribution.ts      fbclid → _fbc, _fbp, UTM, ad context
    stripe-plans.ts     paywall prices from Stripe (server), stripe-client.ts: Payment Element options
    email.ts            email suggestions and typo fixes; preload.ts, scrollLock.ts, device.ts, handoff.ts
  services/             contracts, registry (index.ts), mocks, Meta Pixel adapter, tracking facade
public/                 only the pictures and clips the Unmuted v1 content uses (copied from apps/funnel)
```

## Behaviour worth knowing

- **Visitor vs funnel progress**: `lib/store.ts` keeps who the visitor is (id, attribution, experiments,
  consent, email, purchase) under `unmuted-blocks:visitor`. A funnel's answers and path belong to its player,
  saved under a key that starts with `PROGRESS_KEY_PREFIX` (`unmuted-blocks:progress:`), so "Start over" on the
  error screen can clear every funnel's progress while keeping the visitor's id and consent.
- **Expiry**: an unfinished visit untouched for 7 days starts over; a purchase is forgotten after 30 days.
- **Consent**: EEA/UK/CH visitors (by device time zone) get a cookie banner. All of a funnel's screens share
  one route, so the screens place it themselves (`<ConsentBanner placement="inline" at="entry" />` on the
  opener, `placement="floating" at="paywall"` on the paywall). Until they accept, nothing goes to Meta or
  analytics and no cookies are set.
- **Measurement**: screens call `services.tracking` only; errors and web vitals go to `services.monitoring`.
- **Paywall prices** come from Stripe when `STRIPE_SECRET_KEY` is set (read on the server, cached 5 min; any
  error falls back to `src/config/funnel.ts`), exactly as in `apps/funnel` (see its README for the Stripe
  product and coupon setup).
- **Shared animations in CSS modules:** use the keyframes in `src/styles/globals.css` as
  `animation: var(--f-rise) …`; `src/styles/keyframes.test.ts` fails on a direct name.
- **Pictures**: `/img/*` is cached for 30 days, so when you replace a picture under the same name, bump the
  `?v=` on every path that uses it.
