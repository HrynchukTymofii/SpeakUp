# 0011. The admin app signs in without Clerk: email allowlist, shared password, token on the server

- **Status:** Accepted
- **Date:** 2026-12-02

## Context

The funnel editor and the plans page were pages of the web app, open to the Clerk user ids in
`ADMIN_CLERK_USER_IDS`. The builder is meant for a growth partner who builds funnels with no
developer (#62, #136), so admins get their own app (`apps/admin`, `admin.speakup.fibipals.com`).
Giving every admin a Clerk account in the product mixes staff with customers (the same user
table, plans and funnel sessions), and the admin app would have to load Clerk only for sign-in.
There are one to three admins, and they change rarely.

## Decision

- **Who:** an email on `ADMIN_EMAILS` plus one shared password. The API stores only the
  password's scrypt hash (`ADMIN_PASSWORD_HASH`, made by
  `pnpm --filter @speakup/api admin:hash-password`; N=2^15, r=8, p=1, 16-byte salt) and compares
  keys with `timingSafeEqual`. All four `ADMIN_*` values are set together or not at all
  (none = admin sign-in answers `503`); production reads them from the `speakup/app` secret.
- **Sign-in** (`POST /v1/admin/session`) is for the admin app's server only: it sends
  `X-Admin-App-Secret` (`ADMIN_APP_SECRET`, 32+ chars, also set in the admin Vercel project) and
  the visitor's IP (`X-Admin-Client-Ip`). The API checks the secret first, in constant time and
  before reading the body; without it the answer is the same `401` as a wrong password and no
  counter moves. Then rate limits are counted in Redis before scrypt runs, per 15 minutes:
  10 tries per visitor IP, 5 per email from one IP, 30 per email from all IPs and 200 overall
  (keys are SHA-256 hashes), then `429`.
  A try blocked at one limit isn't counted at the next. Every try counts, a correct one too.
  Unknown emails still run scrypt, and every failure is the same `401 Wrong email or password`.
- **Session:** a stateless token, `<base64url payload>.<HMAC-SHA256>` signed with
  `ADMIN_SESSION_SECRET` (32+ chars) and checked in constant time. It lasts 24 h with no sliding
  refresh and carries a fingerprint of the password hash, so a new password ends every session.
  The API checks the email against `ADMIN_EMAILS` on every request
  (`Authorization: Admin <token>`).
- **The browser never holds the token.** The admin app's server signs in for the browser and
  keeps the token in a cookie: httpOnly, SameSite=Lax (so a link into the app from an email or chat opens it signed in; CSRF is covered by the Origin checks below), Path=/, no Domain, max-age = the
  token's expiry, and in production `__Host-speakup_admin` with Secure. The browser calls only
  the admin app (`/api/session`, `/api/admin/*`); its server calls the API. The proxy forwards
  only plain path segments under `/v1/admin/`, passes on no browser cookies or headers but the
  body's Content-Type, refuses bodies over 100 KB, and needs a same-origin `Origin` (and
  `Sec-Fetch-Site: same-origin` when the browser sends it) for sign-in, sign-out and every
  change (CSRF). A `401` from the API clears the cookie.
- **Clerk admin access stays** (owner's decision, #145): `requireAdmin` also accepts a Clerk
  Bearer token for a user id in `ADMIN_CLERK_USER_IDS`, so the web app's `/admin` pages keep
  working.

## Consequences

- No new tables and no Clerk in the admin app. Adding or removing an admin is one edit of
  `speakup/app` and an API restart (`docs/runbook.md`, "Admin access").
- Sessions can't be listed or ended one by one. Signing out only clears the cookie on that
  browser; the token itself stays valid until it expires. To cut sessions, remove the email,
  change the password or rotate `ADMIN_SESSION_SECRET`, then restart the API: running tasks keep
  the old values until then.
- One shared password: no per-person audit of who signed in beyond the email they typed, and a
  leaked password works for any listed email until it is changed. The rate limits bound guessing.
  Because only the admin app's server can spend tries, someone calling the API directly can't
  lock admins out. Through the admin app (its Origin check stops browsers, not scripts) an
  attacker can still cause lockouts, and they last as long as the tries keep coming, since each
  window is 15 minutes: one IP locks only itself (10 tries) and, for one email, only that email
  from that IP (5 tries); locking an email for everyone takes 6 or more IPs at 5 tries each to
  reach its cap of 30; holding the 200 overall backstop, which locks everyone, takes about
  20 IPs at 10 each. If that happens, the mitigation is a Vercel firewall rule on the admin app's
  `/api/session` (rate limit or block the offending IPs or countries), which stops the tries
  before they reach the API (`docs/runbook.md`). A leaked
  `ADMIN_APP_SECRET` alone opens nothing (the password is still needed) but brings back that
  lockout risk until it is rotated in both places (`docs/runbook.md`, "Admin access").
- The editor uploads funnel media from the browser straight to the recordings bucket, so the
  admin app's origin is in that bucket's CORS (`speakup:adminOrigin`), ready for the editor in
  the admin app. The API's CORS doesn't list it: only the admin app's server calls the API.
- Revisit with per-admin passwords or SSO once there are more admins or they need different
  rights, and with a sessions table if one session must be revoked alone.
