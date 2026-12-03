import type { DbClient } from "@speakup/db";
import {
  isValidTimeZone,
  PathQuerySchema,
  PathResponseSchema,
  UpdateDailyGoalBodySchema,
} from "@speakup/shared";
import type { FastifyPluginAsyncZod } from "fastify-type-provider-zod";
import { currentUser } from "../plugins/auth.js";
import { getEntitlements } from "../services/entitlements.js";
import { buildPathProgress } from "../services/path-progress.js";

interface PathRoutesOptions {
  db: DbClient;
  limits: { free: number; pro: number };
}

/**
 * The time zone "today" and the streak are counted in: the browser's, or UTC when it sent none
 * or one this runtime's `Intl` does not know. The schema only bounds the length; the name is
 * checked here, before the day arithmetic that would throw on an unknown one.
 *
 * An unknown zone is not an error: a browser can report "Etc/Unknown", or a zone newer than this
 * server's tzdata, and the user can do nothing about either. Days counted in UTC are a few hours
 * off for them; a 400 would take away their whole home screen.
 */
function resolveTimeZone(tz: string | undefined): string {
  return tz !== undefined && isValidTimeZone(tz) ? tz : "UTC";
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

  /**
   * Saves the caller's daily goal and answers like `GET /v1/path`, so the app can replace its
   * cached progress without a second request: today's `goalMet` and the streak both depend on
   * the goal, and they are counted in the same `tz`.
   */
  app.put(
    "/path/daily-goal",
    {
      schema: {
        querystring: PathQuerySchema,
        body: UpdateDailyGoalBodySchema,
        response: { 200: PathResponseSchema },
      },
    },
    async (request) => {
      const tz = resolveTimeZone(request.query.tz);
      const userId = currentUser(request).id;
      await db.user.update({
        where: { id: userId },
        data: { dailyGoalMinutes: request.body.minutes },
      });
      const { plan } = await getEntitlements(db, userId, limits);
      return buildPathProgress(db, { userId, plan, tz });
    },
  );
};
