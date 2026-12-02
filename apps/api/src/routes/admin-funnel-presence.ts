import type { DbClient } from "@speakup/db";
import {
  AdminFunnelPresenceResponseSchema,
  ErrorCode,
  FUNNEL_PRESENCE_TTL_MS,
  FunnelPresenceBodySchema,
  FunnelSlugSchema,
  type AdminFunnelPresenceResponse,
} from "@speakup/shared";
import type { FastifyBaseLogger } from "fastify";
import type { FastifyPluginAsyncZod } from "fastify-type-provider-zod";
import { z } from "zod";
import { currentAdmin, type AdminIdentity } from "../plugins/admin.js";
import { AppError } from "../plugins/error-handler.js";
import type { AuthProvider } from "../services/auth-provider.js";

/** Shown when an admin has no usable name (Clerk has none or can't be reached). */
const FALLBACK_NAME = "An admin";
const MAX_NAME_LENGTH = 80;

const slugParams = z.object({ slug: FunnelSlugSchema });

const hasCode = (err: unknown, code: string) =>
  typeof err === "object" && err !== null && "code" in err && err.code === code;

/** Prisma's "table does not exist": the API is deployed but the presence migration hasn't run. */
const isMissingTable = (err: unknown) => hasCode(err, "P2021");

/**
 * Control and format characters (Cc, Cf) except ZWNJ and ZWJ (U+200C, U+200D): those shape
 * Persian and Indic names and join emoji sequences. The rest can hide or reorder what's shown:
 * bidi overrides and isolates, zero-width spaces, word joiners, BOMs, invisible operators.
 */
const UNSAFE_CHARS = /(?![\u200C\u200D])[\p{Cc}\p{Cf}]/gu;
/** Something a reader can see: not just spaces and joiners. */
const VISIBLE_CHAR = /[^\s\u200C\u200D]/u;

/**
 * A display name (a Clerk name, or an email's local part) made safe to show in the funnel list: no control or format characters other than
 * the joiners (a U+202E override could flip the card's text, zero-width ones hide what's there),
 * trimmed, and at most 80 UTF-16 units (the contract's limit) without cutting an emoji in half.
 * Null when nothing visible is left, so the caller shows "An admin".
 */
export function normalizeDisplayName(raw: string | null): string | null {
  if (raw === null) return null;
  let name = raw.replace(UNSAFE_CHARS, "").trim();
  if (name.length > MAX_NAME_LENGTH) {
    name = name.slice(0, MAX_NAME_LENGTH);
    if (/[\uD800-\uDBFF]$/.test(name)) name = name.slice(0, -1);
    name = name.trim();
  }
  return VISIBLE_CHAR.test(name) ? name : null;
}

/**
 * Funnel presence (issue #66): which admins have a funnel open in the editor, so they don't
 * overwrite each other's work unknowingly. The editor sends a heartbeat every 30 s; rows older
 * than FUNNEL_PRESENCE_TTL_MS are ignored on read and deleted by the next heartbeat (no cron).
 *
 * Admin keys (Clerk user ids, emails) stay on the server (the client only learns `isYou`). Names
 * come from Clerk for Clerk admins and from the email's local part for admin app sessions, never
 * from the client, and are never logged. Presence never writes `Funnel`: bumping its
 * `updatedAt` would make the editor's next save fail as "changed somewhere else".
 *
 * Must be registered inside a `requireAdmin` scope.
 */
export const adminFunnelPresenceRoutes: FastifyPluginAsyncZod<{
  db: DbClient;
  auth: AuthProvider;
}> = async (app, { db, auth }) => {
  // Presence changes every few seconds; never let a browser or proxy reuse it.
  app.addHook("onSend", async (_request, reply) => {
    reply.header("cache-control", "no-store");
  });

  /** Runs a presence write; before the migration has run, answers 503 instead of a 500. */
  async function presenceWrite<T>(write: () => Promise<T>): Promise<T> {
    try {
      return await write();
    } catch (err) {
      if (isMissingTable(err)) {
        throw new AppError(
          503,
          ErrorCode.NOT_CONFIGURED,
          "Funnel presence isn't set up on this server yet",
        );
      }
      throw err;
    }
  }

  async function funnelId(slug: string) {
    const funnel = await db.funnel.findUnique({ where: { slug }, select: { id: true } });
    if (!funnel) throw new AppError(404, ErrorCode.NOT_FOUND, "Funnel not found");
    return funnel.id;
  }

  async function displayName(admin: AdminIdentity, log: FastifyBaseLogger) {
    // Admin app sessions have no Clerk profile: "mira.k@example.com" shows as "mira.k".
    if (!admin.clerkUserId) {
      return normalizeDisplayName(admin.key.split("@")[0] ?? null) ?? FALLBACK_NAME;
    }
    const { clerkUserId } = admin;
    try {
      const name = normalizeDisplayName(await auth.getDisplayName(clerkUserId));
      if (name) return name;
      log.warn("funnel presence: the admin has no Clerk name, showing a fallback");
    } catch (err) {
      log.warn({ err }, "funnel presence: Clerk name lookup failed, showing a fallback");
    }
    return FALLBACK_NAME;
  }

  app.put(
    "/admin/funnels/:slug/presence",
    { schema: { params: slugParams, body: FunnelPresenceBodySchema } },
    async (request, reply) => {
      const id = await funnelId(request.params.slug);
      const admin = currentAdmin(request);
      const now = new Date();
      const freshSince = new Date(now.getTime() - FUNNEL_PRESENCE_TTL_MS);
      const key = { funnelId: id, adminKey: admin.key };

      await presenceWrite(async () => {
        // A fresh row already has the name: touch it, and skip the Clerk call.
        const { count } = await db.funnelPresence.updateMany({
          where: { ...key, lastSeenAt: { gte: freshSince } },
          data: { lastSeenAt: now },
        });
        if (count === 0) {
          const row = { displayName: await displayName(admin, request.log), lastSeenAt: now };
          const where = { funnelId_adminKey: key };
          try {
            await db.funnelPresence.upsert({ where, create: { ...key, ...row }, update: row });
          } catch (err) {
            // Two tabs' first heartbeats raced and the other one inserted the row.
            if (!hasCode(err, "P2002")) throw err;
            await db.funnelPresence.update({ where, data: row });
          }
        }
        // Lazy expiry: whoever is still editing cleans up after those who left without a leave.
        await db.funnelPresence.deleteMany({ where: { lastSeenAt: { lt: freshSince } } });
      });
      return reply.code(204).send();
    },
  );

  app.delete(
    "/admin/funnels/:slug/presence",
    { schema: { params: slugParams } },
    async (request, reply) => {
      const id = await funnelId(request.params.slug);
      const { key: adminKey } = currentAdmin(request);
      await presenceWrite(() =>
        db.funnelPresence.deleteMany({ where: { funnelId: id, adminKey } }),
      );
      return reply.code(204).send();
    },
  );

  app.get(
    "/admin/funnel-presence",
    { schema: { response: { 200: AdminFunnelPresenceResponseSchema } } },
    async (request): Promise<AdminFunnelPresenceResponse> => {
      const caller = currentAdmin(request).key;
      let rows;
      try {
        rows = await db.funnelPresence.findMany({
          where: { lastSeenAt: { gte: new Date(Date.now() - FUNNEL_PRESENCE_TTL_MS) } },
          select: { adminKey: true, displayName: true, funnel: { select: { slug: true } } },
        });
      } catch (err) {
        if (!isMissingTable(err)) throw err;
        // The funnel list must keep working while the migration hasn't run.
        request.log.warn("funnel presence: table missing, listing nobody");
        return { funnels: [] };
      }

      // Built field by field: the response is strict, and admin keys must never reach the client.
      const bySlug = new Map<string, { name: string; isYou: boolean }[]>();
      for (const row of rows) {
        const editors = bySlug.get(row.funnel.slug) ?? [];
        editors.push({ name: row.displayName, isYou: row.adminKey === caller });
        bySlug.set(row.funnel.slug, editors);
      }
      const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name);
      return {
        funnels: [...bySlug]
          .sort(([a], [b]) => a.localeCompare(b))
          .map(([slug, editors]) => ({ slug, editors: editors.sort(byName) })),
      };
    },
  );
};
