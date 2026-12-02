import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import type { AdminPasswordHash } from "./admin-password.js";

/** Admin app sessions last 24 h, with no sliding refresh: then the admin signs in again. */
export const ADMIN_SESSION_TTL_MS = 24 * 60 * 60 * 1000;
const TTL_SEC = ADMIN_SESSION_TTL_MS / 1000;
const AUDIENCE = "speakup-admin";
/** Far above a real token (~200 chars); anything longer isn't worth hashing. */
const MAX_TOKEN_LENGTH = 1024;

const PayloadSchema = z.strictObject({
  v: z.literal(1),
  aud: z.literal(AUDIENCE),
  sub: z.email(),
  iat: z.int().nonnegative(),
  exp: z.int().positive(),
  pv: z.string(),
});

export interface AdminSessionTokens {
  /** A token for `email`, valid for 24 h from `now`. */
  sign(email: string, now?: Date): { token: string; expiresAt: Date };
  /** The token's email and expiry, or null if it's malformed, forged, expired or outdated. */
  verify(token: string, now?: Date): { email: string; expiresAt: Date } | null;
}

/**
 * Stateless admin app session tokens: `<base64url JSON payload>.<base64url HMAC-SHA256>`.
 * Nothing is stored, so sessions can't be listed or revoked one by one; instead:
 * - `pv` ties a token to the current password hash, so changing the password signs everyone out;
 * - changing ADMIN_SESSION_SECRET does the same;
 * - the email is checked against ADMIN_EMAILS on every request (requireAdmin), so removing an
 *   email locks that admin out as soon as the API runs with the new list.
 */
export function createAdminSessionTokens(opts: {
  secret: string;
  passwordHash: AdminPasswordHash;
}): AdminSessionTokens {
  const { N, r, p, salt, key } = opts.passwordHash;
  const passwordVersion = createHash("sha256")
    .update(["scrypt", N, r, p, salt.toString("base64"), key.toString("base64")].join("$"))
    .digest()
    .subarray(0, 8)
    .toString("base64url");

  const mac = (body: string) => createHmac("sha256", opts.secret).update(body).digest();

  return {
    sign(email, now = new Date()) {
      const iat = Math.floor(now.getTime() / 1000);
      const payload = {
        v: 1,
        aud: AUDIENCE,
        sub: email,
        iat,
        exp: iat + TTL_SEC,
        pv: passwordVersion,
      };
      const body = Buffer.from(JSON.stringify(payload)).toString("base64url");
      return {
        token: `${body}.${mac(body).toString("base64url")}`,
        expiresAt: new Date(payload.exp * 1000),
      };
    },

    verify(token, now = new Date()) {
      if (token.length > MAX_TOKEN_LENGTH) return null;
      const parts = token.split(".");
      if (parts.length !== 2) return null;
      const [body = "", signature = ""] = parts;
      const given = Buffer.from(signature, "base64url");
      const expected = mac(body);
      if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;

      let parsed;
      try {
        parsed = PayloadSchema.safeParse(JSON.parse(Buffer.from(body, "base64url").toString()));
      } catch {
        return null;
      }
      if (!parsed.success) return null;
      const { sub, iat, exp, pv } = parsed.data;
      const nowSec = now.getTime() / 1000;
      // Signed with our key, so these only fail for old tokens or a key that leaked.
      if (pv !== passwordVersion || exp - iat !== TTL_SEC || exp <= nowSec) return null;
      return { email: sub, expiresAt: new Date(exp * 1000) };
    },
  };
}
