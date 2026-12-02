import { createHash } from "node:crypto";
import {
  AdminLoginBodySchema,
  AdminLoginResponseSchema,
  AdminSessionResponseSchema,
  ErrorCode,
  type AdminLoginResponse,
  type AdminSessionResponse,
} from "@speakup/shared";
import type { FastifyPluginAsyncZod } from "fastify-type-provider-zod";
import { currentAdmin, type AdminLogin } from "../plugins/admin.js";
import { AppError } from "../plugins/error-handler.js";
import { verifyAdminPassword, type AdminPasswordHash } from "../services/admin-password.js";
import type { RateLimiter } from "../services/rate-limiter.js";

const WINDOW_SEC = 15 * 60;
/** Tries per email per window: enough for typos, far too few to guess a password. */
const PER_EMAIL_LIMIT = 5;
/** Tries across all emails per window: stops spraying guesses over many addresses. */
const GLOBAL_LIMIT = 50;

const noStore = { "cache-control": "no-store" };

/**
 * POST /v1/admin/session: the admin app's sign-in (email allowlist + one shared password).
 * Public on purpose: it's how an admin gets a token. Registered outside `requireAdmin`.
 *
 * - Rate limits are counted before scrypt, so a flood of guesses costs us a Redis INCR each,
 *   not 50 ms of CPU. Counted per attempt, not per failure: a correct password doesn't reset it.
 * - scrypt runs for every attempt that gets past the limits, unknown emails included, and every
 *   failure gets the same 401, so neither the answer nor its timing tells which emails are
 *   admins.
 * - The token goes to the admin app's server, which keeps it in an httpOnly cookie.
 */
export const adminLoginRoutes: FastifyPluginAsyncZod<{
  login: (AdminLogin & { passwordHash: AdminPasswordHash }) | null;
  rateLimiter: RateLimiter;
}> = async (app, { login, rateLimiter }) => {
  app.post(
    "/admin/session",
    { schema: { body: AdminLoginBodySchema, response: { 200: AdminLoginResponseSchema } } },
    async (request, reply): Promise<AdminLoginResponse> => {
      if (!login) {
        throw new AppError(
          503,
          ErrorCode.NOT_CONFIGURED,
          "Admin login isn't set up on this server",
        );
      }
      const { email, password } = request.body;

      // The email is hashed for the counter key: Redis never holds the address itself.
      const emailKey = createHash("sha256").update(email).digest("hex");
      const allowed =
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
        throw new AppError(401, ErrorCode.UNAUTHENTICATED, "Wrong email or password");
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
