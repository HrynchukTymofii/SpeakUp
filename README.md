# SpeakUp

Speaking & communication skills trainer: users record themselves speaking and get AI feedback on
pace, pauses, filler words, clarity and (for read-aloud tasks) accuracy.

The product spec is in [`SPEC.md`](./SPEC.md); all other documentation starts at
[`docs/README.md`](./docs/README.md).

## Repo layout

```
apps/
  web/      Next.js (App Router) + Tailwind — the UI           → http://localhost:3000
  funnel/   Next.js — public funnels only (own subdomain)       → http://localhost:3200
  funnel-blocks/ Next.js — plays block-built funnels (own subdomain) → http://localhost:3300
  admin/    Next.js — admin app: funnel editor, plans; own login (own subdomain) → http://localhost:3400
  api/      Fastify REST API                                    → http://localhost:4000
  worker/   BullMQ worker that runs audio analysis jobs
packages/
  db/       Prisma schema, migrations, seed, typed DB client
  shared/   Zod schemas + types shared by web/api/worker
infra/
  docker-compose.yml   Postgres 16 (host port 5433) + Redis 7 + LocalStack S3 (port 4566) for local dev
  localstack/          creates the local recordings bucket (private, encrypted, CORS for the web app)
  docker/entrypoint.sh container entrypoint (builds DATABASE_URL from the RDS secret)
  cdk/                 AWS CDK app (TypeScript): the production infrastructure
Dockerfile             production images for api, worker and the migration task
```

## Prerequisites

- Node.js 22.12+ (see `.nvmrc`)
- pnpm 10 (`npm install -g pnpm@10` or `corepack enable`)
- Docker Desktop (for Postgres, Redis and the local S3)

## Getting started

```bash
pnpm install
cp .env.example .env          # one .env at the repo root, used by every app
pnpm infra:up                 # start Postgres + Redis + local S3 in Docker
pnpm db:migrate               # apply migrations (creates tables)
pnpm db:seed                  # load the courses, lessons, exercises and the default funnel
pnpm dev                      # web + api + worker + funnel + funnel-blocks + admin (+ shared in watch mode)
```

Check it works:

- http://localhost:3000 — the landing page (`/start` for the funnel, `/app` after sign-in)
- http://localhost:4000/health — `{"status":"ok"}` (liveness)
- http://localhost:4000/health/ready — pings Postgres + Redis (readiness)
- the worker logs `worker ready`

Stop the databases with `pnpm infra:down` (data is kept in Docker volumes; local S3 recordings
are not persisted).

### Recordings storage (S3)

In dev, recordings go to **LocalStack** (an S3 emulator in Docker) — no AWS account needed.
`.env.example` already points at it (`S3_ENDPOINT=http://localhost:4566`, bucket
`speakup-recordings-dev`, credentials `test`/`test`). The browser uploads straight to S3 with a
pre-signed POST, so audio never passes through the API.

To use a **real AWS bucket** instead (region `us-east-1`, next to the database):

1. Create a private bucket: block all public access on, default encryption (SSE-S3) on.
2. CORS: allow `POST`, `GET`, `HEAD` from your web origin(s), expose `ETag`.
3. Lifecycle rule `expire-abandoned-uploads`: prefix `recordings/` + tag
   `upload-status=pending` → expire after 1 day. Every upload is signed with that tag; submitting
   the attempt removes it, so only recordings that were uploaded but never submitted are deleted.
   Add the same rule as `expire-abandoned-asset-uploads` for prefix `funnel-assets/` (funnel
   media admins upload: completing an upload removes the tag, so finished media never expires).
4. A dev IAM user (no console access) whose policy allows `s3:PutObject`, `GetObject`,
   `DeleteObject`, `PutObjectTagging`, `GetObjectTagging`, `DeleteObjectTagging` on
   `arn:aws:s3:::<bucket>/recordings/*` and `arn:aws:s3:::<bucket>/funnel-assets/*`, plus
   `s3:ListBucket` limited to those prefixes (so a missing file is a 404, not a 403). In prod the
   API's task role gets the same (no delete on `funnel-assets/*`); the worker's only
   `recordings/*`.
5. In `.env`: `S3_BUCKET`, `AWS_REGION`, the access key pair, and **empty** `S3_ENDPOINT`.

### Analysis (speech-to-text + AI feedback)

The worker needs two API keys in `.env` (it exits at startup with a clear error without them):

- `DEEPGRAM_API_KEY` — [Deepgram console](https://console.deepgram.com) → API keys.
- `ANTHROPIC_API_KEY` — [Claude Console](https://platform.claude.com) → API keys.
  `ANTHROPIC_MODEL` defaults to `claude-sonnet-5-5`.

Deepgram downloads each recording through a 10-minute pre-signed S3 link, so this needs the
real S3 bucket (it can't reach LocalStack on your machine).

The worker also needs **ffmpeg** to analyze the voice (pitch, loudness, real pauses). Install it
locally (`winget install Gyan.FFmpeg`, `brew install ffmpeg`, `apt install ffmpeg`) or point
`FFMPEG_PATH` at the binary. Without it, analyses still complete with transcript-only metrics
(a warning is logged per job). The Docker image ships it.

Flow: record → `/results/<attemptId>` waits for the worker (long-polling) → worker runs Deepgram →
decodes the audio (ffmpeg) → metrics + scores → Claude → the report appears.

### Web funnel (`/start`, `/f/<slug>`)

The landing page links to `/start`: questions → mini-lesson → an **anonymous** 45-second speaking
check → sign-up → results → plan → paywall (SPEC §15). How it works is documented in
[`docs/funnel-reference.md`](./docs/funnel-reference.md).

- **Two entry points:** `/start` renders the default funnel bundled in the web app and never calls
  the API. `/f/<slug>` (for ad links, e.g. `/f/main?utm_source=tiktok`) loads the live `Funnel`
  row from `GET /v1/funnels/:slug` (seeded: `main`, via `pnpm db:seed`). An unknown or draft slug
  is a 404; `/f/main` falls back to the bundled funnel when the API is down. Definitions are cached
  for 60 s, so a changed row shows up within a minute.

- **Bot check:** Cloudflare Turnstile. With the two `*TURNSTILE*` variables empty, dev uses
  Cloudflare's always-pass test keys. For real keys: Cloudflare dashboard → Turnstile → Add widget
  (hostname `localhost` for dev, your domain in prod).
- **Limits:** one baseline per funnel session, `FUNNEL_IP_DAILY_LIMIT` anonymous analyses per IP
  per day (Redis).
- **Cleanup:** the worker deletes unclaimed funnel sessions, their attempts and audio after 7 days
  (daily at 03:00 UTC).
- `speakup-funnel` (localStorage) holds one funnel at a time: opening a different funnel starts
  fresh (new answers and guest session); the same funnel at a newer revision keeps progress. It
  also keeps the first-touch UTM parameters and referrer host. To restart the funnel in a browser:
  DevTools → Application → Local Storage → delete `speakup-funnel`.

### Funnel app (`apps/funnel`)

A separate Next.js app that only renders funnels, deployed as its own Vercel project on its own
subdomain. Today it holds the hand-coded Unmuted quiz (quiz → result → plan → paywall → checkout),
with every server call still mocked (see [`apps/funnel/INTEGRATION.md`](./apps/funnel/INTEGRATION.md)).
It reads its env from `apps/funnel/.env.local` (template: `apps/funnel/.env.example`), not the
root `.env`. Run it alone with `pnpm --filter @speakup/funnel dev`; details in
[`apps/funnel/README.md`](./apps/funnel/README.md).

### Block funnel app (`apps/funnel-blocks`)

A second funnel-only Next.js app that plays funnels built from blocks
([`docs/funnel-blocks.md`](./docs/funnel-blocks.md)) instead of hand-coded screens, deployed as its
own Vercel project. It started as a trimmed copy of `apps/funnel`'s shell (layout, consent,
tracking, Meta Pixel, Stripe prices, UI kit) and shares no runtime code with it. It uses the same
env var names as `apps/funnel`, read from `apps/funnel-blocks/.env.local` (template:
`apps/funnel-blocks/.env.example`). Run it alone with `pnpm --filter @speakup/funnel-blocks dev`;
details in [`apps/funnel-blocks/README.md`](./apps/funnel-blocks/README.md).

### Admin app (`apps/admin`)

The admin app (port 3400, its own subdomain in production) has its own sign-in, without Clerk:
an email on the API's `ADMIN_EMAILS` list and one shared password. It holds the funnel editor
(`/funnels`, its home page, with the test run at `/funnels/<slug>/try`) and the plans page
(`/plans`). The web app has no admin pages: it sends `/admin/<rest>` to the admin app's `/<rest>`
when `ADMIN_APP_URL` is set (locally `http://localhost:3400`). Rules and reasons:
[`docs/adr/0011-admin-login-without-clerk.md`](./docs/adr/0011-admin-login-without-clerk.md).

1. In the root `.env`, set the API's four `ADMIN_*` values: `ADMIN_EMAILS=you@example.com`,
   `ADMIN_PASSWORD_HASH` from `pnpm --filter @speakup/api admin:hash-password` (asks for the
   password twice without echoing it, 12–200 characters, and prints the hash),
   `ADMIN_SESSION_SECRET` (`openssl rand -hex 32`) and `ADMIN_APP_SECRET` (for local dev,
   `dev-only-admin-app-secret-change-me-please`, the value in `apps/admin/.env.example`).
   Without them the API answers sign-in with `503`.
2. `cp apps/admin/.env.example apps/admin/.env.local` (`API_URL=http://localhost:4000`, and
   `ADMIN_APP_SECRET`, which must equal the API's).
3. `pnpm dev` (or `pnpm --filter @speakup/admin dev` next to a running API), then sign in at
   http://localhost:3400. Details in [`apps/admin/README.md`](./apps/admin/README.md).

Admins in `ADMIN_CLERK_USER_IDS` can still call the admin API with a Clerk token; no page uses
that way in any more.

### Payments (Stripe)

Stripe replaces Paddle (#92). The buyer pays on Stripe's hosted checkout page (cards, Apple Pay,
Google Pay); **Stripe's webhook**, not the browser, makes an account Pro. A funnel visitor can
pay before having an account: the purchase waits on their funnel session, and they create the
account right after paying (the claim moves it over).

1. In the Stripe dashboard, test mode: **Product catalog** → create the product and its recurring
   prices (e.g. $29.99 every 4 weeks, $59.99 every 12 weeks).
   - **Paid trial** (e.g. $6.99 for 7 days): create a one-off price for the fee. On the
     recurring price, add the metadata `trial_days=7` and `trial_fee_price=price_…` (the fee).
   - **Intro discount** (e.g. $19.99 for the first 4 weeks): a coupon, duration "once"
     ($10 off).
2. **Developers → API keys**: the secret key → `STRIPE_SECRET_KEY`.
3. Webhooks need a public URL. Run a tunnel to the API, e.g.
   `cloudflared tunnel --url http://localhost:4000`, or use `stripe listen --forward-to
localhost:4000/v1/webhooks/stripe` (it prints the signing secret).
4. **Developers → Webhooks → Add endpoint**: `https://<your-tunnel>/v1/webhooks/stripe`, events
   `checkout.session.completed` and `customer.subscription.created`, `.updated`, `.deleted` → its
   signing secret → `STRIPE_WEBHOOK_SECRET`.
5. Set `NEXT_PUBLIC_BILLING_PROVIDER=stripe` for the web app and `WEB_APP_URL` (or rely on the first
   CORS origin) for the API.
6. On the admin app's `/plans`, add a plan per Stripe price (the price id `price_…`, and a coupon
   id for an intro); pick them in the paywall's settings in the funnel editor.
7. Restart, open a funnel or `/pricing`, and pay with a test card (`4242 4242 4242 4242`, any
   future date, any CVC).

### Payments (Paddle sandbox, until it's removed)

Paddle is the merchant of record (it handles sales tax/VAT). The browser opens Paddle's overlay
checkout; **Paddle's webhook** — not the browser — makes an account Pro.

1. Create a sandbox account at https://sandbox-vendors.paddle.com.
2. **Catalog → Products**: create "SpeakUp Pro" with a monthly recurring price → copy the price id
   into `PADDLE_PRICE_ID_PRO_MONTHLY`. That price is sold while no plan of the plan catalog is
   shown on /pricing, and stays Pro for its subscribers after. More plans (weekly, yearly, free
   trials set on the Paddle price, paid intros as Paddle discounts) are added on the admin app's
   `/plans`.
3. **Developer tools → Authentication**: create an API key → `PADDLE_API_KEY`; create a
   client-side token → `NEXT_PUBLIC_PADDLE_CLIENT_TOKEN`.
4. **Checkout → Checkout settings**: set the default payment link to `http://localhost:3000`.
5. Webhooks need a public URL. Run a tunnel to the API, e.g.
   `cloudflared tunnel --url http://localhost:4000` (no account needed) or `ngrok http 4000`.
6. **Developer tools → Notifications → New destination**: URL
   `https://<your-tunnel>/v1/webhooks/paddle`, events `subscription.*` (created, activated,
   updated, canceled, past_due, paused, resumed, trialing) → copy its secret key into
   `PADDLE_WEBHOOK_SECRET`.
7. Restart `pnpm dev`, open `/pricing`, pay with a Paddle test card (e.g. `4242 4242 4242 4242`,
   any future date, any CVC). The page waits until the webhook arrives and shows Pro.

Replays: Paddle → Notifications → the event → **Replay**. The API answers 200 and changes
nothing (`WebhookEvent(source, eventId)` is unique). The tunnel URL changes every time you
restart `cloudflared` — update the destination URL when it does.

> **Port 5433:** Docker Postgres is published on host port 5433 so it doesn't clash with a
> locally installed Postgres on 5432. To use a hosted Postgres (e.g. Neon) instead, point
> `DATABASE_URL` at it and run `pnpm db:migrate:deploy && pnpm db:seed`.

## Scripts (run from the repo root)

| Script                             | What it does                                                                                               |
| ---------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| `pnpm dev`                         | Run all apps in watch mode via Turborepo                                                                   |
| `pnpm build`                       | Build every package                                                                                        |
| `pnpm lint`                        | ESLint in every package                                                                                    |
| `pnpm typecheck`                   | `tsc --noEmit` in every package                                                                            |
| `pnpm test`                        | Vitest in every package                                                                                    |
| `pnpm format`                      | Prettier write (`format:check` is used in CI)                                                              |
| `pnpm infra:up/down`               | Start/stop local Postgres + Redis + S3                                                                     |
| `pnpm db:migrate`                  | Create/apply migrations in dev (`prisma migrate dev`)                                                      |
| `pnpm db:migrate:deploy`           | Apply existing migrations only (CI/prod)                                                                   |
| `pnpm db:seed`                     | Seed content (idempotent — safe to re-run)                                                                 |
| `pnpm db:reset`                    | Drop DB, re-apply migrations, re-seed (dev only!)                                                          |
| `pnpm db:studio`                   | Browse data in Prisma Studio                                                                               |
| `pnpm cdk:synth`                   | Generate the CloudFormation template (no AWS needed)                                                       |
| `pnpm cdk:diff/deploy`             | Compare with / deploy to your AWS account                                                                  |
| `pnpm --filter @speakup/web icons` | Regenerate the app icons (`apps/web/public/icons`) from the Mascot and the theme tokens; commit the result |

CI (`.github/workflows/ci.yml`) runs install → format check → lint → typecheck → test on every
push to `main` and every pull request.

## Environment variables

All variables are documented in [`.env.example`](./.env.example). Each app validates its own
variables with Zod at startup and exits with a readable error if something is missing.
Only `NEXT_PUBLIC_*` variables are exposed to the browser. The table below covers the variables
that need more explanation than their comment in `.env.example`.

| Variable                                                                                                                                 | Where                 | Purpose                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| ---------------------------------------------------------------------------------------------------------------------------------------- | --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `NEXT_PUBLIC_SITE_URL` / `NEXT_PUBLIC_APP_URL`                                                                                           | web, Vercel (Prod)    | Domain split: origin of the marketing site and of the product app. Set both or neither. With both set, `proxy.ts` redirects each page to its host (see `docs/architecture.md`, "Two hosts"). Empty in dev and previews.                                                                                                                                                                                                                                                                          |
| `ADMIN_APP_URL` (web)                                                                                                                    | web, Vercel (Prod)    | Server-side, never `NEXT_PUBLIC_`: the admin app's origin, e.g. `https://admin.speakup.fibipals.com` (https only; http only for localhost). `proxy.ts` answers every `/admin/<rest>` on web with a 308 to `<ADMIN_APP_URL>/<rest>`, query kept, before Clerk runs. Empty = `/admin` is a 404.                                                                                                                                                                                                    |
| `NEXT_PUBLIC_AMPLITUDE_API_KEY`                                                                                                          | web, Vercel           | Amplitude API key for product analytics. Prod key in Production, the dev project (or empty) in Preview. Empty = nothing is sent. See [`docs/analytics.md`](./docs/analytics.md).                                                                                                                                                                                                                                                                                                                 |
| `LOAD_TEST_AUTH_SECRET`, `LOAD_TEST_STACK`                                                                                               | api                   | Load testing only. Lets k6 sign in as `loadtest_*` users with HMAC tokens instead of Clerk. Refused in production unless `LOAD_TEST_STACK=true`. See [`docs/load-testing.md`](./docs/load-testing.md).                                                                                                                                                                                                                                                                                           |
| `SENTRY_DSN`                                                                                                                             | api, worker           | Sentry DSN for error reports (production: `speakup:sentryDsn` in `cdk.json`). Empty = off. See [`docs/runbook.md`](./docs/runbook.md#errors-in-sentry).                                                                                                                                                                                                                                                                                                                                          |
| `NEXT_PUBLIC_SENTRY_DSN`                                                                                                                 | web, Vercel           | Sentry DSN for browser and Next server errors. Production only; empty in Preview and dev = off.                                                                                                                                                                                                                                                                                                                                                                                                  |
| `ADMIN_CLERK_USER_IDS`                                                                                                                   | api                   | Clerk user ids allowed to call the admin API with a Clerk token (no page uses it: the funnel editor is in the admin app), comma-separated (production: `speakup:adminClerkUserIds` in `cdk.json`). Empty = nobody. Changing it = redeploy the API.                                                                                                                                                                                                                                               |
| `ADMIN_EMAILS`, `ADMIN_PASSWORD_HASH`, `ADMIN_SESSION_SECRET`, `ADMIN_APP_SECRET`                                                        | api                   | Admin app login without Clerk: allowed emails, the shared password's scrypt hash (`pnpm --filter @speakup/api admin:hash-password`) the session-token key and the secret the admin app's server sends with each sign-in (32+ chars each; `ADMIN_APP_SECRET` must match the admin app's). All four or none (none = admin login off, 503). Changing the hash or the session secret signs every admin out; removing an email takes effect once the API restarts (see the runbook's "Admin access"). |
| `API_URL` (admin)                                                                                                                        | admin, Vercel         | Admin app only, server-side: the API origin its server calls for sign-in and `/api/admin/*` (never sent to the browser). Set in `apps/admin/.env.local` or the admin Vercel project; explained in `apps/admin/.env.example`.                                                                                                                                                                                                                                                                     |
| `ADMIN_APP_SECRET` (admin)                                                                                                               | admin, Vercel         | Admin app only, server-side: the API's `ADMIN_APP_SECRET`, sent with every sign-in (the API refuses sign-ins without it). Must equal the value in `speakup/app`; set it in `apps/admin/.env.local` or the admin Vercel project (Production and Preview), never as `NEXT_PUBLIC_`.                                                                                                                                                                                                                |
| `NEXT_PUBLIC_META_PIXEL_ID`, `NEXT_PUBLIC_SUPPORT_EMAIL`, `NEXT_PUBLIC_LEGAL_LINE`, `NEXT_PUBLIC_DEMO_TOOLS`, `NEXT_PUBLIC_CONSENT_MODE` | funnel, Vercel        | Funnel app only, set in `apps/funnel/.env.local` or its Vercel project. Each is explained in `apps/funnel/.env.example`. There, `NEXT_PUBLIC_APP_URL` is where buyers are sent after paying (the product app).                                                                                                                                                                                                                                                                                   |
| `STRIPE_SECRET_KEY` (funnel)                                                                                                             | funnel, Vercel        | Server-only, read-only: the v1 paywall reads one Stripe Product per card (`PRODUCT_IDS`), its default Price and intro coupon. Use a restricted key with Products + Prices + Coupons read. Empty = configured prices. See `apps/funnel/README.md`.                                                                                                                                                                                                                                                |
| `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY` (funnel)                                                                                            | funnel, Vercel        | Publishable key for the v1 checkout's Stripe Payment Element (deferred intent, no server). The final charge is mocked until the checkout endpoint exists. Empty = the sheet says checkout isn't connected.                                                                                                                                                                                                                                                                                       |
| All the funnel variables above (same names)                                                                                              | funnel-blocks, Vercel | Also read by the block funnel app, set separately in `apps/funnel-blocks/.env.local` or its own Vercel project, so values can differ from `apps/funnel`. Each is explained in `apps/funnel-blocks/.env.example`.                                                                                                                                                                                                                                                                                 |
| `DB_POOL_MAX`                                                                                                                            | api, worker           | Postgres connections per process (default 10). Sized in CDK so all tasks at max scale fit the database.                                                                                                                                                                                                                                                                                                                                                                                          |
| `QUEUE_METRICS_NAMESPACE`                                                                                                                | worker                | CloudWatch namespace for the queue depth that drives worker autoscaling. Empty locally (nothing published).                                                                                                                                                                                                                                                                                                                                                                                      |
| `ANALYSIS_PROVIDERS`, `FAKE_STT_MEDIAN_MS`, `FAKE_LLM_MEDIAN_MS`, `FAKE_FAILURE_RATE`                                                    | worker                | Load testing only. `fake` replaces Deepgram and Claude with simulated providers (realistic delays, optional failure rate, no network calls, no keys). See [`docs/load-testing.md`](./docs/load-testing.md). Default `real`.                                                                                                                                                                                                                                                                      |

## Deploy (AWS + Vercel)

```
            Vercel (web, Next.js)
                    │ HTTPS
Internet ──► ALB (public subnets) ──► API tasks (ECS Fargate) ─┐
                                      Worker tasks (Fargate) ──┼─► RDS Postgres 16
                                                               ├─► ElastiCache Redis 7 (TLS)
                                                               └─► S3 recordings (VPC endpoint)
```

Everything on AWS is defined in [`infra/cdk`](./infra/cdk) (one stack, region `us-east-1`):

- **Network:** a VPC with public, app and data subnets and one NAT gateway.
- **Postgres (RDS):** private, encrypted, TLS-only, 7-day backups, deletion protection.
- **Redis (ElastiCache):** TLS, with `noeviction` set for BullMQ.
- **Recordings bucket (S3):** private, with CORS and the abandoned-upload cleanup.
- **ECS cluster:** the API behind a load balancer (1–4 tasks, CPU autoscaling), the worker
  (1 task idle, up to `speakup:workerMaxTasks`, 25 in production, scaling on the number of
  waiting jobs; see `docs/scaling.md`), and a migration task you run on demand.
- **Firewall (AWS WAF)** in front of the API's load balancer: blocks known malicious IPs and any
  IP sending more than 3,000 requests in 5 minutes (`infra/cdk/lib/firewall.ts`).
- **Monitoring:** 12 CloudWatch alarms, an email each time the API or the workers scale out
  (with the reason), and a monthly AWS budget, all sent through SNS to `speakup:alarmEmail`;
  one dashboard ([`docs/runbook.md`](./docs/runbook.md#alarms)).
- **Permissions:** IAM task roles that can only touch `recordings/*` (and, for the API, uploaded
  funnel media under `funnel-assets/*`). API keys live in Secrets
  Manager and reach the containers as environment variables when the tasks start.

**Cost:** roughly **$125–135/month** before traffic (NAT gateway ~$33, two Fargate tasks ~$36,
load balancer ~$17, RDS `db.t4g.small` ~$28, ElastiCache ~$12, WAF ~$7, the rest small). Extra
workers under load cost ~$0.02 per task-hour; with `dbInstanceSize=micro` RDS is ~$12 less.
`cdk synth` is free; `cdk deploy` starts billing. The stack creates an AWS budget
(`speakup:monthlyBudgetUsd`, $100 in production) that emails when the month is forecast past
80% of it and when it's exceeded.

### Prerequisites

- An AWS account and the [AWS CLI v2](https://docs.aws.amazon.com/cli/latest/userguide/getting-started-install.html),
  signed in (`aws configure` or `aws configure sso`) with admin rights, region `us-east-1`.
- Docker running: `cdk deploy` builds the three images from [`Dockerfile`](./Dockerfile) on
  your machine and pushes them to ECR.
- A domain you control. Clerk's production instance, HTTPS for the API and Turnstile all need it.
  Below, `speakup.app` = the web app and `api.speakup.app` = the API (use your own).

### 1. Production keys

- **Clerk:** create a production instance for your domain → `pk_live_…` / `sk_live_…`, and add
  the DNS records Clerk asks for.
- **Paddle:** live account (or keep sandbox at first: `speakup:paddleEnv` stays `sandbox`).
  The webhook destination is `https://api.speakup.app/v1/webhooks/paddle`.
- **Stripe:** the secret key (`sk_test_…` at first, `sk_live_…` later) and the signing secret of
  a webhook endpoint `https://api.speakup.app/v1/webhooks/stripe` (events in
  [Payments (Stripe)](#payments-stripe)). The stack hands both to the API, and the API won't
  start while either is missing from the secret. With both set, it sells through Stripe.
- **Turnstile:** a widget for `speakup.app`.
- **Deepgram** and **Anthropic:** production API keys with spend limits.

### 2. Store the API's secrets (once)

Copy [`infra/cdk/app-secrets.example.json`](./infra/cdk/app-secrets.example.json) to a file
**outside the repo**, fill in every value (`IP_HASH_SECRET`, `ADMIN_SESSION_SECRET` and
`ADMIN_APP_SECRET`: `openssl rand -hex 32` each, all different; keep `ADMIN_APP_SECRET` for the
admin Vercel project, step 6; `ADMIN_PASSWORD_HASH`: `pnpm --filter @speakup/api admin:hash-password`;
`ADMIN_EMAILS`: the admins' emails, comma-separated), then:

```bash
aws secretsmanager create-secret --region us-east-1 --name speakup/app \
  --secret-string file://speakup-app-secrets.json
rm speakup-app-secrets.json
```

To change a value later, run `aws secretsmanager put-secret-value` with the same `--secret-id`,
then restart the services (ECS console → service → Update → Force new deployment). Tasks only
read secrets when they start.

**Existing secret, first deploy with the admin app:** add `ADMIN_EMAILS`, `ADMIN_PASSWORD_HASH`,
`ADMIN_SESSION_SECRET` and `ADMIN_APP_SECRET` to `speakup/app` **before** `pnpm cdk:deploy`. The
stack hands all four
to the API, and ECS won't start an API task whose secret lacks one, so the rollout would stall and
roll back. Adding admins, changing the password and revoking sessions later:
[`docs/runbook.md`](./docs/runbook.md#admin-access). The database password is generated by RDS (secret `speakup/db`);
you never handle it.

### 3. HTTPS certificate + config

1. ACM console (us-east-1) → Request certificate → `api.speakup.app` → DNS validation → add the
   CNAME it shows at your DNS provider → wait for **Issued**.
2. In [`infra/cdk/cdk.json`](./infra/cdk/cdk.json) → `context`, set:
   - `speakup:webOrigins`: your web origins, comma-separated (`https://speakup.app,https://www.speakup.app`).
     These are used for API CORS, the bucket's CORS and Clerk's authorized parties.
   - `speakup:certificateArn`: the certificate's ARN. Without it the API is HTTP-only, and
     browsers block an HTTPS site from calling it. Synth warns about this.
   - `speakup:paddleEnv`: `sandbox` or `production`.
   - Optional capacity settings (see [`docs/scaling.md`](./docs/scaling.md)):
     `speakup:workerMaxTasks` (default `10`; each worker ≈ 55 recordings/min) and
     `speakup:dbInstanceSize` (`micro` default, `small`/`medium`/`large`). Use at least `small`
     above 10 workers, or the tasks' connection pools outgrow the database.
     Production sets `25` and `small` (enough for ~1,000 people practicing at once).
   - `speakup:sentryDsn` (optional): the Sentry DSN the API and worker report errors to
     ([`docs/runbook.md`](./docs/runbook.md#errors-in-sentry)). Empty = error tracking off.
     Never set on the load-test stack.
   - `speakup:adminClerkUserIds` (optional): Clerk user ids allowed to call the admin API with a
     Clerk token, comma-separated (no page uses it: admins sign in to the admin app). Not a
     secret: an id grants nothing without that user's Clerk session. Empty = none.
   - `speakup:adminOrigin`: the admin app's origin (`https://admin.speakup.fibipals.com`). It is
     added to the recordings bucket's CORS only, so admins can upload funnel media from the admin
     app. The API's CORS doesn't need it: the admin app calls the API from its server.
   - `speakup:alarmEmail`: who gets an email when an alarm fires or recovers
     ([`docs/runbook.md`](./docs/runbook.md#alarms)). After the deploy, AWS sends a
     confirmation email; nothing arrives until you click its link. Without it, synth warns and
     the alarms notify nobody.
   - `speakup:monthlyBudgetUsd`: the monthly AWS budget in dollars (default `100`). It covers
     the whole account, so the load-test stack doesn't create one.

### 4. Deploy

```bash
pnpm install
pnpm --filter @speakup/infra exec cdk bootstrap   # once per account/region
pnpm cdk:synth                                    # check the template builds
pnpm cdk:diff                                     # see what will change
pnpm cdk:deploy                                   # first run ~20–30 min (RDS + Redis)
```

The deploy prints these outputs:

- `ApiLoadBalancerUrl`: at your DNS provider, add a CNAME `api.speakup.app` → that hostname.
  Check it with `curl https://api.speakup.app/health`, which should return `{"status":"ok"}`.
- `MigrateCommand`: run it now to create the tables. Use Git Bash on Windows; the quoting is
  for a POSIX shell.
- `RecordingsBucket`: the bucket's name, for reference.
- `DashboardUrl`: the CloudWatch dashboard (alarms, API, queue, Postgres, Redis).

Seed the course content by running `MigrateCommand` again with this appended:

```bash
--overrides '{"containerOverrides":[{"name":"migrate","command":["pnpm","exec","prisma","db","seed"]}]}'
```

The migrate task logs go to CloudWatch (log group `SpeakUp-MigrateLogs…`). Seeding is idempotent.

### 5. Web on Vercel

1. Vercel → Add New Project → import the repo → **Root Directory** `apps/web` (framework: Next.js).
2. **Build Command**: `cd ../.. && pnpm turbo run build --filter=@speakup/web`. The web app
   imports `@speakup/shared`, which has to be compiled first. Leave Install Command on the default
   (Vercel runs `pnpm install` for the workspace).
3. Environment variables (Production): `NEXT_PUBLIC_API_URL=https://api.speakup.app`,
   `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY`, `CLERK_SECRET_KEY`, the four `NEXT_PUBLIC_CLERK_*_URL`
   values from `.env.example`, `NEXT_PUBLIC_PADDLE_CLIENT_TOKEN`, `NEXT_PUBLIC_PADDLE_ENV`,
   `NEXT_PUBLIC_TURNSTILE_SITE_KEY`, `NEXT_PUBLIC_FUNNEL_LESSON_VIDEO_URL`, `NEXT_PUBLIC_AMPLITUDE_API_KEY`, `NEXT_PUBLIC_SENTRY_DSN`, and for the domain
   split `NEXT_PUBLIC_SITE_URL=https://speakup.app` + `NEXT_PUBLIC_APP_URL=https://app.speakup.app`,
   and `ADMIN_APP_URL` (the admin app's origin, step 6) so old `/admin` links reach the admin app.
4. Domains → add both `speakup.app` and `app.speakup.app` to the same project (both must be in
   `speakup:webOrigins`). In Paddle, set the default payment link to `https://app.speakup.app/pricing`,
   and allow `app.speakup.app` in the Turnstile widget's hostnames.

### 6. Admin app on Vercel

1. Vercel → Add New Project → import the repo → **Root Directory** `apps/admin` (framework: Next.js).
2. **Build Command**: `cd ../.. && pnpm turbo run build --filter=@speakup/admin` (already in
   `apps/admin/vercel.json`). Leave Install Command on the default.
3. Environment variables (Production, and Preview if previews should sign in), both server only,
   no `NEXT_PUBLIC_*` value is needed: `API_URL=https://api.speakup.app` and `ADMIN_APP_SECRET`,
   the same value as in `speakup/app` (step 2); without it every sign-in is refused. Nothing else:
   the admin app has no Clerk keys.
4. Domains → add `admin.speakup.fibipals.com` (a CNAME at your DNS provider as Vercel shows) and
   put the same origin in `speakup:adminOrigin` (step 3). It must be HTTPS: in production the
   session cookie is `__Host-` prefixed and Secure, and the browser drops it over plain HTTP.
5. Make sure the API has the four `ADMIN_*` keys (step 2), then sign in at the new domain.

### Updating

- **Code:** `pnpm cdk:deploy` rebuilds the changed images and rolls them out with no downtime.
  New tasks start before old ones stop, and a deploy that fails health checks rolls back.
- **Schema changes:** run `MigrateCommand` **before** deploying code that needs the change, and
  keep migrations backwards-compatible (add a column first, drop the old one in a later release).
  During a rollout, old and new tasks run side by side.
- **Funnel routing (`20261130120000_funnel_routing`):** adds `FunnelSession.splits` and the
  `FunnelHop` table. The API from the same release keeps serving funnels without A/B splits before
  it has run (hops are then not stored and the editor's Insights answer `503`), so run
  `MigrateCommand` right after `pnpm cdk:deploy`; publishing a funnel with a split answers `503`
  until it has run.
- **Funnel media (`20261130160000_funnel_assets`):** adds the `FunnelAsset` table. Until it has
  run, the new API answers the editor's media routes (`/v1/admin/assets…`) with `503`, serves no
  uploaded media (`404`) and refuses to publish a screen that uses some. Run `MigrateCommand` right
  after `pnpm cdk:deploy`, with the routing migration above.
- **Rolling back past the funnel builder's routers, A/B splits and uploaded media:** an older web
  app or API can't read a published funnel that has a router, a split or uploaded media (it fails
  its schema, so the funnel stops being served). Before rolling either back past this release, roll
  those funnels back (editor → Versions) to a version without them. See `docs/runbook.md`.
- **Funnel editor in the admin app (phase 3b):** no migration and no new secret. Set
  `ADMIN_APP_URL` on the web project first; merging deploys web and admin on Vercel; then run
  `pnpm cdk:deploy` right away, since the admin editor saves block funnels only through the new
  API. Don't roll the API back past this release (see `docs/runbook.md`).
- **Funnels (`20261127202017_funnels`):** after this migration, run the seed task once (the
  `prisma db seed` override above) so the `main` funnel row exists. Without it, `/f/main` serves
  the bundled copy and new funnel sessions get `funnelId` null (no per-funnel numbers).
- **Logs:** CloudWatch → Log groups `SpeakUp-ApiLogs…` / `SpeakUp-WorkerLogs…` (JSON, 30 days).

### Tearing down

`pnpm --filter @speakup/infra exec cdk destroy` removes everything except the user data. RDS has
deletion protection (turn it off in the console first; a final snapshot is kept) and the
recordings bucket is retained. Delete both by hand if you really mean it. The `speakup/app`
secret is yours, so delete it with the CLI.

## Cost guardrails (to set up before launch)

Set a monthly spend limit for the Anthropic API in the Anthropic console, and a usage alert in
Deepgram. The app also enforces per-user quotas and max audio length (see SPEC §9).
