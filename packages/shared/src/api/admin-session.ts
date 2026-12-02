import { z } from "zod";

/**
 * POST /v1/admin/session body: the admin app's own login (email allowlist + shared password).
 * The email is trimmed and lowercased before the format check so the allowlist comparison is
 * exact. The password cap keeps a huge body from reaching scrypt. `strictObject` rejects
 * unknown fields (SPEC §9).
 */
export const AdminLoginBodySchema = z.strictObject({
  email: z.string().trim().toLowerCase().pipe(z.email().max(254)),
  password: z.string().min(1).max(200),
});
export type AdminLoginBody = z.infer<typeof AdminLoginBodySchema>;

/** POST /v1/admin/session response. The token stays on the admin app's server (httpOnly cookie). */
export const AdminLoginResponseSchema = z.object({
  token: z.string().min(1),
  email: z.email(),
  expiresAt: z.iso.datetime(),
});
export type AdminLoginResponse = z.infer<typeof AdminLoginResponseSchema>;

/** GET /v1/admin/session response: who is signed in and until when. Never the token. */
export const AdminSessionResponseSchema = z.object({
  email: z.email(),
  expiresAt: z.iso.datetime(),
});
export type AdminSessionResponse = z.infer<typeof AdminSessionResponseSchema>;
