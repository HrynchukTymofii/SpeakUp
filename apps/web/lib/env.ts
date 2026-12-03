import { z } from "zod";

/**
 * Public (browser-visible) config. Next replaces `process.env.NEXT_PUBLIC_X` with the literal
 * value at build time, which only works for *direct* property access — so each var is listed
 * explicitly below rather than passing `process.env` as a whole.
 * Never put secrets here: anything NEXT_PUBLIC_ ships to every visitor.
 */
const emptyAsUndefined = (value: unknown) => (value === "" ? undefined : value);

/** Cloudflare's documented Turnstile test site key: always passes. Dev only (pairs with the test secret). */
export const TURNSTILE_TEST_SITE_KEY = "1x00000000000000000000AA";

/** An origin only ("https://app.example.com"), no path: links on that host are built from it. */
const optionalOrigin = z.preprocess(
  emptyAsUndefined,
  z
    .url()
    .refine((value) => new URL(value).origin === value.replace(/\/$/, ""), {
      message: "must be an origin like https://app.example.com (no path)",
    })
    .optional(),
);

export const PublicEnvSchema = z
  .object({
    NEXT_PUBLIC_API_URL: z.url(),
    // (M5.5) Bot check on the anonymous funnel recording.
    NEXT_PUBLIC_TURNSTILE_SITE_KEY: z.preprocess(
      emptyAsUndefined,
      z.string().default(TURNSTILE_TEST_SITE_KEY),
    ),
    // (M5.5) The funnel's mini-lesson video: a full URL (the public S3 media bucket, CDK stack
    // output `MediaBaseUrl` + file name) or a path under apps/web/public. Videos are not bundled.
    // Empty → the step shows a "Video coming soon" placeholder instead of a broken player.
    NEXT_PUBLIC_FUNNEL_LESSON_VIDEO_URL: z.preprocess(
      emptyAsUndefined,
      z.union([z.url(), z.string().regex(/^\/[^/]/)]).optional(),
    ),
    // (M6) Paddle.js client-side token (public by design) + environment. Empty token = checkout hidden.
    // Who sells: "stripe" (replaces Paddle, #92: a hosted checkout page, no client token) or
    // "paddle" (its overlay, with the client token below). Must match the API's keys.
    NEXT_PUBLIC_BILLING_PROVIDER: z.preprocess(
      emptyAsUndefined,
      z.enum(["stripe", "paddle"]).default("paddle"),
    ),
    NEXT_PUBLIC_PADDLE_CLIENT_TOKEN: z.preprocess(emptyAsUndefined, z.string().optional()),
    NEXT_PUBLIC_PADDLE_ENV: z.preprocess(
      emptyAsUndefined,
      z.enum(["sandbox", "production"]).default("sandbox"),
    ),
    // Product analytics (funnel/analytics.ts, docs/analytics.md). Amplitude's browser API key is
    // public by design. Empty = analytics off (local dev, previews).
    NEXT_PUBLIC_AMPLITUDE_API_KEY: z.preprocess(emptyAsUndefined, z.string().optional()),
    // Error tracking (lib/error-tracking.ts). A Sentry DSN is public by design (it only allows
    // sending events). Empty = error tracking off (local dev).
    NEXT_PUBLIC_SENTRY_DSN: z.preprocess(emptyAsUndefined, z.url().optional()),
    // Domain split (see lib/hosts.ts): the marketing site and the product app. Set both or neither;
    // unset (local dev, previews) = one host serves every page.
    NEXT_PUBLIC_SITE_URL: optionalOrigin,
    NEXT_PUBLIC_APP_URL: optionalOrigin,
  })
  .refine((env) => Boolean(env.NEXT_PUBLIC_SITE_URL) === Boolean(env.NEXT_PUBLIC_APP_URL), {
    message: "set both NEXT_PUBLIC_SITE_URL and NEXT_PUBLIC_APP_URL, or neither",
    path: ["NEXT_PUBLIC_APP_URL"],
  });

export const publicEnv = PublicEnvSchema.parse({
  NEXT_PUBLIC_API_URL: process.env.NEXT_PUBLIC_API_URL,
  NEXT_PUBLIC_TURNSTILE_SITE_KEY: process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY,
  NEXT_PUBLIC_FUNNEL_LESSON_VIDEO_URL: process.env.NEXT_PUBLIC_FUNNEL_LESSON_VIDEO_URL,
  NEXT_PUBLIC_BILLING_PROVIDER: process.env.NEXT_PUBLIC_BILLING_PROVIDER,
  NEXT_PUBLIC_PADDLE_CLIENT_TOKEN: process.env.NEXT_PUBLIC_PADDLE_CLIENT_TOKEN,
  NEXT_PUBLIC_PADDLE_ENV: process.env.NEXT_PUBLIC_PADDLE_ENV,
  NEXT_PUBLIC_AMPLITUDE_API_KEY: process.env.NEXT_PUBLIC_AMPLITUDE_API_KEY,
  NEXT_PUBLIC_SENTRY_DSN: process.env.NEXT_PUBLIC_SENTRY_DSN,
  NEXT_PUBLIC_SITE_URL: process.env.NEXT_PUBLIC_SITE_URL,
  NEXT_PUBLIC_APP_URL: process.env.NEXT_PUBLIC_APP_URL,
});

/** Hosts where plain http is fine: a developer's own machine. */
const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);

/**
 * Server-only config, read by proxy.ts at request time. Not NEXT_PUBLIC_, so it never reaches
 * the browser bundle (there `serverEnv` is just empty).
 */
export const ServerEnvSchema = z.object({
  // The admin app's origin (apps/admin, e.g. https://admin.speakup.fibipals.com). Web sends
  // every /admin/<rest> there as /<rest> (lib/hosts.ts). Unset = /admin answers 404.
  // https only, except http on localhost for local dev: it is a redirect target, so a plain-http
  // admin host would hand the admin's login to the network.
  ADMIN_APP_URL: z.preprocess(
    emptyAsUndefined,
    z
      .url()
      .refine((value) => new URL(value).origin === value.replace(/\/$/, ""), {
        message: "must be an origin like https://admin.example.com (no path)",
      })
      .refine(
        (value) => {
          const url = new URL(value);
          return (
            url.protocol === "https:" || (url.protocol === "http:" && LOCAL_HOSTS.has(url.hostname))
          );
        },
        { message: "must use https (http only for localhost)" },
      )
      .optional(),
  ),
});

export const serverEnv = ServerEnvSchema.parse({
  ADMIN_APP_URL: process.env.ADMIN_APP_URL,
});
