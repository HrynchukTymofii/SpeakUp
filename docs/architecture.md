# Architecture

How SpeakUp is put together and how a request travels through it. For _why_ each piece was
chosen, see [`adr/`](./adr/README.md) and `SPEC.md` §14. For operating it, see [`runbook.md`](./runbook.md).

## System overview

```mermaid
flowchart LR
  user([Browser]) -->|HTTPS| web[Web app<br/>Next.js on Vercel]
  user -->|HTTPS, admins| admin[Admin app<br/>Next.js on Vercel]
  admin -->|server to server<br/>Admin token| alb
  user -->|API calls with Clerk token<br/>or guest token| alb[Load balancer]
  user -->|direct upload<br/>pre-signed POST| s3[(S3 recordings)]
  user -.->|sign-in widgets| clerk[Clerk]
  user -.->|checkout overlay| paddle[Paddle]
  alb --> api[API<br/>Fastify on ECS]
  api --> pg[(Postgres<br/>RDS)]
  api --> redis[(Redis<br/>ElastiCache)]
  api -->|verify upload, sign URLs| s3
  api -.->|verify tokens| clerk
  paddle -->|webhooks| alb
  redis -->|analysis jobs| worker[Worker<br/>BullMQ on ECS]
  worker --> pg
  worker -->|read audio| s3
  worker -->|speech-to-text| deepgram[Deepgram]
  worker -->|feedback| claude[Anthropic Claude]
```

| Part   | Code                                          | Job                                                                                                       |
| ------ | --------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| Web    | [`apps/web`](../apps/web)                     | Pages, the funnel, the recorder; talks only to the API (and to Clerk/Paddle/S3 directly from the browser) |
| Funnel | [`apps/funnel`](../apps/funnel)               | Public Unmuted funnels, hand-coded (quiz `/`, v1 `/v1`, v2 `/v2`, `/v2-*`); own Next.js app; mocked APIs  |
| Blocks | [`apps/funnel-blocks`](../apps/funnel-blocks) | Plays funnels built from block screens (Unmuted v1 for now) with `packages/funnel-renderer`               |
| Admin  | [`apps/admin`](../apps/admin)                 | Funnel editor, test run and plans behind their own sign-in; its server calls the admin API for them       |
| API    | [`apps/api`](../apps/api)                     | Auth, access rules, quotas, attempts, billing, webhooks. Stateless; scales 1–4 tasks                      |
| Worker | [`apps/worker`](../apps/worker)               | Slow work: speech-to-text, audio analysis, LLM feedback; daily cleanup. Scales 1–25 tasks on queue depth  |
| Shared | [`packages/shared`](../packages/shared)       | Zod schemas and constants used by web, API and worker (API contracts, queue payloads, analysis shapes)    |
| DB     | [`packages/db`](../packages/db)               | Prisma schema, migrations, seed, typed client                                                             |
| Infra  | [`infra/cdk`](../infra/cdk)                   | AWS resources as code (one stack)                                                                         |

The repo is a pnpm + Turborepo monorepo: a change to a shared schema is seen by all three apps at
once, and `turbo` builds `shared` before anything that imports it.

## Tech stack

| Concern        | Choice                                                     | Notes                                                                 |
| -------------- | ---------------------------------------------------------- | --------------------------------------------------------------------- |
| Monorepo       | pnpm workspaces + Turborepo                                | Turborepo orders and caches build/test/lint across packages; dev only |
| Web            | Next.js (App Router), TypeScript, Tailwind v4              | TanStack Query for server state, Zustand for the funnel               |
| API            | Fastify + `fastify-type-provider-zod`                      | helmet, CORS, `@fastify/rate-limit` on Redis                          |
| Worker         | BullMQ on Redis                                            | ffmpeg in the image for audio analysis                                |
| Database       | PostgreSQL 16 + Prisma                                     | Local: Docker. Production: RDS                                        |
| Queue, limits  | Redis 7                                                    | Local: Docker. Production: ElastiCache                                |
| Auth           | Clerk                                                      | Web: `@clerk/nextjs`; API verifies tokens with `@clerk/backend`       |
| Storage        | S3: private recordings bucket, public `media/*` bucket     | Local: LocalStack or a real dev bucket                                |
| Speech-to-text | Deepgram `nova-2` (REST)                                   | Behind `SttProvider`                                                  |
| LLM            | Anthropic Claude (official SDK)                            | Model from `ANTHROPIC_MODEL`                                          |
| Payments       | Paddle Billing                                             | Behind `PaymentProvider`                                              |
| Bot check      | Cloudflare Turnstile                                       | Anonymous funnel recordings only                                      |
| Validation     | Zod (shared schemas in `packages/shared`)                  | Env, HTTP, webhooks, queue jobs, LLM output                           |
| Logging        | pino with request ids, redaction in the logger             | CloudWatch in production                                              |
| Tests          | Vitest, React Testing Library, CDK assertions, k6 for load | See [`testing.md`](./testing.md)                                      |
| CI             | GitHub Actions                                             | Format, lint, typecheck, test, image builds                           |
| Hosting        | Vercel (web); AWS ECS Fargate (API, worker), CDK           | One stack in `us-east-1`; see the runbook                             |

Why each was chosen, and when we'd switch: `SPEC.md` §14 and [`adr/`](./adr/README.md).

## Two hosts, one web project

The web app is one Next.js project on Vercel with two domains attached:

| Host                       | Serves                                                                                         | Route group                                          |
| -------------------------- | ---------------------------------------------------------------------------------------------- | ---------------------------------------------------- |
| `speakup.fibipals.com`     | landing, `/privacy`, `/terms`, `/refund`                                                       | `apps/web/app/(marketing)`                           |
| `app.speakup.fibipals.com` | `/start`, `/f`, `/sign-in`, `/sign-up`, `/app`, `/results`, `/pricing`, `/install`, `/offline` | `apps/web/app/(product)` (`/offline`: `app/offline`) |

- `proxy.ts` asks `routeForHost` (`apps/web/lib/hosts.ts`) on every request. A product route on
  the site host gets a **308** to the app host (path and query kept, so old links such as
  `speakup.fibipals.com/start?…` keep working and ad links to `/f/<slug>?utm_…` keep their UTM
  tags); a legal page on the app host gets a 308 back.
  `/` on the app host is a **307** to `/app` (which sends signed-out visitors to sign-in).
  Static files (including `/sw.js`, `/speakup.webmanifest` and `/icons/*`) skip the proxy, so
  both hosts serve them unchanged.
- `/admin` and `/admin/<rest>` (old links to the funnel editor) get a **308** to
  `<ADMIN_APP_URL>/<rest>`, query kept, before Clerk runs (`routeAdmin` in `lib/hosts.ts`).
  `ADMIN_APP_URL` is server-side only (never `NEXT_PUBLIC_`), https (http only for localhost);
  unset, `/admin` is a 404. The web app has no admin pages of its own.
- Every response on the app host carries `X-Robots-Tag: noindex`: only the marketing site is meant
  for search results.
- Links that cross hosts use `appHref()` / `siteHref()` (`apps/web/lib/links.ts`).
- The split is **off** unless both `NEXT_PUBLIC_SITE_URL` and `NEXT_PUBLIC_APP_URL` are set. Local
  dev and Vercel previews leave them empty and serve every page on one host.
- Clerk needs no satellite domain: `app.` is a subdomain of the Clerk instance's primary domain
  (`speakup.fibipals.com`, frontend API `clerk.speakup.fibipals.com`). Marketing pages show no
  session UI; sign-in lives on the app host only.
- Both origins are in `speakup:webOrigins` (`infra/cdk/cdk.json`), which feeds the API's CORS,
  Clerk's `authorizedParties` and the recordings bucket's CORS. The product only calls the API
  from the app host; the site origin stays listed so sessions open during the switch keep working.

### Installable web app (PWA)

The app host can be installed to the home screen; the marketing host cannot.

- **Manifest only on the app host.** `/speakup.webmanifest` is a route handler
  (`apps/web/app/speakup.webmanifest/route.ts`, built from `apps/web/lib/pwa/manifest.ts`), linked
  only by the `(product)` layout. It is not `app/manifest.ts`, because Next links that from every
  page, landing included. The manifest has `id: "/"`, `scope: "/"`, `start_url: "/app"`
  (`PWA_START_URL`), `display: "standalone"`, the `--page` colour as theme and background, and the
  icons in `public/icons` (generated from the Mascot). The product layout also adds the Apple
  touch icon, the `apple-mobile-web-app-*` / `mobile-web-app-capable` tags and
  `viewport-fit=cover`; marketing pages get none of these.
- **Service worker** (`apps/web/public/sw.js`, hand-written, scope `/`). It is registered by
  `<PwaSetup />` in the product layout, and only in production builds (`NODE_ENV=production`, a
  secure context, `serviceWorker` support), so `pnpm dev` never runs it. It caches only the
  offline screen: `/offline` plus the CSS and font files that page references, in the cache
  `speakup-offline-v1`.
  - Navigations always go to the network and are never stored; when the network fails, the
    worker shows the cached `/offline` page.
  - `/_next/static/*` is served from the cache only if it was precached; nothing else is written.
  - It never touches non-GET requests, cross-origin requests (the API, Clerk's frontend API,
    Paddle, Amplitude, Turnstile) or same-origin `/__clerk/*`. Nothing signed-in or from the API
    is ever cached, so nothing can go stale or leak between accounts on a shared device.
- **Updates.** The worker calls `skipWaiting()` on install and `clients.claim()` on activate, so a
  new `sw.js` takes control of the open pages as soon as it has installed, without waiting for a
  reload; activating it then deletes every other `speakup-*` cache.
  When the offline page changes (new design, new CSS), bump the cache name in `sw.js`
  (`speakup-offline-v2`, …) so installed clients precache the new version.
- `/sw.js`, `/speakup.webmanifest` and `/icons/*` skip the proxy (see above), so both hosts serve
  them; the landing just never links them. If a CSP is added later it needs
  `worker-src 'self'; manifest-src 'self'`.
- **Vercel previews.** With deployment protection on, the worker's credential-less `/offline`
  fetch gets the protection's auth response instead of the page, so the install fails on purpose
  (nothing is cached and the old worker, if any, stays). Check the service worker and the offline
  screen on production or a local `next start` instead.

## Network (AWS)

- **VPC** across 2 availability zones with public, app and data subnets and one NAT gateway.
- **Public subnets:** only the load balancer (HTTPS, certificate from ACM).
- **App subnets (private):** API and worker tasks, and the one-off migration task.
- **Data subnets (private, isolated):** Postgres and Redis; only the app security groups may connect.
- S3 is reached through a VPC gateway endpoint. Task roles may only touch `recordings/*`; the API
  may also touch `funnel-assets/*` (uploaded funnel media), without delete.
- Secrets reach containers as environment variables at task start (Secrets Manager), never in
  images, templates or git.

## Main flow: a recording becomes feedback

```mermaid
sequenceDiagram
  participant B as Browser
  participant A as API
  participant S as S3
  participant Q as Redis (BullMQ)
  participant W as Worker
  participant D as Deepgram
  participant C as Claude

  B->>A: POST /v1/attempts {exerciseId, mimeType}
  Note over A: plan allows exercise? daily quota left? per-user burst limit?
  A->>A: insert Attempt (awaiting_upload)
  A-->>B: 201 attempt + pre-signed POST (5 min, size/type/key locked)
  B->>S: upload audio (tagged upload-status=pending)
  B->>A: POST /v1/attempts/:id/submit {durationMs}
  A->>S: HEAD object (exists? size ok?)
  A->>S: remove "pending" tag (keeps the file)
  A->>A: awaiting_upload → queued (conditional update)
  A->>Q: add job, jobId = attemptId (dedup)
  A-->>B: 202 queued
  loop long-polling, up to ~60 s (lib/poll.ts)
    B->>A: GET /v1/attempts/:id?wait=20
    Note over A: held until the worker publishes on Redis "attempt-events" (or 20 s)
    A-->>B: stage: queued / transcribing / analyzing / completed / failed
  end
  Q->>W: analyze {attemptId, requestId}
  W->>W: processing
  W->>S: pre-signed GET URL
  W->>D: transcribe (nova-2, filler words kept)
  W->>W: save transcript, compute metrics
  W->>C: metrics + transcript → structured JSON feedback
  W->>W: validate (Zod), save analysis, completed
```

Design points:

- **Audio never passes through the API.** The browser uploads straight to S3 with a pre-signed
  POST whose policy fixes the key, the content type, the size range and the `pending` tag.
- **Never trust the client:** submit checks the file in S3 itself (metadata only).
- **Idempotent everywhere:** a repeated submit reports the current state; the job id equals the
  attempt id, so a job is queued at most once; the worker skips finished attempts and reuses a saved
  transcript on retry (no second speech-to-text bill).
- **Two status fields:** `status` (stored: `awaiting_upload → queued → processing → completed | failed`)
  and `stage` (derived for the UI: `processing` is reported as `transcribing` until the transcript
  exists, then `analyzing`).
- **Failures:** retryable errors (timeouts, 429/5xx) are retried by BullMQ 3× with exponential
  backoff; non-retryable ones (`NO_SPEECH`, invalid LLM output twice, 4xx) fail the attempt at once
  with an `errorCode` the UI turns into a message. Abandoned uploads expire after a day (S3 lifecycle).
- **Postgres is the record, Redis is only work in flight.** Each worker runs a stuck-attempt
  sweeper (`apps/worker/src/sweeper.ts`) at startup and every 5 minutes. It looks at attempts
  that have been `queued`/`processing` without a change for 10 minutes and asks BullMQ about their
  job: **missing** (Redis lost its data, or the API died between the status change and the
  enqueue) → add it again; **still waiting/running/backing off** → leave it to BullMQ (including
  its stalled-job recovery); **finished without a result** (BullMQ gave up on a job that stalled
  twice, so the pipeline never saved a failure) → mark the attempt `failed` / `INTERNAL`, so the
  user gets an error they can retry instead of an endless spinner. It's a timer in the worker
  process, not a BullMQ schedule, because a schedule kept in Redis would be lost in exactly the
  outage it has to repair. Many workers sweeping at once is safe: re-adding uses the attempt id as
  job id (a duplicate add is ignored) and failing is a conditional update.

## Funnel flow: anonymous recording, claimed at sign-up

The funnel (`/start/<step>` or `/f/<slug>/<step>`) lets a visitor record a baseline **before**
creating an account.
The step pages get the funnel they show from a `FunnelProvider` (`apps/web/funnel/funnel-context.tsx`):
its slug, the version played (`Funnel.version`), the graph (definition v2; a v1 list goes through
`toV2()`) and base path. Each step page is a node (`<basePath>/<nodeId>`); the engine
(`apps/web/funnel/engine.ts`) follows the edge of the exit the visitor took and keeps their path
in the store for Back and the deep-link guard. A node is a screen template filled with content
(`packages/shared/src/funnel-templates.ts`): `FunnelScreen` (`apps/web/funnel/templates/`) merges
the visitor's variation into it (`pickVariant`: the wire they came through, a union of options they
picked, a rule, else the default) and draws it with the template's renderer. Nodes without UI are
passed through: a union to the screen it points at, a router through its first rule that holds, an
A/B split through the branch the API drew for the session when it was created. Each step forward
reports the wires walked with the answers PATCH (`FunnelHop`), which the editor's Insights count.
The runtime draws only template screens: a funnel with block screens is a 404 at `/f/<slug>` (`main`
falls back to the bundled funnel) until block funnels are served to `apps/funnel-blocks` (`SPEC.md`
§12). The admin editor doesn't use this runtime: it draws block screens with the funnel renderer
and template screens as placeholders ([`funnel-blocks.md`](./funnel-blocks.md#in-the-admin-editor)).
`/start` passes the bundled
default funnel `main` (`packages/shared/src/funnel-default.ts`) and never calls the API for it.
`/f/<slug>` loads the live definition once per visit in the server layout
(`app/(product)/f/[slug]/layout.tsx` → `apps/web/funnel/load-funnel.ts`: `GET /v1/funnels/:slug`,
3 s timeout, cached 60 s, validated by `FunnelResponseReadSchema`, which also upgrades phase-2
typed nodes from an API not yet deployed), so moving between steps neither
refetches it nor remounts the provider. An unknown or draft slug is a 404; any other API failure
shows `app/(product)/f/error.tsx` (a mascot and "Try again", which refetches from the server). That
boundary sits one level up because a segment's own error.tsx can't catch its layout's errors.
`main` never errors: it falls back to the bundled definition so ad traffic keeps working when the
API is down.
On mount, before any step renders, the provider points the browser store at that funnel (a
different funnel starts fresh). A visitor whose guest session started on an older version keeps
playing it: the provider fetches `GET /v1/funnels/:slug?version=N` (immutable, cached for good)
and falls back to the loaded version only if that fails. It also keeps first-touch attribution (`utm_*` and the referrer's host,
never SpeakUp's own hosts) and tags every analytics event with `funnel_id` / `funnel_version`.

```mermaid
sequenceDiagram
  participant B as Browser (funnel)
  participant A as API
  participant W as Worker

  B->>A: POST /v1/funnel/sessions {funnel, attribution}
  A-->>B: guest token (only its sha256 is stored)
  B->>A: PATCH /v1/funnel/sessions/current (answers, step) — header Authorization: Guest + token
  B->>A: POST /v1/funnel/attempts {mimeType, turnstileToken}
  Note over A: Turnstile bot check → one baseline per session → per-IP daily limit
  A-->>B: pre-signed upload (key under recordings/funnel/sessionId)
  B->>A: POST /v1/funnel/attempts/:id/submit
  A->>W: analysis job (same pipeline as signed-in)
  B->>A: GET /v1/funnel/attempts/:id → progress only, never the result
  Note over B: visitor signs up with Clerk
  B->>A: POST /v1/funnel/claim {guestToken} — header Authorization: Bearer + Clerk token
  A->>A: one transaction: session + attempts → user, app-field answers → user.onboarding
  B->>A: GET /v1/attempts/:id → full result (now owned by the user)
```

- The guest token is a separate auth scheme (`Authorization: Guest …`), so it can never be mistaken
  for a Clerk session. Results are shown only after the claim, to the account owner.
- Funnel state also lives in the browser (`localStorage`), so a reload resumes the same step.
- Unclaimed sessions and their recordings are deleted after 7 days (worker, daily).

## Identity and access

- **Clerk** handles sign-up/sign-in. The web app sends the Clerk session token as a Bearer token;
  the API verifies it (only tokens minted for our own web origins are accepted).
- **Lazy provisioning:** the first authenticated request creates our `User` row (no Clerk webhook). Concurrent first requests are safe: the one whose insert loses on the unique `clerkUserId` reads the winner's row.
- **One place decides the plan:** `getEntitlements()` (`apps/api/src/services/entitlements.ts`).
  A user is Pro if any subscription is `active`/`trialing` and its period hasn't ended.
- **One rule for content:** `canAccessLesson()` — free lessons for everyone, the rest for Pro. The
  course list (to show locks) and the lesson/attempt endpoints (to enforce them) use the same function.
- **Ownership:** someone else's attempt returns the same 404 as a missing one, so ids can't be probed.

### Admins

The admin API (`/v1/admin/*`, one `requireAdmin` scope in `apps/api/src/plugins/admin.ts`, checked
before the body is read) has two ways in, side by side:

- **The admin app** (`apps/admin`, `admin.speakup.fibipals.com`): an email on `ADMIN_EMAILS` and
  one shared password. Why and the trade-offs: [ADR 0011](./adr/0011-admin-login-without-clerk.md).
- **A Clerk token** whose user id is in `ADMIN_CLERK_USER_IDS`: kept alongside for direct API
  calls; no page uses it, since the web app has no admin pages.

```mermaid
sequenceDiagram
  participant B as Browser
  participant A as Admin app server
  participant API
  participant R as Redis
  B->>A: POST /api/session {email, password} (same-origin Origin)
  A->>API: POST /v1/admin/session + X-Admin-App-Secret, X-Admin-Client-Ip
  API->>API: app secret matches? (else 401, nothing counted)
  API->>R: count the try (per IP, per email + IP, per email, all)
  API->>API: scrypt + constant-time compare, email in ADMIN_EMAILS?
  API-->>A: {token, email, expiresAt} (24 h)
  A-->>B: Set-Cookie (httpOnly, SameSite=Lax, __Host- + Secure in prod); body {email, expiresAt}
  B->>A: /api/admin/<path> (cookie)
  A->>API: /v1/admin/<path> with Authorization: Admin <token>
  API->>API: check HMAC, expiry, password fingerprint, email still listed
```

- **The token** is stateless: HMAC-SHA256 with `ADMIN_SESSION_SECRET` over the email, issue and
  expiry times (24 h, no refresh) and a fingerprint of the password hash. Revoking means removing
  the email, changing the password or rotating the secret, then restarting the API; signing out
  clears only the cookie. See [`runbook.md`](./runbook.md#admin-access).
- **The browser never sees it.** The admin app's server holds it in an httpOnly cookie and
  forwards `/api/admin/<path>` to `${API_URL}/v1/admin/<path>`: plain path segments only, no
  browser cookies or headers but Content-Type, bodies up to 100 KB, a same-origin `Origin` for
  every change, answers never cached, and a `401` clears the cookie. The API's CORS doesn't list
  the admin app; the recordings bucket's CORS does (`speakup:adminOrigin`), for media uploads.
- **Who an admin is** in stored rows (`FunnelPresence.adminKey`, `FunnelAsset.createdBy`): the
  email for an admin app session, the Clerk user id for a Clerk admin. Presence shows an email
  admin by the email's local part; the email itself is never in a response.

## Billing

```mermaid
sequenceDiagram
  participant B as Browser
  participant A as API
  participant P as Paddle

  B->>A: POST /v1/billing/checkout
  A-->>B: priceId + customData {userId}
  B->>P: Paddle.js overlay checkout
  P->>A: webhook subscription.* (signed)
  A->>A: verify signature → insert WebhookEvent (unique) → upsert Subscription (same transaction)
  loop until Pro (max 60 s)
    B->>A: GET /v1/me
  end
```

- The browser's "payment succeeded" is never trusted: only the signed webhook changes the plan.
- **Idempotent:** `WebhookEvent(source, eventId)` is unique, so a re-delivered event is a no-op.
- **Out of order:** an event older than the subscription's `lastEventAt` is recorded but ignored.
- Paddle is the merchant of record (it handles taxes); `PaymentProvider` is an interface so another
  provider could be added.

## Data model

```mermaid
erDiagram
  User ||--o{ Attempt : records
  User ||--o{ Subscription : has
  User ||--o{ FunnelSession : "claims"
  FunnelSession ||--o{ Attempt : "anonymous baseline"
  Funnel ||--o{ FunnelSession : "is shown in"
  Funnel ||--o{ FunnelPresence : "is being edited by"
  Funnel ||--o{ ScreenStar : "has starred screens"
  Funnel ||--o{ FunnelVersion : "was published as"
  Course ||--o{ Lesson : contains
  Lesson ||--o{ Exercise : contains
  Exercise ||--o{ Attempt : "is practiced in"
  Attempt ||--o| Transcript : has
  Attempt ||--o| Analysis : has
```

- `Attempt` belongs to a user **or** a funnel session — enforced by a database CHECK constraint
  (`Attempt_owner_check`) as well as in code.
- `Exercise.lessonId = null` marks the baseline exercise (used by the funnel and the dashboard).
- `Analysis` stores metrics and feedback as JSON validated by the shared Zod schemas, plus the model,
  prompt version, latency and estimated cost of each analysis.
- `Funnel` holds one web funnel per `slug` (`draft` or `live`). `definition` is JSON: what visitors
  see. It is empty (`{ version: 2, start: "", nodes: {}, edges: [] }`, valid under
  `FunnelDraftDefinitionV2Schema` in `packages/shared`) until the funnel is first published;
  publishing needs at least one screen and a sign-up screen on every path
  (`PublishableFunnelDefinitionSchema`), and only a funnel whose `definition` parses as a v2 graph
  with one screen or more can be live and served. `draftDefinition`
  holds the editor's saved, unpublished changes (null when there are none, and possibly empty);
  publishing copies it over and bumps `Funnel.version`, the content revision, separate from the
  definition's own schema-format `version`. The API writes only v2 graphs, but rows from before
  graphs may still hold v1 lists (`StoredFunnelDefinitionSchema`, `StoredFunnelDraftSchema`), so
  readers convert with `toV2()`.
- `FunnelVersion` keeps every published revision, immutable: primary key `(funnelId, version)`,
  the definition as it was published, and `createdAt`. Publishing (and rolling back) inserts the
  row in the same transaction that bumps `Funnel.version`, so the row at `Funnel.version` always
  equals `Funnel.definition`. Rows are deleted with their funnel (`ON DELETE CASCADE`). The
  migration backfilled each published funnel's live revision; older revisions were overwritten in
  place before the table existed. A `FunnelSession` optionally records the funnel
  and revision it was started on (the version it keeps playing), first-touch UTM values and the referrer **host** only; its
  `variant` column is reserved and nothing writes it (A/B splits use `splits`). All of these
  columns are nullable, so sessions from before funnels lived in the DB stay valid. `splits` (JSON,
  default `{}`) holds the branch the API drew for each A/B split of the version the session plays,
  drawn when the session starts.
- `FunnelHop` records the wires of a funnel's graph each session walked (`from`, `exit`, `to`; the
  start is `""` / `""`, not NULL, so the unique key `(visitId, from, exit, to)` stores each wire
  once per visit), with the funnel and version copied from the session and indexed by
  `(funnelId, createdAt)` for the editor's insights. They outlive their session: the daily cleanup
  of unclaimed sessions sets `sessionId` to NULL (`ON DELETE SET NULL`) and `visitId`, the
  session's id copied, keeps the visit counted once. They're deleted with their funnel
  (`ON DELETE CASCADE`). A hop holds graph ids and an opaque id only.
- `FunnelPresence` records which admins have a funnel open in the editor: one row per funnel and
  admin key (the primary key; `adminKey`, stored in the column `clerkUserId`): the email for an
  admin app session, the Clerk user id for a Clerk admin. It keeps the display name (an email
  admin's local part, a Clerk admin's name from Clerk) and `lastSeenAt`,
  which the editor's heartbeat touches. Rows older than the 75 s TTL (`FUNNEL_PRESENCE_TTL_MS` in
  `packages/shared`) are filtered out on read and deleted lazily by the next heartbeat, so no cron
  job cleans the table. Rows are deleted with their funnel (`ON DELETE CASCADE`). Heartbeats never
  write `Funnel`, so they don't bump its `updatedAt`.
- `ScreenStar` marks a screen of the screen library as the team's favourite: one row per funnel
  and node id (the primary key). Screens aren't stored twice: a screen is a node of its funnel's
  current graph. Every editor write drops the stars of screens that graph no longer has; rows go
  with their funnel (`ON DELETE CASCADE`).
- `BillingPlan` is the plan catalog (issue #71): a name, badge and order for a Paddle price
  (unique) and an optional Paddle discount, with the billing period and free trial Paddle reported
  when it was saved. Rows are archived (`archivedAt`), never deleted, so a renewal at an old price
  is still recognised as Pro.
- `FunnelAsset` is an image or video admins uploaded for funnel screens (issue #72): kind, type,
  size, the S3 key under `funnel-assets/` (random, unique), `pending` until the upload is
  completed (the API checks the file is there at the declared size) then `ready`, the file name,
  the width and height the editor measured, and the uploader's admin key (email or Clerk id). Definitions store
  only the id; visitors load the file through `GET /v1/assets/:id`, a redirect to a pre-signed GET
  of the private bucket. Rows are never deleted: published versions keep pointing at them.
- `WebhookEvent` exists only for webhook idempotency.
- Full schema: [`packages/db/prisma/schema.prisma`](../packages/db/prisma/schema.prisma).

## Analysis pipeline (worker)

One `analyze` job runs [`apps/worker/src/pipeline.ts`](../apps/worker/src/pipeline.ts). The
product rules (thresholds, what is measured, feedback shape) are in `SPEC.md` §6.3; this is where
each step lives.

| Step                            | Code                                     | Notes                                                                                                |
| ------------------------------- | ---------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| 1. Speech-to-text               | `providers/deepgram.ts` (`SttProvider`)  | `nova-2` keeps "um/uh" ([ADR 0004](./adr/0004-deepgram-nova-2.md)); transcript saved now             |
| 2. Audio features (best effort) | `audio/` (ffmpeg decode, loudness, YIN)  | Real silences and per-word pitch/loudness; on failure, metrics use the transcript only               |
| 3. Metrics                      | `metrics/` (pure functions)              | Pace, pauses, punctuation, voice, language, fillers, unclear words, reading accuracy                 |
| 4. Guard                        | `pipeline.ts`                            | Fewer than 5 real words → `NO_SPEECH`, no LLM call                                                   |
| 5. Scores                       | `scoring.ts`                             | Per-skill subscores by rules; overall = weighted mean                                                |
| 6. Feedback                     | `feedback/` (prompt, Claude call, retry) | Structured output, Zod-validated, one repair round ([ADR 0005](./adr/0005-llm-structured-output.md)) |
| 7. Save                         | `repo.ts`                                | Analysis with model, prompt version, latency, cost; attempt `completed`                              |

After each status change the worker publishes the attempt id on the Redis channel
`attempt-events` (`attempt-events.ts`); API tasks holding a long-polling request answer it at once.
Every 30 s the worker also publishes the queue depth to CloudWatch (`queue-metrics.ts`), which
drives worker autoscaling. The daily funnel cleanup runs on a separate `maintenance` queue
(`cleanup.ts`).

**Retries:** jobs get 3 tries with exponential backoff (5 s, 10 s), set by the API when it adds
the job (`apps/api/src/services/analysis-queue.ts`). A `PipelineError` says whether a failure is
retryable; permanent ones become BullMQ's `UnrecoverableError` and fail at once. A worker that dies
mid-job loses its lock, and BullMQ hands the job to another worker.

## Security

The full list of requirements is `SPEC.md` §9. In short: Zod validation at every boundary, a
verified Clerk token as the only source of identity (admins may instead use the admin app's
signed session token, see [Admins](#admins)), Redis-backed rate limits (per IP, per user,
per IP per day for the funnel), Turnstile before any anonymous analysis, a private encrypted
bucket with short-lived pre-signed URLs, logs redacted by the logger itself, helmet, a CORS
allowlist and a 100 KB body limit.
