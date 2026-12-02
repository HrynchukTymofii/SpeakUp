import { createHash, timingSafeEqual } from "node:crypto";
import { isIP } from "node:net";
import {
  AdminLoginBodySchema,
  AdminLoginResponseSchema,
  AdminSessionResponseSchema,
  ErrorCode,
  type AdminLoginResponse,
  type AdminSessionResponse,
} from "@speakup/shared";
import type { FastifyRequest } from "fastify";
import type { FastifyPluginAsyncZod } from "fastify-type-provider-zod";
import { currentAdmin, type AdminLogin } from "../plugins/admin.js";
import { AppError } from "../plugins/error-handler.js";
import { verifyAdminPassword, type AdminPasswordHash } from "../services/admin-password.js";
import type { RateLimiter } from "../services/rate-limiter.js";

const WINDOW_SEC = 15 * 60;
/** Tries per visitor IP per window: one machine spraying guesses stops here first. */
const PER_IP_LIMIT = 10;
/**
 * Tries per (email, visitor IP) per window: enough for typos, far too few to guess a password.
 * Keyed by the pair so that one IP that knows an admin's email locks it out only for itself.
 */
const PER_EMAIL_AND_IP_LIMIT = 5;
/** Tries per email per window from all IPs together: locking one email takes 6+ IPs. */
const PER_EMAIL_LIMIT = 30;
/** Tries across everyone per window: a backstop for guesses spread over many IPs. */
const GLOBAL_LIMIT = 200;

/** Sent by the admin app's server (ADMIN_APP_SECRET), and the visitor's IP as it saw it. */
const APP_SECRET_HEADER = "x-admin-app-secret";
const CLIENT_IP_HEADER = "x-admin-client-ip";

const sha256 = (value: string) => createHash("sha256").update(value).digest();

const wrongCredentials = () =>
  new AppError(401, ErrorCode.UNAUTHENTICATED, "Wrong email or password");

/** Constant-time: both sides are hashed first, so lengths always match. */
function sameSecret(given: string | string[] | undefined, expected: string): boolean {
  if (typeof given !== "string") return false;
  return timingSafeEqual(sha256(given), sha256(expected));
}

/** The visitor's IP as forwarded by the admin app; anything that isn't an IP is "unknown". */
function clientIpKey(request: FastifyRequest): string {
  const ip = request.headers[CLIENT_IP_HEADER];
  return typeof ip === "string" && isIP(ip) ? sha256(ip).toString("hex") : "unknown";
}

const noStore = { "cache-control": "no-store" };

/**
 * POST /v1/admin/session: the admin app's sign-in (email allowlist + one shared password).
 * Registered outside `requireAdmin`; only the admin app's server may call it.
 *
 * - The admin app's secret (X-Admin-App-Secret) is checked first, in onRequest: without it the
 *   answer is the usual 401 and no counter moves, so someone calling the API directly can't
 *   use up the limits below and lock the admins out.
 * - Then rate limits, before scrypt, so a flood of guesses costs us a Redis INCR each, not 50 ms
 *   of CPU: per visitor IP (X-Admin-Client-Ip, from the admin app), per email and IP, per
 *   email, then a global backstop. A request blocked at one step doesn't count at the later
 *   ones, so one noisy IP can't use up an admin's email budget. Counted per attempt, not per
 *   failure.
 * - scrypt runs for every attempt that gets past the limits, unknown emails included, and every
 *   failure gets the same 401, so neither the answer nor its timing tells which emails are
 *   admins.
 * - The token goes to the admin app's server, which keeps it in an httpOnly cookie.
 */
export const adminLoginRoutes: FastifyPluginAsyncZod<{
  login: (AdminLogin & { passwordHash: AdminPasswordHash; appSecret: string }) | null;
  rateLimiter: RateLimiter;
}> = async (app, { login, rateLimiter }) => {
  app.post(
    "/admin/session",
    {
      schema: { body: AdminLoginBodySchema, response: { 200: AdminLoginResponseSchema } },
      // Before the body is parsed: an outsider learns nothing, not even about the body's shape.
      onRequest: async (request) => {
        if (!login) {
          throw new AppError(
            503,
            ErrorCode.NOT_CONFIGURED,
            "Admin login isn't set up on this server",
          );
        }
        if (!sameSecret(request.headers[APP_SECRET_HEADER], login.appSecret)) {
          request.log.info("admin login refused: not from the admin app");
          throw wrongCredentials();
        }
      },
    },
    async (request, reply): Promise<AdminLoginResponse> => {
      if (!login) throw new Error("unreachable: onRequest answers 503");
      const { email, password } = request.body;

      // IPs and emails are hashed for the counter keys: Redis never holds them. Each step runs
      // only if the one before passed, so a blocked try isn't counted further down the chain.
      const ipKey = clientIpKey(request);
      const emailKey = sha256(email).toString("hex");
      const pairKey = sha256(`${email}
${ipKey}`).toString("hex");
      const allowed =
        (await rateLimiter.hit(`admin-login:ip:${ipKey}`, PER_IP_LIMIT, WINDOW_SEC)) &&
        (await rateLimiter.hit(
          `admin-login:email-ip:${pairKey}`,
          PER_EMAIL_AND_IP_LIMIT,
          WINDOW_SEC,
        )) &&
        (await rateLimiter.hit(`admin-login:email:${emailKey}`, PER_EMAIL_LIMIT, WINDOW_SEC)) &&
        (await rateLimiter.hit("admin-login:all", GLOBAL_LIMIT, WINDOW_SEC));
      if (!allowed) {
        reply.header("retry-after", String(WINDOW_SEC));
        throw new AppError(
          429,
          ErrorCode.RATE_LIMITED,
          "Too many sign-in attempts. Please try again later.",
        );
      }

      const passwordOk = await verifyAdminPassword(password, login.passwordHash);
      if (!passwordOk || !login.emails.has(email)) {
        request.log.info("admin login refused");
        throw wrongCredentials();
      }

      const { token, expiresAt } = login.tokens.sign(email);
      request.log.info("admin login");
      reply.headers(noStore);
      return { token, email, expiresAt: expiresAt.toISOString() };
    },
  );
};

/**
 * GET /v1/admin/session: who is signed in to the admin app, and until when. Inside
 * `requireAdmin`. A Clerk admin has no admin app session: 404.
 */
export const adminSessionRoutes: FastifyPluginAsyncZod = async (app) => {
  app.get(
    "/admin/session",
    { schema: { response: { 200: AdminSessionResponseSchema } } },
    async (request, reply): Promise<AdminSessionResponse> => {
      const { email, expiresAt } = currentAdmin(request);
      if (!email || !expiresAt) {
        throw new AppError(404, ErrorCode.NOT_FOUND, "No admin app session");
      }
      reply.headers(noStore);
      return { email, expiresAt: expiresAt.toISOString() };
    },
  );
};
