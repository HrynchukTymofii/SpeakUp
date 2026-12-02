# Runbook

How to operate SpeakUp in production: deploy, roll back, read logs, rotate secrets, and fix the
usual problems. First-time setup (accounts, certificates, the first `cdk deploy`) is in the
README's [Deploy section](../README.md#deploy-aws--vercel); this document starts after that.

## Where things run

| Part                  | Where                                       | Address / name                                     |
| --------------------- | ------------------------------------------- | -------------------------------------------------- |
| Web: marketing site   | Vercel (one project for both hosts)         | https://speakup.fibipals.com (production = `main`) |
| Web: product app      | Vercel (same project)                       | https://app.speakup.fibipals.com                   |
| Admin app             | Vercel (its own project, `apps/admin`)      | https://admin.speakup.fibipals.com                 |
| API (Fastify)         | AWS ECS Fargate behind a load balancer      | https://speakup-api.fibipals.com                   |
| Worker (BullMQ)       | AWS ECS Fargate, no load balancer           | —                                                  |
| Postgres 16           | AWS RDS, private subnets                    | secret `speakup/db` (managed by RDS)               |
| Redis 7               | AWS ElastiCache, TLS                        | —                                                  |
| Recordings            | S3 bucket (private)                         | stack output `RecordingsBucket`                    |
| Public media (videos) | S3 bucket, `media/*` public                 | stack outputs `MediaBucket`, `MediaBaseUrl`        |
| Infrastructure        | one CDK stack `SpeakUp`, region `us-east-1` | [`infra/cdk`](../infra/cdk)                        |
| App API keys          | Secrets Manager                             | secret `speakup/app`                               |

Settings that are not secrets (web origins, certificate, Paddle environment, Claude model) live
in [`infra/cdk/cdk.json`](../infra/cdk/cdk.json) → `context`. Limits (daily analyses, rate limits)
use the defaults in `apps/api/src/env.ts` unless set in the task definition.

## Is it up?

```bash
curl https://speakup-api.fibipals.com/health        # {"status":"ok"}  — the process is alive
curl https://speakup-api.fibipals.com/health/ready  # {"status":"ok","checks":{"db":"ok","redis":"ok"}}
```

`/health` never touches dependencies (the load balancer uses it, so a database outage doesn't make
ECS kill healthy containers). `/health/ready` answers **503 `degraded`** and names the failing
dependency when Postgres or Redis is unreachable.

## Deploying

### Web (Vercel)

- **Production:** merging a PR into `main` deploys automatically.
- **Previews:** every PR gets a preview URL. Preview builds need the environment variables set for
  the _Preview_ environment in Vercel (Settings → Environment Variables); a variable scoped to
  Production only makes the preview build fail (`NEXT_PUBLIC_API_URL … received undefined`).
  Sign-in and API calls don't work on preview URLs with production Clerk keys and the API's CORS
  allowlist — previews are for visual review.
- **Admin redirect:** set `ADMIN_APP_URL` (the admin app's origin, e.g.
  `https://admin.speakup.fibipals.com`) in the web project for Production, then redeploy (or set it
  before the merge that ships, so that deploy picks it up). Web sends old `/admin/...` links there;
  without it `/admin` is a 404.
- **Admin app:** its own Vercel project (root `apps/admin`); merging into `main` deploys it too.

### Order for the funnel editor move (phase 3b)

No migration and no new secret. The admin editor saves block funnels, which only the API from the
same release accepts, so:

1. Set `ADMIN_APP_URL` on the web project (Production), above.
2. Merge the PR: Vercel deploys web (`/admin` now redirects; web has no admin pages) and the
   admin app (the funnel editor at `/funnels`).
3. Right after, deploy the API (`pnpm cdk:deploy`). Until it's out, saving or publishing a funnel
   with block screens is refused (400), and the screen library has no labels or themes for block
   screens; everything else works.
4. Check: `https://app.speakup.fibipals.com/admin/funnels` lands on the admin app's `/funnels`,
   and a funnel opens in the editor.

### API and worker (AWS)

From an up-to-date `main`, with Docker running and AWS credentials for the account:

```bash
pnpm cdk:diff     # read it: what will change?
pnpm cdk:deploy   # builds the images, pushes them, rolls out new tasks
```

- Rollouts have **no downtime**: new tasks start before old ones stop (`minHealthyPercent: 100`).
- A rollout whose tasks fail health checks **rolls back automatically** (ECS deployment circuit
  breaker). The deploy command then fails; read the service's _Events_ tab in the ECS console.
- The worker gets 120 s to finish in-flight jobs when it is stopped.

### Database migrations

Migrations are not applied by the deploy. Run them as a one-off task with the `MigrateCommand`
stack output (Git Bash on Windows). Order for a schema change:

1. **Expand:** a migration that only adds (new nullable column / table). Run `MigrateCommand`.
2. Deploy the code that uses it (`pnpm cdk:deploy`).
3. **Contract** in a later release: drop what is no longer used.

During a rollout old and new tasks run side by side, so a migration must never break the version
that is currently running. Migration logs: CloudWatch log group `SpeakUp-MigrateLogs…`.

## Rolling back

| What                 | How                                                                                                                                                                                                                                           |
| -------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Web                  | Vercel → Deployments → pick the last good one → **Instant Rollback** (or **Promote**).                                                                                                                                                        |
| API / worker         | Automatic if health checks fail. Otherwise: `git revert` the bad commit on `main`, then `pnpm cdk:deploy`. For a faster manual fix: ECS console → service → Update → choose the previous **task definition revision** → Force new deployment. |
| Database data        | RDS keeps 7 days of automated backups: RDS console → the instance → **Restore to point in time** (creates a new instance; point the stack at it or copy data back). Deletion protection is on.                                                |
| Configuration secret | Secrets Manager keeps the previous value of `speakup/app` (label `AWSPREVIOUS`); put it back with `put-secret-value`, then force a new deployment.                                                                                            |

**Funnels with routers, A/B splits or uploaded media** (issue #72): a web app or API from before
them can't read such a published funnel (its definition fails the older schema, so `/f/<slug>`
stops serving it). Before rolling the web app or the API back past that release, open each such
funnel in the editor, **Versions**, and roll it back to a version without them (or publish one).
The new tables and the `splits` column can stay: older code ignores them.

**Funnels with block screens** (phase 3b): never roll the API back past this release. An older API
can't read a draft or a published funnel with block screens, a theme, or a question key shared by
two branches (its schema refuses them), so those funnels stop loading in the editor and can't be
saved. If it can't be avoided, first discard such drafts and roll such funnels back (editor →
**Versions**) to versions without them. Rolling the web app back past it brings back its old
`/admin` pages (they call the API with Clerk) and turns a live block funnel's `/f/<slug>` from a
404 into an error page; roll the admin app back only together with the web app.

## Logs

CloudWatch → Log groups, kept **30 days**, JSON lines:

- `SpeakUp-ApiLogs…` — one line per request plus app events (`attempt created`, `funnel claimed`…).
- `SpeakUp-WorkerLogs…` — job events (`transcribed`, `analysis completed`, `analysis failed`).
- `SpeakUp-MigrateLogs…` — migration and seed runs.

Every API request has a `reqId`; the API passes it to the worker with the job, so one recording can
be followed end to end. In CloudWatch Logs Insights:

```
fields @timestamp, msg, attemptId, code, err
| filter attemptId = "<attempt id>" or requestId = "<request id>" or reqId = "<request id>"
| sort @timestamp asc
```

The error body users see contains the `requestId` too, so a support report can be traced.

Logs never contain tokens, emails, transcripts or audio URLs: the redaction list is shared in
`packages/shared/src/logging.ts` and applied by both services.

## Errors in Sentry

The API, the worker and the web app (browser and Next server) report errors to Sentry when a DSN is
set (`speakup:sentryDsn` in `cdk.json` for AWS, `NEXT_PUBLIC_SENTRY_DSN` in Vercel Production).
Sentry groups them by cause with the stack trace and counts how often each happens; the logs stay
the full record. Filter by the `service` tag (`api`, `worker`) or `environment`
(`production`, `preview`).

What is reported:

- **API:** every 5xx (an unhandled error or an `AppError` ≥ 500), tagged with `requestId` and
  `route`. Look the `requestId` up in the logs (see Logs) for the whole request.
- **Worker:** a recording that ends without feedback (the last try, or a failure that won't be
  retried), tagged with `jobId`; failed maintenance jobs. Never `NO_SPEECH` (the user's silence).
- **Both:** crashes (an uncaught exception or unhandled rejection) before the process exits.
- **Web:** uncaught errors in the browser and errors while rendering or handling requests on the
  server.

What is never sent: errors only, no tracing, no session replay, no breadcrumbs, and every event is
scrubbed (`packages/shared/src/error-reporting.ts`). A test sends a real event through the SDK to
a local server and checks that no token, cookie, query string, email, IP or transcript arrives.
Browser stack traces are minified (no source maps are uploaded yet).

## Rotating a secret

1. Create the new key at the provider (Clerk, Paddle, Turnstile, Deepgram, Anthropic).
2. Update the secret, keeping the other fields:

   ```bash
   aws secretsmanager get-secret-value --region us-east-1 --secret-id speakup/app \
     --query SecretString --output text > /tmp/app.json   # edit the one field
   aws secretsmanager put-secret-value --region us-east-1 --secret-id speakup/app \
     --secret-string file:///tmp/app.json && rm /tmp/app.json
   ```

3. Tasks read secrets only at start: ECS console → **both** services (Api, Worker) → Update →
   Force new deployment.
4. Revoke the old key at the provider once the new tasks are healthy.

Notes: rotating `IP_HASH_SECRET` resets the per-IP funnel limits (hashes change). The database
password (`speakup/db`) is generated by RDS and never handled by hand. Web keys
(`NEXT_PUBLIC_*`, `CLERK_SECRET_KEY` for the web) are changed in Vercel and need a redeploy there.

## Admin access

The admin app signs in with an email from an allowlist and one shared password; the API checks
both ([api.md](./api.md#admin-sign-in)). All four settings live in `speakup/app` and are read by the API only when a
task starts:

| Key                    | Value                                                                                                                         |
| ---------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| `ADMIN_EMAILS`         | comma-separated emails allowed in, e.g. `owner@example.com,ed@example.com`                                                    |
| `ADMIN_PASSWORD_HASH`  | output of `pnpm --filter @speakup/api admin:hash-password` (never the password)                                               |
| `ADMIN_SESSION_SECRET` | key that signs admin sessions: `openssl rand -hex 32`                                                                         |
| `ADMIN_APP_SECRET`     | proves a sign-in comes from the admin app's server: `openssl rand -hex 32`; the same value is set in the admin Vercel project |

All four must exist in the secret before a deploy: ECS won't start an API task whose secret
lacks a key it names. Clerk admins (`speakup:adminClerkUserIds` in `cdk.json`) can still call the
admin API with a Clerk token, but no page uses that any more.

Admins upload funnel media from the browser straight to the recordings bucket, so the admin app's
origin must be in `speakup:adminOrigin` (`cdk.json`), which adds it to that bucket's CORS only.
The API's CORS (`speakup:webOrigins`) doesn't need it: the admin app calls the API from its server.

Every change below is an edit of `speakup/app` (as in [Rotating a secret](#rotating-a-secret),
step 2) followed by a new API deployment, since running tasks keep the old values:

```bash
aws ecs update-service --region us-east-1 --cluster <cluster> --service <api service> \
  --force-new-deployment
```

(Cluster and service names: ECS console, or `aws ecs list-clusters` / `aws ecs list-services`.)

- **Add or remove an admin:** edit `ADMIN_EMAILS`, then force the deployment. A removed email is
  refused on its next request once the new tasks run, even with a session that hasn't expired.
- **Change the password:** put the new hash in `ADMIN_PASSWORD_HASH`, then force the deployment.
  Every admin session ends (sessions carry a fingerprint of the hash), so everyone signs in again.
- **Rotate the session secret** (e.g. after a leak): set a new `ADMIN_SESSION_SECRET`, then force
  the deployment. All sessions end.
- **Rotate the admin app secret** (`ADMIN_APP_SECRET`, e.g. after a leak): it lives in two places
  that must match. Set the new value in `speakup/app` and force the API deployment, then set it
  in the admin Vercel project (Production, and Preview if used) and redeploy the admin app.
  Between the two steps sign-in fails with "Wrong email or password"; signed-in admins aren't
  affected (sessions don't use this secret).

Sessions last 24 hours. Until the new tasks are running, the old ones still accept the old values.

## Alarms

Defined in `infra/cdk/lib/monitoring.ts`. Each one emails `speakup:alarmEmail` (via the SNS topic
`SpeakUp alarms`) when it fires and again when it recovers. The `SpeakUp` CloudWatch dashboard
(the `DashboardUrl` output) shows every alarm's state above the graphs it watches. The load-test
stack has the same alarms (minus the firewall's, as it has no firewall) but never emails.

| Alarm (`SpeakUp-…`)   | Fires when                                                         | First checks                                                                                                                                                                  |
| --------------------- | ------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `api-5xx`             | the API answered ≥ 10 requests with a 5xx in 5 min                 | API logs at `level >= 50`; `/health/ready` for a DB or Redis outage; a recent deploy (roll back).                                                                             |
| `alb-5xx`             | the load balancer itself returned ≥ 10 5xx in 5 min                | No healthy task (see below) or tasks timing out. ECS → Api service → events.                                                                                                  |
| `api-no-healthy-task` | no API task passed `/health` for 3 min                             | ECS → Api service → stopped tasks' reason; API logs at boot (bad env var). A deploy circuit breaker should roll back by itself.                                               |
| `api-errors`          | the API logged ≥ 5 errors in 5 min                                 | Logs Insights on the API group: `filter level >= 50`.                                                                                                                         |
| `queue-backlog`       | ≥ 100 recordings waited for 10 min, **or** no worker reported      | ECS → Worker: running count, and is it at `workerMaxTasks`? Worker logs. Missing data = no worker alive (task crash loop, Redis down).                                        |
| `worker-errors`       | the worker logged ≥ 5 errors in 5 min                              | Worker logs `filter level >= 50`: `STT_FAILED` → Deepgram, `LLM_*` → Anthropic (see Common problems).                                                                         |
| `db-cpu`              | Postgres CPU ≥ 80% for 15 min                                      | RDS Performance Insights / slow queries; scale `speakup:dbInstanceSize` ([`scaling.md`](./scaling.md)).                                                                       |
| `db-connections`      | connections ≥ 80% of the instance's approx. limit                  | Sum of pools: 4 API × 8 + workers × 3. Lower `workerMaxTasks`, move up a DB size, or add RDS Proxy ([`scaling.md` §3](./scaling.md)).                                         |
| `db-free-storage`     | under 2 GB free                                                    | Storage autoscales up to 100 GB; if it hit the cap, raise `maxAllocatedStorage`.                                                                                              |
| `redis-memory`        | Redis memory ≥ 80%                                                 | `maxmemory-policy` is `noeviction`: at 100% new jobs **fail**. Look for a stuck backlog or keys without expiry; move up a node size.                                          |
| `redis-cpu`           | Redis engine CPU ≥ 80% for 15 min                                  | Polling or rate-limit traffic spike; a bigger node.                                                                                                                           |
| `api-flood-blocked`   | the firewall blocked ≥ 100 requests over its per-IP limit in 5 min | WAF → web ACL `SpeakUp-api` → Sampled requests: which IPs and paths. One attacker: WAF holds it. A real client (an office behind one IP, a retry loop): see "Firewall" below. |

Error counts come from log metric filters (`{ $.level >= 50 }`, pino's error and fatal levels)
into the metrics `ApiErrors` and `WorkerErrors` in the `SpeakUp/SpeakUp` namespace.

### Scaling and cost emails

These aren't faults. They tell you why capacity, and so the bill, went up. Each one emails when
it starts and again (OK) when it's over.

| Email (`SpeakUp-…`)  | Means                                                                                      | Worth a look when                                                                                                    |
| -------------------- | ------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------- |
| `worker-scaling-out` | ≥ 8 recordings are waiting; ECS adds workers (+1 at 8, +3 at 30, +6 at 100, up to the max) | It comes at odd hours or daily without a matching rise in users: check the dashboard's queue graph.                  |
| `api-scaling-out`    | API CPU stayed above 60% for 3 min; ECS adds API tasks (up to 4)                           | No user traffic explains it: check `api-flood-blocked`, the requests graph and the API logs for one busy IP or path. |
| AWS budget           | the month is forecast past 80% of `speakup:monthlyBudgetUsd`, or actual spend passed it    | Always. Billing → Cost Explorer, grouped by service. AWS cost data lags a few hours.                                 |

### Firewall

AWS WAF (`infra/cdk/lib/firewall.ts`) sits in front of the API load balancer. It blocks IPs on
AWS's reputation list, and answers 429 to any IP that sent more than 3,000 requests in the last 5
minutes until its rate drops. That's twice the API's own per-IP limit (300/min), so it never
touches a user the API would have served. To look or unblock: AWS console → WAF & Shield → Web
ACLs (`us-east-1`) → `SpeakUp-api` → Sampled requests / Rules. In an emergency, switch a rule to
Count there (immediate); the next `cdk deploy` restores it.

## Scheduled work

| What                                                | When                               | Where                                                      |
| --------------------------------------------------- | ---------------------------------- | ---------------------------------------------------------- |
| Delete unclaimed funnel sessions + their recordings | daily 03:00 UTC, older than 7 days | worker, `maintenance` queue (`apps/worker/src/cleanup.ts`) |
| Delete uploads that were never submitted            | 1 day after upload                 | S3 lifecycle rule `expire-abandoned-uploads`               |
| Delete funnel media uploads never completed         | 1 day after upload                 | S3 lifecycle rule `expire-abandoned-asset-uploads`         |
| Abort incomplete multipart uploads                  | after 1 day                        | S3 lifecycle rule                                          |

The cleanup schedule lives in Redis (a BullMQ job scheduler), so it runs once a day however many
worker tasks run.

## Common problems

| Symptom                                                 | Likely cause                                                                                                                                                                  | Check / fix                                                                                                                                                                                                                                                                                                                  |
| ------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Results stay on "Analyzing…"                            | worker down, or Redis unreachable                                                                                                                                             | ECS → Worker service running? `/health/ready` → `redis`? Worker logs for `job failed`. Jobs retry 3× with exponential backoff (from 5 s); after the last try the attempt is marked `failed`. After an outage, workers re-queue attempts whose job vanished within ~10 min (logs: `re-queued attempt whose job was missing`). |
| Many attempts `failed` with `STT_FAILED`                | Deepgram key, quota or outage                                                                                                                                                 | Worker logs (`Deepgram <status>`). 429/5xx are retried; 4xx (bad key) are not. Rotate the key if needed.                                                                                                                                                                                                                     |
| `LLM_FAILED` / `LLM_INVALID_OUTPUT`                     | Anthropic key, spend limit, model name, or output that fails validation twice                                                                                                 | Worker logs; check `speakup:anthropicModel` in `cdk.json` is a valid model id.                                                                                                                                                                                                                                               |
| `NO_SPEECH`                                             | fewer than 5 words recognized (silent or wrong microphone)                                                                                                                    | User-side; counts against the daily quota on purpose.                                                                                                                                                                                                                                                                        |
| User paid but is still Free                             | webhook not delivered or not linked                                                                                                                                           | Paddle → Notifications → delivery log for `/v1/webhooks/paddle`. API logs: `Invalid signature` (wrong `PADDLE_WEBHOOK_SECRET`), `subscription event without customData.userId` (subscription not made through our checkout), `unknown user`. Re-sending the event from Paddle is safe (idempotent).                          |
| Web shows CORS errors calling the API                   | web origin not allowed                                                                                                                                                        | `speakup:webOrigins` in `cdk.json` must contain the exact origin; redeploy the stack.                                                                                                                                                                                                                                        |
| Page bounces between hosts / `/start` 404s on one host  | domain split misconfigured                                                                                                                                                    | `NEXT_PUBLIC_SITE_URL` and `NEXT_PUBLIC_APP_URL` (Vercel, Production) must be the two domains attached to the project, origins only; redeploy after changing them. Removing both turns the split off.                                                                                                                        |
| Funnel says "Bot check failed"                          | Turnstile keys or domain                                                                                                                                                      | The Turnstile widget must allow the web domain; site key (Vercel) and secret (`speakup/app`) must be a pair.                                                                                                                                                                                                                 |
| "Too many speaking checks from this network today"      | per-IP funnel limit (3 per day by default)                                                                                                                                    | Expected for abuse; raise `FUNNEL_IP_DAILY_LIMIT` in the API task definition if offices/NAT share IPs.                                                                                                                                                                                                                       |
| Vercel build fails with a `ZodError` on an env var      | the variable is missing for that environment                                                                                                                                  | Add it in Vercel for Production and/or Preview, redeploy.                                                                                                                                                                                                                                                                    |
| API tasks keep restarting                               | bad config: the API exits at boot when an env var is invalid                                                                                                                  | API logs right after start show the validation message.                                                                                                                                                                                                                                                                      |
| API tasks never start after a deploy                    | `speakup/app` lacks a key the task names                                                                                                                                      | ECS → Api service → Events / stopped tasks show `ResourceInitializationError` naming the key. Add it to the secret (e.g. the [admin keys](#admin-access)), then force a new deployment.                                                                                                                                      |
| Admin app: "Wrong email or password" for everyone       | email not in `ADMIN_EMAILS`, wrong hash, `ADMIN_APP_SECRET` differs between `speakup/app` and the admin Vercel project, or tasks still on old values                          | Check the secret ([Admin access](#admin-access)); after editing it, force a new API deployment.                                                                                                                                                                                                                              |
| Admin app: "Too many sign-in attempts" for a real admin | someone is spending the sign-in limits through the admin app (per IP 10, per email and IP 5, per email 30, overall 200 per 15 min); it lasts as long as the tries keep coming | Vercel → admin project → Firewall: add a rule on `/api/session` that rate-limits or blocks the offending IPs (or countries) seen in the project's logs; the lock lifts 15 minutes after the tries stop. Signed-in admins are not affected.                                                                                   |
| Admin app: media uploads fail with a CORS error         | admin origin not allowed on the recordings bucket                                                                                                                             | `speakup:adminOrigin` in `cdk.json` must be the admin app's exact origin (e.g. `https://admin.speakup.fibipals.com`); redeploy the stack.                                                                                                                                                                                    |

## Costs

Roughly $125–135/month for AWS at the current sizes before traffic (breakdown in the README's
[Deploy section](../README.md#deploy-aws--vercel)), plus Deepgram and Anthropic usage. Each analysis stores its estimated cost (`Analysis.costUsdMicros`), so spend per user/day can
be queried. Guardrails to set before launch: README → [Cost guardrails](../README.md#cost-guardrails-to-set-up-before-launch).
