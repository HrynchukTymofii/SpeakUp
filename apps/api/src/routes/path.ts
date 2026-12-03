import type { DbClient } from "@speakup/db";
import { ErrorCode, isValidTimeZone, PathQuerySchema, PathResponseSchema } from "@speakup/shared";
import type { FastifyPluginAsyncZod } from "fastify-type-provider-zod";
import { currentUser } from "../plugins/auth.js";
import { AppError } from "../plugins/error-handler.js";
import { getEntitlements } from "../services/entitlements.js";
import { buildPathProgress } from "../services/path-progress.js";

interface PathRoutesOptions {
  db: DbClient;
  limits: { free: number; pro: number };
}

/**
 * The time zone "today" and the streak are counted in: the browser's, or UTC when it sent none.
 * The schema only bounds the length; whether the name is a real zone depends on this runtime's
 * `Intl`, so it is checked here, before the day arithmetic that would throw on an unknown one.
 */
function resolveTimeZone(tz: string | undefined): string {
  if (tz === undefined) return "UTC";
  if (!isValidTimeZone(tz)) {
    throw new AppError(400, ErrorCode.VALIDATION_ERROR, "Unknown time zone");
  }
  return tz;
}

/** Routes under /v1/path. Must be registered inside a `requireAuth` scope. */
export const pathRoutes: FastifyPluginAsyncZod<PathRoutesOptions> = async (app, { db, limits }) => {
  /** The caller's Path progress: daily goal, today's minutes, streak, completed and passed. */
  app.get(
    "/path",
    { schema: { querystring: PathQuerySchema, response: { 200: PathResponseSchema } } },
    async (request) => {
      const tz = resolveTimeZone(request.query.tz);
      const userId = currentUser(request).id;
      const { plan } = await getEntitlements(db, userId, limits);
      return buildPathProgress(db, { userId, plan, tz });
    },
  );
};
