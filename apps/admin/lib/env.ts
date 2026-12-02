import { z } from "zod";

/**
 * Server-only config. API_URL is where this app's server calls the API (login, the admin proxy);
 * it is never sent to the browser, which only ever talks to this app (/api/session,
 * /api/admin/*). Read lazily on the first request, so `next build` needs no API to exist.
 */
/** Hosts a production build may reach over plain http: the same machine only. */
const LOOPBACK_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);

const ServerEnvSchema = z
  .object({
    NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
    API_URL: z
      .url({ protocol: /^https?$/ })
      .refine((value) => {
        const url = new URL(value);
        return !url.username && !url.password && url.pathname === "/" && !url.search && !url.hash;
      }, "must be an origin like https://api.example.com (no path, query or credentials)")
      .transform((value) => new URL(value).origin),
    // The API's ADMIN_APP_SECRET: sent with every sign-in so the API knows it comes from this app's
    // server (it refuses sign-ins without it before counting any try). Never sent to the browser.
    ADMIN_APP_SECRET: z.string().min(32, "must be the API's ADMIN_APP_SECRET (32+ characters)"),
  })
  .superRefine((env, ctx) => {
    // In production the admin token and the app secret go to the API on every call: never over
    // plain http, except to an API on the same machine (a local `next start`).
    if (env.NODE_ENV !== "production") return;
    const url = new URL(env.API_URL);
    if (url.protocol !== "https:" && !LOOPBACK_HOSTS.has(url.hostname)) {
      ctx.addIssue({
        code: "custom",
        path: ["API_URL"],
        message: "must be https in production (http only for localhost)",
      });
    }
  });
export type ServerEnv = z.infer<typeof ServerEnvSchema>;

export function parseServerEnv(source: Record<string, string | undefined>): ServerEnv {
  const parsed = ServerEnvSchema.safeParse(source);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`);
    throw new Error(`Invalid admin app env: ${issues.join("; ")}`);
  }
  return parsed.data;
}

let cached: ServerEnv | undefined;

/** The validated server env (parsed once per server process). */
export function serverEnv(): ServerEnv {
  cached ??= parseServerEnv({
    API_URL: process.env.API_URL,
    ADMIN_APP_SECRET: process.env.ADMIN_APP_SECRET,
    NODE_ENV: process.env.NODE_ENV,
  });
  return cached;
}
