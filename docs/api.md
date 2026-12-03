# API reference

REST API served by `apps/api` (Fastify). Production base URL: `https://speakup-api.fibipals.com`;
locally `http://localhost:4000`. All endpoints except the health checks are under `/v1`.

The request and response shapes are Zod schemas in [`packages/shared/src`](../packages/shared/src)
(`api/*.ts`, `funnel.ts`, `analysis.ts`). The API validates every input against them and serializes
every output through them, and the web app parses responses with the same schemas — so this page
describes them, but the schemas are the source of truth.

## Authentication

| Scheme           | Header                                                             | Used by                           |
| ---------------- | ------------------------------------------------------------------ | --------------------------------- |
| Clerk session    | `Authorization: Bearer <Clerk session token>`                      | everything marked **user**        |
| Admin session    | `Authorization: Admin <token from POST /v1/admin/session>`         | everything marked **admin**       |
| Admin (Clerk)    | a Clerk session whose user id is in `ADMIN_CLERK_USER_IDS`         | everything marked **admin**       |
| Guest token      | `Authorization: Guest <token from POST /v1/funnel/sessions>`       | funnel endpoints marked **guest** |
| Paddle signature | `Paddle-Signature` header, checked against `PADDLE_WEBHOOK_SECRET` | the webhook                       |

A user's identity comes only from the verified token, never from the body or query. The first
authenticated request creates the user's record. Missing or invalid credentials → `401 UNAUTHENTICATED`.

## Errors

Every error has the same body:

```json
{
  "error": {
    "code": "QUOTA_EXCEEDED",
    "message": "You've used all 3 analyses for today…",
    "requestId": "…"
  }
}
```

Clients branch on `code` (stable; new codes are added, existing ones never renamed), show `message`,
and quote `requestId` to support.

| Code                     | Status | Meaning                                                                         |
| ------------------------ | ------ | ------------------------------------------------------------------------------- |
| `VALIDATION_ERROR`       | 400    | body/params don't match the schema (or recording too long)                      |
| `BAD_REQUEST`            | 400    | malformed request (e.g. broken JSON)                                            |
| `UNAUTHENTICATED`        | 401    | missing/invalid token, or invalid webhook signature                             |
| `PAYWALL`                | 402    | the exercise needs Pro                                                          |
| `LESSON_LOCKED`          | 403    | the lesson needs Pro                                                            |
| `BOT_CHECK_FAILED`       | 403    | Turnstile check failed                                                          |
| `FORBIDDEN`              | 403    | not allowed                                                                     |
| `NOT_FOUND`              | 404    | doesn't exist **or isn't yours** (same answer on purpose)                       |
| `WRONG_STATE`            | 409    | not possible in the current state (e.g. already Pro, baseline already recorded) |
| `UPLOAD_MISSING`         | 409    | submit called but no valid file in storage                                      |
| `PAYLOAD_TOO_LARGE`      | 413    | JSON body over 100 KB                                                           |
| `UNSUPPORTED_MEDIA_TYPE` | 415    | not JSON                                                                        |
| `QUOTA_EXCEEDED`         | 429    | daily analyses used up (reset 00:00 UTC)                                        |
| `RATE_LIMITED`           | 429    | too many requests (`Retry-After` header)                                        |
| `NOT_CONFIGURED`         | 503    | feature not configured on this server (e.g. billing without Paddle keys)        |
| `INTERNAL`               | 500    | unexpected error (details only in the logs)                                     |

## Rate limits

| Limit               | Default                    | Key                                           |
| ------------------- | -------------------------- | --------------------------------------------- |
| All requests        | 300 / minute               | client IP (shared across API tasks via Redis) |
| `POST /v1/attempts` | 10 / minute                | user                                          |
| New funnel analyses | 3 / day (UTC)              | hashed client IP                              |
| Analyses per plan   | Free 3 / day, Pro 50 / day | user                                          |
| Admin sign-in tries | 10 / 15 minutes            | visitor IP from the admin app (hashed)        |
| Admin sign-in tries | 5 / 15 minutes             | the email and visitor IP together (hashed)    |
| Admin sign-in tries | 30 / 15 minutes            | the email, from all IPs (hashed)              |
| Admin sign-in tries | 200 / 15 minutes           | all sign-ins together                         |

Health checks and the webhook are exempt from the per-IP limit. Values come from the API's env vars
(`RATE_LIMIT_PER_MINUTE`, `ATTEMPTS_PER_MINUTE`, `FUNNEL_IP_DAILY_LIMIT`, `FREE_DAILY_ANALYSES`,
`PRO_DAILY_ANALYSES`).

## Health

| Method | Path            | Auth | Response                                                                                      |
| ------ | --------------- | ---- | --------------------------------------------------------------------------------------------- |
| GET    | `/health`       | —    | `200 {"status":"ok"}` — process is alive                                                      |
| GET    | `/health/ready` | —    | `200` / `503` `{"status":"ok"\|"degraded","checks":{"db":"ok"\|"fail","redis":"ok"\|"fail"}}` |

## Profile

| Method | Path                | Auth | Description                               |
| ------ | ------------------- | ---- | ----------------------------------------- |
| GET    | `/v1/me`            | user | Profile, plan, usage, latest subscription |
| PUT    | `/v1/me/onboarding` | user | Replace onboarding answers                |

`GET /v1/me` → `200`:

```json
{
  "user": {
    "id": "…",
    "email": "a@b.c",
    "createdAt": "ISO date",
    "onboarding": { "goal": "presentations" }
  },
  "entitlements": { "plan": "free", "dailyAnalysesLimit": 3 },
  "usage": { "analysesToday": 1 },
  "subscription": { "status": "active", "currentPeriodEnd": "ISO date", "manageable": true }
}
```

`subscription` is `null` if the user never subscribed; `manageable` says whether the customer
portal is available. `PUT /v1/me/onboarding` body: `{ "answers": { "<question-id>": string | string[] | number | boolean } }`
(ids `a-z0-9-`, at most 50 answers; unknown fields rejected).

## Courses and exercises

| Method | Path                      | Auth | Description                                                                                   |
| ------ | ------------------------- | ---- | --------------------------------------------------------------------------------------------- |
| GET    | `/v1/courses`             | user | Courses with lesson summaries and a per-user `locked` flag                                    |
| GET    | `/v1/lessons/:slug`       | user | Full lesson: video URL, markdown body, exercises. `403 LESSON_LOCKED` for Pro lessons on Free |
| GET    | `/v1/exercises/baseline`  | user | The speaking-check exercise                                                                   |
| GET    | `/v1/exercises/practice`  | user | Standalone practice exercises (`drill-*`, `legend-*`, `challenge-*`), open to every plan      |
| GET    | `/v1/practice/:mode/next` | user | A practice mode's exercise plus a topic the user hasn't answered yet (see below)              |

Each lesson summary in `/v1/courses` also lists its `exerciseSlugs`, so the app can tell from the
attempt history which lessons are done.

**Practice modes** — `mode` is `topic`, `questions`, `convince` or `twister`. One exercise per mode
(`mode-<mode>`); the topics live in `MODE_TOPICS` (`@speakup/shared`). The response is
`{ exercise, topic, done, total }`: a random topic among the ones the user has used least (unused
first, so nothing repeats until the whole bank is done), `done` of `total` topics answered.
`?skip=<topic>` avoids the topic the user just passed on. The app sends the topic back with the
attempt (below), which is how it counts as answered.

An exercise: `{ id, slug, type: "read_aloud" | "free_speech", prompt, referenceText (read-aloud only), maxDurationSec }`.

## Path progress

| Method | Path                  | Auth | Description                                                                      |
| ------ | --------------------- | ---- | -------------------------------------------------------------------------------- |
| GET    | `/v1/path`            | user | Daily goal, today's minutes, streak, completed exercises and big-exercise passes |
| PUT    | `/v1/path/daily-goal` | user | Save the caller's daily goal; answers like `GET /v1/path`                        |

`GET /v1/path?tz=Europe/Kyiv` → `200`:

```json
{
  "dailyGoal": { "minutes": 5, "chosen": false },
  "today": { "minutes": 6, "goalMet": true },
  "streakDays": 2,
  "completedExerciseSlugs": ["find-your-pace-read"],
  "bigExercises": [
    {
      "unit": 1,
      "exerciseSlug": "big-introduce-yourself-take",
      "passed": false,
      "tries": 1,
      "best": { "attemptId": "…", "score": 59, "bar": 60, "weakestSkill": "pauses" }
    }
  ]
}
```

Everything is derived on read from the caller's **completed** attempts; there are no progress
tables. The Path itself (units, lessons, pass rules) is the `PATH_UNITS` catalog in
`@speakup/shared`, and the rules below are its pure functions, so the app can apply the same ones.

- `tz` is the browser's IANA time zone (at most 64 characters); "today" and the streak are counted
  in its calendar days. Without it, or with an empty value or a name the server doesn't know (a
  browser can report `Etc/Unknown`, or a zone newer than the server's tzdata), the API uses UTC
  instead of failing. Only a `tz` over 64 characters is `400 VALIDATION_ERROR`.
- `dailyGoal.minutes` is the goal the user picked (`User.dailyGoalMinutes`), or the plan's default
  while `chosen` is `false`: 10 on Pro, 5 on Free.
- A completed recording earns its length rounded up to a whole minute, plus one minute
  (`practiceMinutes`). `streakDays` is the run of consecutive days at or over the goal; a day that
  hasn't reached the goal yet doesn't break a streak that reached yesterday. Activity is read for
  the last 400 days, so the streak tops out there.
- `completedExerciseSlugs` lists every exercise with at least one completed attempt, each once,
  sorted. It is not capped like the attempt list, which is why lesson progress reads it.
- `bigExercises` has one entry per unit, in unit order. `tries` counts completed attempts. `passed`
  is true once any attempt reached the unit's bar (`evaluateBigExercise`: the mean of the unit's
  skill subscores, or the overall score when none of them was measured) and is never taken back by
  a later attempt. `best` is the highest-scoring attempt (`null` before the first one) with the
  skill to work on next (`null` when no skill was measured).

`PUT /v1/path/daily-goal?tz=Europe/Kyiv` with `{ "minutes": 15 }` saves the goal on the user
(`User.dailyGoalMinutes`) and answers `200` with the same body as `GET /v1/path`, already counted
against the new goal: `dailyGoal` is `{ "minutes": 15, "chosen": true }`, and `today.goalMet` and
`streakDays` can change with it. `minutes` must be 5, 10 or 15 (`DAILY_GOAL_OPTIONS`); any other
value, an unknown field or a `tz` over 64 characters is `400 VALIDATION_ERROR`, and nothing is
saved. An unknown `tz` is counted in UTC, as in `GET /v1/path`, and the goal is saved.

## Attempts (signed-in recordings)

| Method | Path                      | Auth | Description                                                     |
| ------ | ------------------------- | ---- | --------------------------------------------------------------- |
| POST   | `/v1/attempts`            | user | Create an attempt and get an upload permission                  |
| POST   | `/v1/attempts/:id/submit` | user | Confirm the upload and start the analysis                       |
| GET    | `/v1/attempts`            | user | The caller's history, newest first (`?limit=1–100`, default 50) |
| GET    | `/v1/attempts/:id`        | user | Status, stage, exercise and — when done — the result            |

**History** — `GET /v1/attempts` returns `{ attempts: [{ id, exerciseSlug, status, createdAt,
overallScore, subscores, problems }] }`. `overallScore`/`subscores` are `null` until the analysis is
completed; `problems` are the concrete issues found by `detectProblems` (see
[`features.md`](./features.md#problem-detection-lesson-suggestions)). The app derives Library
progress, XP, the Profile's score numbers and lesson suggestions from this list. The streak, the
daily goal and Path progress are not derived from it: they come from `GET /v1/path` (above).

**1. Create** — body `{ "exerciseId": "…", "mimeType": "audio/webm;codecs=opus", "topic"?: "…" }`
(base types `audio/webm`, `audio/mp4`, `audio/ogg`; `topic` only for practice modes, ≤ 300 chars,
stored on the attempt and given to the analysis: a free-speech prompt gains the topic, a
read-aloud is compared against it). Checks, in order: per-user burst limit (`429 RATE_LIMITED`),
exercise exists (`404`), plan allows it (`402 PAYWALL`), quota left (`429 QUOTA_EXCEEDED`). → `201`:

```json
{
  "attempt": {
    "id": "…",
    "exerciseId": "…",
    "status": "awaiting_upload",
    "durationMs": null,
    "errorCode": null,
    "topic": null,
    "createdAt": "…"
  },
  "upload": {
    "url": "https://…s3…",
    "fields": {
      "key": "…",
      "Content-Type": "…",
      "tagging": "…",
      "Policy": "…",
      "X-Amz-Signature": "…"
    },
    "maxBytes": 10485760,
    "expiresAt": "…"
  }
}
```

**2. Upload** — the browser POSTs a multipart form to `upload.url` with every entry of `fields` first
and the file last. S3 rejects it unless key, type, tag and size (1 KB – 10 MB) match; the permission
expires after 5 minutes.

**3. Submit** — body `{ "durationMs": 31250 }`. Fails with `409 UPLOAD_MISSING` if the file isn't in
storage or has the wrong size, `400 VALIDATION_ERROR` if longer than the exercise allows (+2 s
tolerance), `409 WRONG_STATE` if the attempt failed earlier. Repeating a successful submit is safe
and returns the current state. → `202 { "attempt": { …, "status": "queued" } }`.

**4. Wait for the result** — `GET /v1/attempts/:id?wait=20` → `200`:

`wait` (optional, 0–25 seconds) is **long-polling**. While the attempt is `queued` or
`processing`, the API holds the request until the worker announces a change (processing,
transcribed, completed, failed) or the time runs out, and then answers with the current state.
Without `wait`, or for any other status, it answers at once. The web app sends the first request
without `wait` and every later one with `wait=20`. `wait` above 25 → `400` (the load balancer
drops connections idle for 60 s).

```json
{ "attempt": { … }, "stage": "analyzing", "exercise": { … }, "result": null }
```

`stage` is one of `awaiting_upload`, `queued`, `transcribing`, `analyzing`, `completed`, `failed`.
On `failed`, `attempt.errorCode` is `NO_SPEECH`, `STT_FAILED`, `LLM_INVALID_OUTPUT`, `LLM_FAILED` or
`INTERNAL`. On `completed`, `result` is:

```json
{
  "overallScore": 72,
  "transcript": {
    "text": "…",
    "words": [{ "word": "um", "punctuated": "Um,", "start": 0.4, "end": 0.6, "confidence": 0.98 }]
  },
  "metrics": {
    "durationSec": 28.1,
    "totalSec": 31.2,
    "wordCount": 74,
    "wpm": 158,
    "wpmTarget": { "min": 130, "max": 160 },
    "pauses": {
      "count": 6,
      "longCount": 1,
      "longestSec": 1.9,
      "list": [{ "start": 12.3, "durationSec": 1.9, "afterWordIndex": 30, "long": true }]
    },
    "fillers": {
      "count": 2,
      "perMinute": 4.3,
      "list": [{ "word": "um", "start": 0.4, "wordIndex": 0 }]
    },
    "lowConfidenceWords": [{ "word": "…", "start": 9.0, "confidence": 0.45, "wordIndex": 22 }],
    "readAloud": {
      "accuracyPct": 94,
      "referenceWordCount": 70,
      "missed": ["too"],
      "substituted": [{ "expected": "follow", "said": "follows" }],
      "inserted": ["um"]
    }
  },
  "feedback": {
    "overallScore": 72,
    "summary": "…",
    "strengths": ["…"],
    "issues": [{ "category": "pace", "severity": "medium", "evidence": "…", "tip": "…" }],
    "nextStep": "…"
  }
}
```

`readAloud` is `null` for free-speech exercises. `issues` has at most 4 entries; `category` is one of
`pace`, `pauses`, `fillers`, `clarity`, `accuracy`, `structure`.

## Funnels (public)

| Method | Path                | Auth | Description                                                                                       |
| ------ | ------------------- | ---- | ------------------------------------------------------------------------------------------------- |
| GET    | `/v1/funnels/:slug` | —    | A live funnel: `{ "funnel": { slug, version, definition } }`, `Cache-Control: public, max-age=60` |

`version` is the content revision (bumped on publish). `definition` is always a v2 graph
(`FunnelDefinitionV2Schema`, `packages/shared/src/funnel-graph.ts`): a stored v1 list is converted
with `toV2()` first. `?version=N` returns that published version (`FunnelVersion`, immutable) with
`Cache-Control: public, max-age=31536000, immutable`; the web app asks for it when a visitor's
session started on an older version. A draft or unknown slug, or an unknown version, answers
`404 NOT_FOUND` with `Cache-Control: no-store`; a slug that isn't URL-safe answers `400`. A stored
definition that fails the schema answers `500` (logged with its slug) instead of reaching visitors.
A definition may hold block screens and a `theme` ([`funnel-blocks.md`](./funnel-blocks.md)); the
API serves them like any other, and the web app treats such a funnel as not found (`/f/<slug>`
answers 404; `main` falls back to the bundled funnel) until block funnels are served to
`apps/funnel-blocks`.

When the screens use uploaded media, `funnel` also carries `assets`: `{ "<assetId>": { kind,
width, height } }` (the size the editor measured, `null` when unknown), so screens reserve the
space before the file loads. A funnel without uploads answers exactly as above, and the web app
reads a response without `assets` as none.

## Funnel media (public)

| Method | Path             | Auth | Description                                                                                       |
| ------ | ---------------- | ---- | ------------------------------------------------------------------------------------------------- |
| GET    | `/v1/assets/:id` | —    | `302` to a pre-signed S3 GET of an uploaded image or video (valid 1 hour), `private, max-age=240` |

What `<img>` and `<video>` on a funnel screen point at (issue #72). The redirect is cached for 4
minutes, well inside the link's life; the response has `Cross-Origin-Resource-Policy:
cross-origin` so the web app's pages can embed it. An unknown asset, or one still uploading,
answers `404` with `no-store`; an id that isn't one, `400`.

## Admin sign-in

The admin app (`apps/admin`) has its own login, without Clerk: an email on `ADMIN_EMAILS` and one
shared password, stored only as an scrypt hash (`ADMIN_PASSWORD_HASH`). The admin app's server
keeps the token in an httpOnly cookie and sends it as `Authorization: Admin <token>`; the browser
never sees it.

Only the admin app's server signs in: it sends `X-Admin-App-Secret: <ADMIN_APP_SECRET>` and the
visitor's IP as `X-Admin-Client-Ip`. The secret is checked first (constant time, before the body is
parsed); without it the answer is the same `401` as a wrong password and no rate-limit counter
moves, so calling the API directly can't use up the limits and lock the admins out.

| Method | Path                | Auth  | Description                                                                                                     |
| ------ | ------------------- | ----- | --------------------------------------------------------------------------------------------------------------- |
| POST   | `/v1/admin/session` | —     | Body `{ email, password }` (email trimmed and lowercased, password 1–200 chars) → `{ token, email, expiresAt }` |
| GET    | `/v1/admin/session` | admin | `{ email, expiresAt }` of the admin app session. `404` for a Clerk admin (no admin app session)                 |

- **Errors.** Any wrong email or password: `401 UNAUTHENTICATED` "Wrong email or password", the
  same answer for an email that isn't an admin. scrypt runs for unknown emails too, so the timing
  doesn't tell either. Too many tries: `429 RATE_LIMITED` with `Retry-After`, counted in Redis
  before scrypt runs, per 15 minutes: 10 per visitor IP (a missing or invalid
  `X-Admin-Client-Ip` shares one "unknown" bucket), then 5 per email from that IP, then 30 per
  email from all IPs, then 200 overall. One IP that knows an admin's email can lock it only for
  itself; locking the email everywhere takes 6 or more IPs. A try
  blocked at one step doesn't count at the later ones, so a noisy IP can't use up an admin's
  email budget. A correct password counts too.
  Login not configured (`ADMIN_EMAILS`, `ADMIN_PASSWORD_HASH`, `ADMIN_SESSION_SECRET`,
  `ADMIN_APP_SECRET` unset):
  `503 NOT_CONFIGURED`. Responses are `Cache-Control: no-store`.
- **Token.** HMAC-SHA256 (`ADMIN_SESSION_SECRET`) over `{ v, aud: "speakup-admin", sub: email,
iat, exp, pv }`, valid 24 h with no refresh. `pv` is taken from the password hash, so changing
  the password (or the secret) signs every admin out. Nothing is stored: the email is checked
  against `ADMIN_EMAILS` on every request, so removing an email locks that admin out once the API
  runs with the new list (a restart or redeploy).
- The password, the token, the email, the app secret and the IP are never logged.

## Funnel admin

Admins only: an admin app session (`Authorization: Admin <token>`, see above; the funnel editor
in `apps/admin` calls these through its server) or a Clerk token whose user id is in
`ADMIN_CLERK_USER_IDS` (kept for direct API calls; no page uses it). Missing, invalid or
expired credentials → `401`; a Clerk user who isn't an admin → `403 FORBIDDEN`. Both are checked
before the body is read. Responses are `Cache-Control: no-store`.

| Method | Path                                   | Auth  | Description                                                                                                                                                                                                                                                                                                                                                                                                  |
| ------ | -------------------------------------- | ----- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| GET    | `/v1/admin/funnels`                    | admin | Every funnel, drafts included: `{ "funnels": [{ slug, name, status, version, updatedAt, hasDraft, sessions30d }] }`                                                                                                                                                                                                                                                                                          |
| POST   | `/v1/admin/funnels`                    | admin | Body `{ slug, name }` → `201 { "funnel": … }`: a new draft with no screens (an empty graph), version 1                                                                                                                                                                                                                                                                                                       |
| PATCH  | `/v1/admin/funnels/:slug/status`       | admin | Body `{ "status": "live" \| "draft" }` → `{ "funnel": … }`                                                                                                                                                                                                                                                                                                                                                   |
| POST   | `/v1/admin/funnels/:slug/duplicate`    | admin | Body `{ slug, name }` → `201 { "funnel": … }`: a draft copy of the published screens (none if never published)                                                                                                                                                                                                                                                                                               |
| GET    | `/v1/admin/funnels/:slug`              | admin | The editor's view: `{ "funnel": …, "definition": …, "draft": … \| null, "draftInvalid" }`                                                                                                                                                                                                                                                                                                                    |
| PUT    | `/v1/admin/funnels/:slug/draft`        | admin | Body `{ "definition": …, "expectedUpdatedAt" }` → the editor's view. Saves unpublished changes; visitors don't see them                                                                                                                                                                                                                                                                                      |
| DELETE | `/v1/admin/funnels/:slug/draft`        | admin | `?expectedUpdatedAt=…`. Drops the unpublished changes → the editor's view                                                                                                                                                                                                                                                                                                                                    |
| POST   | `/v1/admin/funnels/:slug/publish`      | admin | Body `{ "expectedUpdatedAt" }`. The draft becomes `definition`, `version` + 1, the draft is cleared → the editor's view                                                                                                                                                                                                                                                                                      |
| GET    | `/v1/admin/funnels/:slug/versions`     | admin | Version history, newest first: `{ "versions": [{ version, createdAt, screens, current }] }`                                                                                                                                                                                                                                                                                                                  |
| POST   | `/v1/admin/funnels/:slug/rollback`     | admin | Body `{ version, expectedUpdatedAt }`. Publishes that version's definition again as a new version → the editor's view                                                                                                                                                                                                                                                                                        |
| PUT    | `/v1/admin/funnels/:slug/presence`     | admin | Heartbeat: "I have this funnel open in the editor". Body `{}` → `204`                                                                                                                                                                                                                                                                                                                                        |
| DELETE | `/v1/admin/funnels/:slug/presence`     | admin | Leave: removes only the caller's entry → `204` (again `204` if there is none)                                                                                                                                                                                                                                                                                                                                |
| GET    | `/v1/admin/funnels/:slug/insights`     | admin | `?days=7\|30\|90` (30 by default). The editor's Insights overlay, counted from the wires sessions walked (see below)                                                                                                                                                                                                                                                                                         |
| GET    | `/v1/admin/funnel-presence`            | admin | Who is editing what: `{ "funnels": [{ slug, editors: [{ name, isYou }] }] }`, only funnels with at least one editor                                                                                                                                                                                                                                                                                          |
| GET    | `/v1/admin/screens`                    | admin | Screen library: every screen of every funnel's current graph (draft, else published; screens only, no unions, routers or splits), starred first: `{ "screens": [{ funnel: { slug, name }, nodeId, node, starred, label?, theme? }] }`; `label` is the screen's name, else a block screen's first heading; `theme` is its funnel's theme, when it has one. Nothing starred before the stars migration has run |
| PUT    | `/v1/admin/screens/:slug/:nodeId/star` | admin | Stars a screen for the team → `204` (again `204` if starred). `404` for an unknown funnel or screen, `400` for a malformed id, `503 NOT_CONFIGURED` before the stars migration                                                                                                                                                                                                                               |
| DELETE | `/v1/admin/screens/:slug/:nodeId/star` | admin | Unstars it → `204` (also for a screen that's gone). `404` for an unknown funnel                                                                                                                                                                                                                                                                                                                              |
| GET    | `/v1/admin/plans`                      | admin | The plan catalog, archived last: `{ "plans": [{ id, name, label, priceId, discountId, billing, trial, showOnPricing, pricingOrder, archived }] }`                                                                                                                                                                                                                                                            |
| POST   | `/v1/admin/plans`                      | admin | Body `{ name, label, priceId, discountId, showOnPricing, pricingOrder }` → `201 { "plan": … }`. `400` when Paddle has no active recurring price (or usable discount) with that id; `409` if a plan already sells the price                                                                                                                                                                                   |
| PATCH  | `/v1/admin/plans/:id`                  | admin | Any of `{ name, label, discountId, showOnPricing, pricingOrder }` (never the price) → `{ "plan": … }`; `404` unknown plan                                                                                                                                                                                                                                                                                    |
| POST   | `/v1/admin/plans/:id/archive`          | admin | Body `{ "archived" }` → `{ "plan": … }`. `409` while a funnel's draft or published paywall offers the plan                                                                                                                                                                                                                                                                                                   |
| GET    | `/v1/admin/assets`                     | admin | Uploaded media that's ready, newest first (at most 200), `?kind=image\|video` for one kind: `{ "assets": [{ id, kind, contentType, name, sizeBytes, width, height, status, createdAt }] }`                                                                                                                                                                                                                   |
| POST   | `/v1/admin/assets`                     | admin | Body `{ name, contentType, sizeBytes, width?, height? }` → `201 { "asset": … (pending), "upload": { url, fields, maxBytes, expiresAt } }`: a pre-signed POST for exactly `sizeBytes`. 30 per admin per minute                                                                                                                                                                                                |
| POST   | `/v1/admin/assets/:id/complete`        | admin | After the browser's upload → `{ "asset": … (ready) }`. `409 UPLOAD_MISSING` while the file isn't in S3 at the declared size; called again once ready, the same answer                                                                                                                                                                                                                                        |

Media types: `image/png`, `image/jpeg`, `image/webp` up to 5 MB; `video/mp4`, `video/webm` up to
50 MB (`400` otherwise). The key is random under `funnel-assets/`, never the file name; a file
never completed is deleted by the bucket after a day. Before the `FunnelAsset` migration has run
the media routes answer `503 NOT_CONFIGURED`.

`sessions30d` is `{ started, signedUp }`: funnel sessions started in the last 30 days, and how many
of those were claimed by a sign-up. Changing the status doesn't bump `version`.

The insights (`FunnelInsightsResponseSchema`) are
`{ days, since, sessions, nodes: { [nodeId]: { sessions } }, edges: [{ from, exit, to, sessions }], splits: { [splitNodeId]: { [branchId]: { visitors, signups, purchases } } } }`,
every count distinct sessions that walked a wire in the range (`FunnelHop`): `sessions` walked any,
`nodes` reached that node, `edges` took that wire (the start wire has `from` and `exit` null).
`splits` lists every split of the funnel's published graph and draft: per branch the sessions that
went down it, how many signed up (the session was claimed) and how many bought (that account has a
Pro subscription, whatever its status). There's no revenue: the API stores no amounts (Paddle
has them). A purchase is counted only for a **Pro** subscription (the only paid plan), and an
account counts once however many subscriptions it has. Hops outlive their session: the 7-day
cleanup of unclaimed sessions sets their `sessionId` to NULL and keeps `visitId`, so every range
counts every visitor, and a visitor whose session is gone counts as not signed up. `503 NOT_CONFIGURED` until
the migration that adds `FunnelHop` has run; `404` for an unknown funnel.
`409 WRONG_STATE` when:

- taking `main` offline (it's the default funnel);
- taking live a funnel that was never published ("Publish this funnel's screens before taking it
  live."), whose published screens have no sign-up screen ("This funnel has no sign-up screen.")
  or a path without one ("Some paths of this funnel don't reach a sign-up screen."), or whose
  stored definition fails the schema;
- duplicating a funnel whose stored definition fails the schema. A never-published funnel
  duplicates fine: `201` with an empty copy;
- creating or duplicating to a slug that's already used.

The editor's view sends `definition` and `draft` as v2 graphs (`{ version: 2, start, nodes,
edges }`, SPEC §15.3); rows stored as v1 lists before graphs are converted with `toV2()` on
read. Everything the API writes is a graph: a saved draft, a published version, a rollback, a
new funnel and a copy. Either may have no screens: a new funnel starts as an empty graph
(`{ version: 2, start: "", nodes: {}, edges: [] }`), and an empty draft saves like any other.
Clients should still accept a v1 list there (an API deployed before graphs sends them).

A draft must pass `EditableFunnelDefinitionSchema` (`packages/shared/src/funnel-screens.ts`): a
v2 graph that passes the graph rules, so screens can't be put in an order that breaks for
visitors on any path (a recording before sign-up and before results, sign-up before the
paywall, which has no exits), or a v1 list with the same order rules plus the paywall last. A
list is stored as the graph it plays as. A draft that fails is `400 VALIDATION_ERROR` with the
problem. A draft may lack screens that publishing needs, so work in progress can always be saved.

Publishing re-checks the stored draft with `PublishableFunnelDefinitionSchema` before writing
anything, and answers `409 WRONG_STATE` (nothing changes) when there is no draft, when it has no
screens ("Add at least one screen before publishing."), when it has no sign-up screen ("Add a
sign-up screen before publishing."; without one nobody gets an account), when some path from the
start never reaches one ("Some paths don't reach a sign-up screen. Add one to every path before
publishing."), when a screen uses uploaded media that doesn't exist or isn't ready ("A screen
uses an uploaded image or video that isn't available. Pick it again.") or of the wrong kind for
its slot (a video as an image), or when it no longer passes the rules ("The saved changes are
invalid"). A path
without a paywall publishes: it ends at `/install`, then the app on the free plan. Each publish inserts an immutable
`FunnelVersion` row in the same transaction. So do create and duplicate when the new funnel has
screens (version 1), and taking a funnel live writes the row for its version if it is missing.

Rollback never rewrites history: version N's definition is published again as version
`current + 1` (a new row), and the draft, if any, is kept. It answers `404` for an unknown
version and `409 WRONG_STATE` when that version no longer passes today's rules ("Version N is no
longer valid."), has no sign-up screen ("Version N has no sign-up screen.") or has a path
without one ("Version N has paths that don't reach a sign-up screen."), and when its uploaded
media isn't available (same check as publishing). A version stored as a v1
list is published again as its graph. It carries
`expectedUpdatedAt` like every editor write. There is no UI for history or rollback yet.

Every editor write carries `expectedUpdatedAt`, the funnel's `updatedAt` as the admin loaded it.
The write only happens if it still matches; otherwise `409` ("changed somewhere else"). So a
draft another admin saved meanwhile is never overwritten, discarded or published unseen, and two
publishes at once bump the version once. A stored draft that today's schema rejects is returned as
`draft: null, draftInvalid: true`, so the editor can still discard or replace it. The public route serves anything that
parses as a stored definition and then as a v2 graph, without the editor's publish checks, so
those stricter checks never take a live funnel down.

**Presence.** The editor sends a heartbeat when it opens and every 30 s
(`FUNNEL_PRESENCE_HEARTBEAT_MS`). An entry is listed for 75 s after its last heartbeat
(`FUNNEL_PRESENCE_TTL_MS`, enough for a throttled background tab); older ones are left out of the
list and deleted by the next heartbeat. The name is set on the server, never by the client, so the
heartbeat body must be empty (`400` otherwise): for a Clerk admin it comes from Clerk (first name,
else username, else "An admin"); for an admin app session it's the email's local part
(`mira.k@example.com` → `mira.k`), never the whole email. It's stored without control or format characters (bidi overrides and isolates,
zero-width spaces, word joiners, BOMs), except ZWNJ and ZWJ, which Persian and Indic names and emoji
sequences need; then it's trimmed and capped at 80 characters, and a name with nothing visible left
is "An admin". The response never contains Clerk user ids or emails: `isYou` marks the caller's own entry, which
means another tab or device of theirs. When the page is closed, the editor sends the leave as a
`fetch` with `keepalive: true` and the last bearer token (a beacon can't carry `Authorization`);
if it's lost, the entry simply expires. On unmount, the editor sends the leave only after its heartbeats
in flight have landed, and an editor mounted again on the same funnel holds its first heartbeat
until that leave has landed, so neither request can undo the other. A heartbeat never writes the funnel, so it doesn't change
`updatedAt` or cause a `409` on the next save. An unknown slug is `404` for both the heartbeat and
the leave, like every other funnel route. Until the presence migration has run, the list answers
`{ "funnels": [] }` and the heartbeat and leave answer `503 NOT_CONFIGURED`.

## Funnel (anonymous)

| Method | Path                             | Auth  | Description                                                                                                                            |
| ------ | -------------------------------- | ----- | -------------------------------------------------------------------------------------------------------------------------------------- |
| POST   | `/v1/funnel/sessions`            | —     | Start a session; optional body (see below) → `201 { "token": "…", "splits": { … } }` (token returned once; only its hash is stored)    |
| PATCH  | `/v1/funnel/sessions/current`    | guest | Save answers (merged), the current step and the wires walked → `200 { "splits": { … } }`; checked against the session's funnel version |
| GET    | `/v1/funnel/exercise`            | guest | The speaking check for the session's goal app field (`check-<goal>`, else `check-general`; max 45 s)                                   |
| POST   | `/v1/funnel/attempts`            | guest | Create the baseline attempt; body `{ mimeType, turnstileToken }`                                                                       |
| POST   | `/v1/funnel/attempts/:id/submit` | guest | Same as the signed-in submit                                                                                                           |
| GET    | `/v1/funnel/attempts/:id`        | guest | Progress only: `{ "attempt": { id, status, stage } }` — never the result                                                               |
| POST   | `/v1/funnel/claim`               | user  | Body `{ "guestToken": "…" }`; attaches the session and its attempt to the account → `{ "attemptId": "…" \| null }`                     |

`POST /v1/funnel/sessions` takes an optional body (`CreateFunnelSessionBodySchema`):
`{ "funnel": { slug, version }, "attribution": { utmSource, utmMedium, utmCampaign, utmContent, utmTerm, referrerHost } }`,
every part optional; no body at all is fine too (older web builds). `funnel.version` is the revision
the guest was shown. The session links to the funnel only if the slug is a **live** funnel; an
unknown or draft slug still gets a session, without the link. A linked session is pinned to the
version shown (`FunnelSession.funnelVersion`), or to the live version when the one shown was never
published, and plays that version for good. Attribution is first-touch and
best-effort: control characters are stripped from UTM values, and a field that is still invalid
(empty, over 200 characters, a `referrerHost` that is not a plain hostname) is dropped, never a
`400` — it comes from the landing URL, and rejecting it would block that visitor's session on every
retry. Unknown keys (in the body or in `attribution`) and a bad `funnel` are still `400`. UTM values
are stored but never logged.

`splits` is the branch drawn for each A/B split node of the version the session plays
(`{ [splitNodeId]: branchId }`, `{}` for a version without splits). The API draws them when it
creates the session (weighted by the branches' shares, with `crypto.randomInt`) and stores them in
`FunnelSession.splits`, so a visitor keeps their branch and can't pick one. The web app follows
them; without them (an API older than splits, which sends none) every split takes its first branch.

`PATCH /v1/funnel/sessions/current` takes `{ answers: { [questionKey]: value }, currentStep?, hops? }`.
Keys are the funnel's own question keys (`question.key` in the definition), so the body only checks
their shape (`FunnelSessionAnswersSchema`). The API then checks each answer against the
**session's version**: the key must be one of its questions and the value one of that question's
option values (a list of them for a multiple choice, a whole number 1–5 for a slider, a string of
1–64 characters for a block screen's text question). When separate branches ask the same key, an
answer to any of those screens counts. Answers
that fail are dropped, never stored, and the request still answers `204` (only the number dropped
is logged): the web app sends all its answers on every save, so one answer from another version
must not block the rest. A session not linked to a funnel (older web builds, unknown slugs) is
checked against the bundled default funnel, i.e. the 10 app fields with their
values. On claim, only answers whose question saves to an app field (`savesTo`) are copied into
`User.onboarding`, mapped to the app's values (`toAppAnswers`); everything else stays on the
session as funnel data. The speaking check uses the same mapping for the goal.

`hops` (optional, at most 20; older web builds send none) are the wires of the funnel graph the
visitor walked since the last save: `[{ from, exit, to }]`, the start as `from` and `exit` null,
including wires through routers, splits and unions. The API keeps those that are wires of the
session's version (others are dropped and counted in the log) and stores each once per session
(`FunnelHop`); a failed insert is logged and the request still succeeds. A session not linked to a
funnel stores none. They feed the funnel insights below.

The PATCH answers `200 { "splits": { … } }`: the session's draws, with any split of its version
that had none (a draw that couldn't be stored at the start) drawn now and stored. It used to
answer `204` with no body; the web app reads both.

`POST /v1/funnel/attempts` checks: session not yet claimed (`409`), Turnstile (`403 BOT_CHECK_FAILED`),
one baseline per session (`409 WRONG_STATE`; a re-take before submit replaces the unsubmitted one),
per-IP daily limit (`429 RATE_LIMITED`). The claim is idempotent for the same user and returns
`409 WRONG_STATE` if the session belongs to another account.

## Billing

| Method | Path                   | Auth             | Description                                                                                                                                                                                                                                                                                              |
| ------ | ---------------------- | ---------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| GET    | `/v1/billing/plans`    | —                | The /pricing plans, in order: `{ "plans": [{ id, name, label, priceId, discountId }] }` (the env price as `pro_monthly` while no plan is on /pricing). `?ids=a,b` (1–4): a paywall's plans instead, in that order, without unknown or archived ones                                                      |
| POST   | `/v1/billing/checkout` | user             | Body `{ "planId" }` (or the legacy `{ "plan": "pro_monthly" }`, which buys the first /pricing plan) → `{ priceId, discountId, customData: { userId }, customerEmail }` for Paddle.js. `404` for a plan not on /pricing nor offered by a paywall of a funnel the buyer came through; `409` if already Pro |
| POST   | `/v1/billing/portal`   | user             | `{ "url": "…" }` — one-time link to Paddle's customer portal. `404` without a subscription                                                                                                                                                                                                               |
| POST   | `/v1/webhooks/paddle`  | Paddle signature | Subscription events (`subscription.created/activated/updated/canceled/past_due/paused`); other events are recorded and ignored. `200 { "received": true }` once handled, including duplicates; a processing error answers `500`, so Paddle retries                                                       |

All billing endpoints answer `503 NOT_CONFIGURED` when the server has no Paddle keys; the admin
plan routes also do before the plan catalog's migration has run. Publishing a funnel (or rolling
back to a version) whose paywall offers a plan that isn't on sale answers `409 WRONG_STATE`.

## Conventions

- JSON in and out; bodies over 100 KB are rejected.
- IDs are opaque strings. Timestamps are ISO 8601 UTC.
- CORS allows only the configured web origins.
- Request ids: clients may send their own `x-request-id`; otherwise the API generates one. It
  appears in every log line for the request and in error bodies (`error.requestId`).
