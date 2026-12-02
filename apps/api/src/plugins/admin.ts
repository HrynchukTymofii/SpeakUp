import { ErrorCode } from "@speakup/shared";
import type { FastifyInstance, FastifyRequest } from "fastify";
import type { AdminSessionTokens } from "../services/admin-session.js";
import type { AuthProvider } from "../services/auth-provider.js";
import { AppError } from "./error-handler.js";

/**
 * Who is calling an admin route. `key` names the admin wherever one is stored (presence rows,
 * uploads): the email for an admin app session, the Clerk user id for a Clerk admin.
 */
export interface AdminIdentity {
  key: string;
  /** Admin app sessions only, with the session's end. */
  email?: string;
  expiresAt?: Date;
  /** Clerk admins only. */
  clerkUserId?: string;
}

declare module "fastify" {
  interface FastifyRequest {
    /** Set by requireAdmin. Read it via `currentAdmin(request)`. */
    admin: AdminIdentity | null;
  }
}

/** The admin app's login, when ADMIN_EMAILS, ADMIN_PASSWORD_HASH and ADMIN_SESSION_SECRET are set. */
export interface AdminLogin {
  emails: ReadonlySet<string>;
  tokens: AdminSessionTokens;
}

const unauthenticated = () =>
  new AppError(401, ErrorCode.UNAUTHENTICATED, "Missing or invalid session token");

/** `Authorization: <scheme> <credentials>`, split once. */
function authorization(request: FastifyRequest): { scheme: string; credentials: string } | null {
  const header = request.headers.authorization;
  if (!header) return null;
  const space = header.indexOf(" ");
  if (space < 0) return null;
  return { scheme: header.slice(0, space), credentials: header.slice(space + 1) };
}

/**
 * Makes every route registered on `scope` admin-only. It's its own scope, not inside
 * `requireAuth`: admin app sessions aren't Clerk users. Two ways in:
 *
 * - `Authorization: Admin <token>`: an admin app session (services/admin-session.ts). The email
 *   is checked against ADMIN_EMAILS on every request, so taking it off the list locks it out.
 * - `Authorization: Bearer <Clerk token>` for a Clerk user id in ADMIN_CLERK_USER_IDS. Kept on
 *   purpose next to the admin app (owner decision, #145).
 *
 * Checked in `onRequest`, before the body is parsed, so outsiders learn nothing about the
 * routes' input. Wrong or missing credentials → 401; a Clerk user who isn't an admin → 403.
 */
export function requireAdmin(
  scope: FastifyInstance,
  deps: { auth: AuthProvider; adminClerkUserIds: readonly string[]; login: AdminLogin | null },
) {
  const clerkAdmins = new Set(deps.adminClerkUserIds);
  scope.decorateRequest("admin", null);

  scope.addHook("onRequest", async (request) => {
    const auth = authorization(request);
    if (!auth?.credentials) throw unauthenticated();

    if (auth.scheme === "Admin") {
      const session = deps.login?.tokens.verify(auth.credentials);
      if (!session || !deps.login?.emails.has(session.email)) throw unauthenticated();
      request.admin = { key: session.email, email: session.email, expiresAt: session.expiresAt };
      return;
    }

    if (auth.scheme !== "Bearer") throw unauthenticated();
    let clerkUserId: string;
    try {
      ({ clerkUserId } = await deps.auth.verifySessionToken(auth.credentials));
    } catch (err) {
      request.log.info({ err: (err as Error).message }, "token verification failed");
      throw unauthenticated();
    }
    if (!clerkAdmins.has(clerkUserId)) throw new AppError(403, ErrorCode.FORBIDDEN, "Admins only");
    request.admin = { key: clerkUserId, clerkUserId };
  });
}

/** The calling admin. Only valid inside a scope protected by `requireAdmin`. */
export function currentAdmin(request: FastifyRequest): AdminIdentity {
  if (!request.admin) throw unauthenticated();
  return request.admin;
}
