# @speakup/admin

SpeakUp's admin app (Next.js App Router, port 3400): its own login and the plans page (`/plans`,
Stripe prices from the API only, no Paddle). The funnel
editor moves here from `apps/web` in phase 3b. No Clerk: admins sign in with an email on the API's
`ADMIN_EMAILS` list and the shared admin password (checked by the API, `POST /v1/admin/session`).

```bash
cp apps/admin/.env.example apps/admin/.env.local   # API_URL, ADMIN_APP_SECRET
pnpm --filter @speakup/admin dev                   # http://localhost:3400
```

## How it talks to the API

The browser only ever calls this app; this app's server calls the API.

- `POST /api/session` (app/api/session/route.ts) sends the email and password to the API, with
  `X-Admin-App-Secret` (`ADMIN_APP_SECRET`: the API refuses sign-ins without it, so only this
  server can spend the admins' tries) and the visitor's IP as `X-Admin-Client-Ip` (the first
  `X-Forwarded-For` entry, else `X-Real-IP`, only if it is an IP) for the API's per-IP limit. It
  keeps the 24 h admin token in an httpOnly cookie (`__Host-speakup_admin` in production,
  `speakup_admin` on localhost; SameSite=Lax, Secure in production; CSRF is blocked by the same-origin checks below). The page gets back the
  email and expiry, never the token. `DELETE /api/session` clears the cookie.
- `/api/admin/<path>` (app/api/admin/[...path]/route.ts) forwards to `${API_URL}/v1/admin/<path>`
  with `Authorization: Admin <token>`. Path segments must be plain URL-safe text (no `..`, nothing
  encoded); only the body's Content-Type is passed on, never the browser's cookies or headers;
  POST/PUT/PATCH/DELETE need a same-origin Origin; bodies over 100 KB get 413; answers are never
  cached; a 401 from the API clears the cookie.
- `GET /api/billing-plans?ids=…` (app/api/billing-plans/route.ts) reads the public
  `/v1/billing/plans` for the plans page's Stripe prices (the API's CORS doesn't list this app).
- `proxy.ts` sends visitors without the cookie to `/login?next=…` (a local path only) and `/` to
  `/plans`. It only checks the cookie is there; the API checks the token on every call.

## Code

- `lib/api.ts`: the typed client (base `/api/admin`), bodies and answers checked with the shared
  Zod schemas. `lib/query-provider.tsx` sends the admin to sign in again on any 401.
- `components/`: `icons`, `mascot`, `dialog`, `back-link` copied from `apps/web`;
  `app/globals.css` carries the same Glow tokens and component classes (docs/design-system.md).
- Tests: `pnpm --filter @speakup/admin test` (route handlers in Node, components in jsdom).
