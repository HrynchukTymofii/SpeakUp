/**
 * Test doubles for route tests. Excluded from the production build (tsconfig.build.json).
 *
 * FakeDb implements only the handful of Prisma calls our routes make, backed by arrays.
 * This keeps route tests fast and DB-free; the real queries are exercised end-to-end in dev.
 */
import { Prisma, type Attempt, type DbClient, type Subscription, type User } from "@speakup/db";
import type { PresignedUpload } from "@speakup/shared";
import { scryptSync } from "node:crypto";
import type { Writable } from "node:stream";
import { setTimeout as delay } from "node:timers/promises";
import { parseEnv, type Env } from "../env.js";
import { buildServer } from "../server.js";
import { parseAdminPasswordHash, type AdminPasswordHash } from "../services/admin-password.js";
import { createAdminSessionTokens } from "../services/admin-session.js";
import type { AnalysisQueue } from "../services/analysis-queue.js";
import { createInMemoryKeyedLock } from "../services/user-lock.js";
import type { AuthProvider } from "../services/auth-provider.js";
import { createAttemptEventHub, type AttemptEventHub } from "../services/attempt-events.js";
import type { BotCheck } from "../services/bot-check.js";
import type { FunnelInsightsCounts, FunnelInsightsRepo } from "../services/funnel-insights.js";
import {
  WebhookSignatureError,
  type NormalizedEvent,
  type PaymentProvider,
} from "../services/payments/types.js";
import type { RateLimiter } from "../services/rate-limiter.js";
import type { Storage } from "../services/storage.js";

export const testEnv: Env = parseEnv({
  NODE_ENV: "test",
  DATABASE_URL: "postgresql://u:p@localhost:5433/db",
  REDIS_URL: "redis://localhost:6379",
  CORS_ORIGINS: "http://localhost:3000",
  CLERK_SECRET_KEY: "sk_test_fake",
  S3_BUCKET: "test-bucket",
  FREE_DAILY_ANALYSES: "3",
  PRO_DAILY_ANALYSES: "50",
  PADDLE_PRICE_ID_PRO_MONTHLY: "pri_test_monthly",
});

/** The admin app's shared password in tests. */
export const TEST_ADMIN_PASSWORD = "test-admin-password";

/**
 * An ADMIN_PASSWORD_HASH for `password` at a tiny scrypt cost (N=16), so login tests stay fast.
 * Same format and code path as a real hash, only cheaper.
 */
export function testAdminPasswordHash(password: string): AdminPasswordHash {
  const salt = Buffer.alloc(16, 7);
  const key = scryptSync(password, salt, 32, { N: 16, r: 1, p: 1 });
  return parseAdminPasswordHash(
    ["scrypt", 16, 1, 1, salt.toString("base64"), key.toString("base64")].join("$"),
  );
}

/** What the admin app's server sends as X-Admin-App-Secret in tests. */
export const TEST_ADMIN_APP_SECRET = "test-admin-app-secret-of-at-least-32";

/** Env values that turn the admin login on (as parseEnv outputs them). */
export function adminLoginEnv(emails: string[] = ["admin@example.com"]) {
  return {
    ADMIN_EMAILS: emails,
    ADMIN_PASSWORD_HASH: testAdminPasswordHash(TEST_ADMIN_PASSWORD),
    ADMIN_SESSION_SECRET: "test-admin-session-secret-of-32-chars",
    ADMIN_APP_SECRET: TEST_ADMIN_APP_SECRET,
  };
}

/** `Authorization: Admin <token>` for `email`, signed as the server built with `env` would. */
export function adminHeaders(
  email: string,
  env: ReturnType<typeof adminLoginEnv> = adminLoginEnv([email]),
) {
  const tokens = createAdminSessionTokens({
    secret: env.ADMIN_SESSION_SECRET,
    passwordHash: env.ADMIN_PASSWORD_HASH,
  });
  return { authorization: `Admin ${tokens.sign(email).token}` };
}

function fakeExercise(slug: string, type: "read_aloud" | "free_speech") {
  return {
    id: `ex_${slug}`,
    slug,
    type,
    prompt: `Prompt for ${slug}`,
    referenceText: type === "read_aloud" ? "Read this text." : null,
    maxDurationSec: 60,
  };
}

/** Where a funnel session came from: the funnel shown and its first-touch attribution. */
interface FunnelSessionOrigin {
  funnelId: string | null;
  funnelVersion: number | null;
  utmSource: string | null;
  utmMedium: string | null;
  utmCampaign: string | null;
  utmContent: string | null;
  utmTerm: string | null;
  referrerHost: string | null;
}

/** A funnel update as the admin routes send it: Prisma's DbNull and `{ increment }` included. */
type FakeFunnelUpdate = {
  [K in keyof FakeDb["funnels"][number]]?: K extends "version"
    ? number | { increment: number }
    : unknown;
};

function fakeFunnelData(funnel: FakeDb["funnels"][number], data: FakeFunnelUpdate) {
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(data)) {
    if (value === Prisma.DbNull) out[key] = null;
    else if (key === "version" && typeof value === "object" && value && "increment" in value) {
      out[key] = funnel.version + Number(value.increment);
    } else out[key] = value;
  }
  return out;
}

export class FakeDb {
  users: User[] = [];
  subscriptions: Omit<Subscription, "id">[] = [];
  webhookEvents: { source: string; eventId: string; type: string }[] = [];
  attemptsToday = 0;
  /**
   * Round-trip time of the attempt count/insert, in ms. 0 = instant (default). Set it to let
   * parallel requests interleave the way they do against real Postgres (race tests).
   */
  queryDelayMs = 0;
  /**
   * Simulates two first requests racing: the next user upsert finds the row "created by the
   * other request" and fails with Prisma's unique-constraint error, like Postgres does.
   */
  simulateProvisioningRace = false;
  private nextId = 1;

  /** How many times the auth hook looked a user up by Clerk id (user-cache tests). */
  userLookupsByClerkId = 0;
  /** Every `attempt.findUnique` argument, so tests can check what a route loads. */
  attemptQueries: { select?: Record<string, unknown> }[] = [];

  user = {
    findUnique: async ({ where }: { where: { clerkUserId?: string; id?: string } }) => {
      if (where.id === undefined) this.userLookupsByClerkId++;
      return (
        this.users.find((u) =>
          where.id !== undefined ? u.id === where.id : u.clerkUserId === where.clerkUserId,
        ) ?? null
      );
    },

    upsert: async (args: {
      where: { clerkUserId: string };
      create: { clerkUserId: string; email: string | null };
    }) => {
      const existing = this.users.find((u) => u.clerkUserId === args.where.clerkUserId);
      if (existing) return existing;
      const user: User = {
        id: `user_${this.nextId++}`,
        clerkUserId: args.create.clerkUserId,
        email: args.create.email,
        onboarding: null,
        dailyGoalMinutes: null,
        createdAt: new Date("2026-01-01T00:00:00Z"),
      };
      this.users.push(user);
      if (this.simulateProvisioningRace) {
        this.simulateProvisioningRace = false;
        throw Object.assign(new Error("Unique constraint failed"), { code: "P2002" });
      }
      return user;
    },

    update: async ({ where, data }: { where: { id: string }; data: Partial<User> }) => {
      const user = this.users.find((u) => u.id === where.id);
      if (!user) throw new Error("not found");
      Object.assign(user, data);
      return user;
    },
  };

  subscription = {
    findMany: async ({ where }: { where: { userId: string } }) =>
      this.subscriptions.filter((s) => s.userId === where.userId),
    findFirst: async ({ where }: { where: { userId: string } }) =>
      [...this.subscriptions]
        .filter((s) => s.userId === where.userId)
        .sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime())[0] ?? null,
    findUnique: async ({ where }: { where: { providerSubscriptionId: string } }) =>
      this.subscriptions.find((s) => s.providerSubscriptionId === where.providerSubscriptionId) ??
      null,
    /** The claim: a funnel guest's purchases move to the account (`userId: null` only). */
    updateMany: async ({
      where,
      data,
    }: {
      where: { funnelSessionId: string; userId: null };
      data: { userId: string };
    }) => {
      const found = this.subscriptions.filter(
        (s) => s.funnelSessionId === where.funnelSessionId && s.userId === null,
      );
      for (const sub of found) Object.assign(sub, data, { updatedAt: new Date() });
      return { count: found.length };
    },
    upsert: async (args: {
      where: { providerSubscriptionId: string };
      create: Omit<Subscription, "id" | "updatedAt">;
      update: Partial<Subscription>;
    }) => {
      const existing = this.subscriptions.find(
        (s) => s.providerSubscriptionId === args.where.providerSubscriptionId,
      );
      if (existing) Object.assign(existing, args.update, { updatedAt: new Date() });
      else this.subscriptions.push({ ...args.create, updatedAt: new Date() });
    },
  };

  attempts: Attempt[] = [];
  /** Results written by the worker, keyed by attempt id (tests set them directly). */
  transcripts = new Map<string, { text: string; words: unknown }>();
  analyses = new Map<string, { overallScore: number; metrics: unknown; feedback: unknown }>();

  attempt = {
    /** Pre-set `attemptsToday` + any attempts the test created through the API. */
    /** Like the real query: our-fault failures don't count (NO_SPEECH does). */
    count: async ({ where }: { where: { userId: string } }) => {
      if (this.queryDelayMs) await delay(this.queryDelayMs);
      return (
        this.attemptsToday +
        this.attempts.filter(
          (a) =>
            a.userId === where.userId && !(a.status === "failed" && a.errorCode !== "NO_SPEECH"),
        ).length
      );
    },

    create: async ({
      data,
    }: {
      data: Pick<Attempt, "id" | "exerciseId" | "mimeType" | "audioKey"> & {
        userId?: string;
        funnelSessionId?: string;
        topic?: string;
      };
    }) => {
      if (this.queryDelayMs) await delay(this.queryDelayMs);
      const now = new Date();
      const attempt: Attempt = {
        ...data,
        userId: data.userId ?? null,
        funnelSessionId: data.funnelSessionId ?? null,
        topic: data.topic ?? null,
        status: "awaiting_upload",
        durationMs: null,
        errorCode: null,
        createdAt: now,
        updatedAt: now,
      };
      this.attempts.push(attempt);
      return { ...attempt };
    },

    findUnique: async ({
      where,
      select,
    }: {
      where: { id: string };
      select?: Record<string, unknown>;
    }) => {
      this.attemptQueries.push({ select });
      const attempt = this.attempts.find((a) => a.id === where.id);
      if (!attempt) return null;
      const exercise = this.findExercise(attempt.exerciseId);
      if (!exercise) throw new Error("attempt references a missing exercise");
      const { lesson: _lesson, ...exerciseFields } = exercise;
      // Like Prisma: relations come back only when the select asks for them.
      const wants = (relation: string) => !select || relation in select;
      return {
        ...attempt,
        exercise: exerciseFields,
        ...(wants("transcript") && { transcript: this.transcripts.get(attempt.id) ?? null }),
        ...(wants("analysis") && { analysis: this.analyses.get(attempt.id) ?? null }),
      };
    },

    /**
     * The user's attempts newest first (`orderBy: { createdAt: "desc" }`), with `take`.
     * Optional filters: one exercise's attempts that have a topic (practice modes); `status`,
     * `createdAt: { gte }` and `exercise: { slug: { in } }` (Path progress).
     */
    findMany: async ({
      where,
      take,
    }: {
      where: {
        userId: string;
        exerciseId?: string;
        topic?: { not: null };
        status?: Attempt["status"];
        createdAt?: { gte: Date };
        exercise?: { slug: { in: string[] } };
      };
      take?: number;
    }) => {
      const slugOf = (a: Attempt) => this.findExercise(a.exerciseId)?.slug ?? "unknown";
      const createdSince = where.createdAt?.gte;
      const slugs = where.exercise?.slug.in;
      return [...this.attempts]
        .filter((a) => a.userId === where.userId)
        .filter((a) => where.exerciseId === undefined || a.exerciseId === where.exerciseId)
        .filter((a) => where.topic === undefined || a.topic !== null)
        .filter((a) => where.status === undefined || a.status === where.status)
        .filter((a) => createdSince === undefined || a.createdAt >= createdSince)
        .filter((a) => slugs === undefined || slugs.includes(slugOf(a)))
        .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
        .slice(0, take)
        .map((attempt) => ({
          ...attempt,
          exercise: { slug: slugOf(attempt) },
          analysis: this.analyses.get(attempt.id) ?? null,
        }));
    },

    /** Newest match first, like `orderBy: { createdAt: "desc" }`. */
    findFirst: async ({ where }: { where: Partial<Attempt> }) =>
      [...this.attempts]
        .reverse()
        .find((a) =>
          Object.entries(where).every(([key, value]) => a[key as keyof Attempt] === value),
        ) ?? null,

    delete: async ({ where }: { where: { id: string } }) => {
      this.attempts = this.attempts.filter((a) => a.id !== where.id);
    },

    findUniqueOrThrow: async ({ where }: { where: { id: string } }) => {
      const attempt = this.attempts.find((a) => a.id === where.id);
      if (!attempt) throw new Error("not found");
      return { ...attempt };
    },

    /** Like Postgres: matches on every `where` field, so a status condition really guards. */
    updateMany: async ({ where, data }: { where: Partial<Attempt>; data: Partial<Attempt> }) => {
      const matches = this.attempts.filter((a) =>
        Object.entries(where).every(([key, value]) => a[key as keyof Attempt] === value),
      );
      for (const attempt of matches) Object.assign(attempt, data);
      return { count: matches.length };
    },
  };

  funnelSessions: ({
    id: string;
    tokenHash: string;
    answers: unknown;
    currentStep: string | null;
    userId: string | null;
    ipHash: string | null;
    createdAt: Date;
    claimedAt: Date | null;
    splits: unknown;
    /** Whether a write named `splits` (a funnel without splits must never touch the column). */
    splitsWritten: boolean;
  } & FunnelSessionOrigin)[] = [];

  funnelSession = {
    /** A user's claimed sessions that played a funnel, latest claimed first (`take` honoured). */
    findMany: async ({ where, take }: { where: { userId: string }; take?: number }) =>
      this.funnelSessions
        .filter((s) => s.userId === where.userId && s.funnelId)
        .sort((a, b) => (b.claimedAt?.getTime() ?? 0) - (a.claimedAt?.getTime() ?? 0))
        .slice(0, take)
        .map((s) => ({ funnelId: s.funnelId, funnelVersion: s.funnelVersion })),
    create: async ({
      data,
    }: {
      data: { tokenHash: string; ipHash: string; splits?: unknown } & Partial<FunnelSessionOrigin>;
    }) => {
      const session = {
        id: `fs_${this.nextId++}`,
        answers: {},
        splits: {},
        splitsWritten: "splits" in data,
        currentStep: null,
        userId: null,
        createdAt: new Date(),
        claimedAt: null,
        funnelId: null,
        funnelVersion: null,
        utmSource: null,
        utmMedium: null,
        utmCampaign: null,
        utmContent: null,
        utmTerm: null,
        referrerHost: null,
        ...data,
      };
      this.funnelSessions.push(session);
      return { id: session.id };
    },
    findUnique: async ({ where }: { where: { tokenHash?: string; id?: string } }) =>
      this.funnelSessions.find((s) =>
        where.id !== undefined ? s.id === where.id : s.tokenHash === where.tokenHash,
      ) ?? null,
    update: async ({ where, data }: { where: { id: string }; data: object }) => {
      const session = this.funnelSessions.find((s) => s.id === where.id);
      if (!session) throw new Error("not found");
      Object.assign(session, data);
      if ("splits" in data) session.splitsWritten = true;
      return session;
    },
    /** Any session's draws: what publishing asks to see the column exists. */
    findFirst: async (_args: { select: { splits: true } }) => {
      if (this.missingSplitsColumn) {
        throw Object.assign(new Error("The column `splits` does not exist"), { code: "P2022" });
      }
      const [session] = this.funnelSessions;
      return session ? { splits: session.splits } : null;
    },
    /**
     * `where: { id, splits: { equals } }`: the conditional write of a session's draws (jsonb
     * equality, so key order doesn't matter). `beforeSplitsWrite` runs first (a racing save).
     */
    updateMany: async ({
      where,
      data,
    }: {
      where: { id: string; splits?: { equals: unknown }; offerExpiresAt?: null };
      data: { splits: unknown } | { offerExpiresAt: Date };
    }) => {
      const session = this.funnelSessions.find((s) => s.id === where.id);
      // The paywall's deadline: set only on a session that has none yet.
      if ("offerExpiresAt" in data) {
        const current = session as { offerExpiresAt?: Date | null } | undefined;
        if (!current || (where.offerExpiresAt === null && current.offerExpiresAt)) {
          return { count: 0 };
        }
        Object.assign(current, data);
        return { count: 1 };
      }
      this.beforeSplitsWrite?.();
      const same = (a: unknown, b: unknown) => sortedJson(a) === sortedJson(b);
      if (!session || (where.splits && !same(session.splits, where.splits.equals))) {
        return { count: 0 };
      }
      Object.assign(session, data);
      session.splitsWritten = true;
      return { count: 1 };
    },
    /**
     * The admin list's per-funnel counts: `by: ["funnelId"]` with `funnelId: { in }`,
     * `createdAt: { gte }` and optionally `claimedAt: { not: null }`.
     */
    groupBy: async ({
      where,
    }: {
      where: {
        funnelId: { in: string[] };
        createdAt: { gte: Date };
        claimedAt?: { not: null };
      };
    }) => {
      const counts = new Map<string, number>();
      for (const s of this.funnelSessions) {
        if (s.funnelId === null || !where.funnelId.in.includes(s.funnelId)) continue;
        if (s.createdAt < where.createdAt.gte) continue;
        if (where.claimedAt && s.claimedAt === null) continue;
        counts.set(s.funnelId, (counts.get(s.funnelId) ?? 0) + 1);
      }
      return [...counts].map(([funnelId, all]) => ({ funnelId, _count: { _all: all } }));
    },
  };

  /** FunnelHop rows; `failHopInserts` makes the next inserts throw (a DB hiccup). */
  funnelHops: {
    sessionId: string | null;
    visitId: string;
    funnelId: string;
    funnelVersion: number;
    from: string;
    exit: string;
    to: string;
    createdAt: Date;
  }[] = [];
  failHopInserts = false;
  /** `FunnelSession.splits` reads fail as before the migration that adds the column. */
  missingSplitsColumn = false;
  /** Runs just before a session's draws are written conditionally (simulates a racing save). */
  beforeSplitsWrite: (() => void) | undefined = undefined;
  /** Insights fail as Postgres does before the FunnelHop migration has run. */
  missingHopsTable = false;

  funnelHop = {
    /** Mirrors the (visitId, from, exit, to) unique key with `skipDuplicates`. */
    createMany: async ({
      data,
      skipDuplicates,
    }: {
      data: Omit<FakeDb["funnelHops"][number], "createdAt">[];
      skipDuplicates?: boolean;
    }) => {
      if (this.failHopInserts) throw new Error("connection reset");
      const key = (h: Omit<FakeDb["funnelHops"][number], "createdAt">) =>
        [h.visitId, h.from, h.exit, h.to].join("\u0000");
      let count = 0;
      for (const hop of data) {
        if (this.funnelHops.some((h) => key(h) === key(hop))) {
          if (skipDuplicates) continue;
          throw Object.assign(new Error("Unique constraint failed"), { code: "P2002" });
        }
        this.funnelHops.push({ ...hop, createdAt: new Date() });
        count++;
      }
      return { count };
    },
  };

  /**
   * Funnel rows (definition is raw JSON, unvalidated). `id`, `name` and `updatedAt` get
   * defaults so public-route tests can leave them out.
   */
  funnels: {
    id?: string;
    slug: string;
    name?: string;
    status: "draft" | "live";
    version: number;
    definition: unknown;
    draftDefinition?: unknown;
    updatedAt?: Date;
  }[] = [];

  /** A new `updatedAt`, always later than the last one (two writes can share a millisecond). */
  private touched(funnel: FakeDb["funnels"][number]) {
    return new Date(Math.max(Date.now(), this.funnelRow(funnel).updatedAt.getTime() + 1));
  }

  private funnelRow(funnel: FakeDb["funnels"][number]) {
    return {
      ...funnel,
      id: funnel.id ?? `fn_${funnel.slug}`,
      name: funnel.name ?? funnel.slug,
      draftDefinition: funnel.draftDefinition ?? null,
      updatedAt: funnel.updatedAt ?? new Date("2026-01-01T00:00:00Z"),
    };
  }

  funnel = {
    findUnique: async ({ where }: { where: { slug: string } }) => {
      const funnel = this.funnels.find((f) => f.slug === where.slug);
      return funnel ? this.funnelRow(funnel) : null;
    },
    /** Insertion order stands in for `orderBy: { createdAt: "asc" }`. */
    findMany: async () => this.funnels.map((f) => this.funnelRow(f)),
    update: async ({ where, data }: { where: { slug: string }; data: FakeFunnelUpdate }) => {
      const funnel = this.funnels.find((f) => f.slug === where.slug);
      if (!funnel) throw new Error("not found");
      Object.assign(funnel, fakeFunnelData(funnel, data), { updatedAt: this.touched(funnel) });
      return this.funnelRow(funnel);
    },
    /** Only the `{ slug, updatedAt }` match the editor routes use (an optimistic lock). */
    updateMany: async ({
      where,
      data,
    }: {
      where: { slug: string; updatedAt: Date };
      data: FakeFunnelUpdate;
    }) => {
      const funnel = this.funnels.find(
        (f) =>
          f.slug === where.slug &&
          this.funnelRow(f).updatedAt.getTime() === where.updatedAt.getTime(),
      );
      if (!funnel) return { count: 0 };
      Object.assign(funnel, fakeFunnelData(funnel, data), { updatedAt: this.touched(funnel) });
      return { count: 1 };
    },
    /** Throws Prisma's unique-constraint error (P2002) for a taken slug, like Postgres. */
    create: async ({ data }: { data: Omit<FakeDb["funnels"][number], "id" | "updatedAt"> }) => {
      if (this.funnels.some((f) => f.slug === data.slug)) {
        throw Object.assign(new Error("Unique constraint failed"), { code: "P2002" });
      }
      const funnel = { ...data, id: `fn_${this.nextId++}`, updatedAt: new Date() };
      this.funnels.push(funnel);
      return this.funnelRow(funnel);
    },
  };

  /** Published funnel revisions (FunnelVersion rows), immutable. */
  funnelVersions: { funnelId: string; version: number; definition: unknown; createdAt: Date }[] =
    [];

  funnelVersion = {
    /** Mirrors the (funnelId, version) primary key: a duplicate throws Prisma's P2002. */
    create: async ({
      data,
    }: {
      data: { funnelId: string; version: number; definition: unknown };
    }) => {
      if (
        this.funnelVersions.some((v) => v.funnelId === data.funnelId && v.version === data.version)
      ) {
        throw Object.assign(new Error("Unique constraint failed"), { code: "P2002" });
      }
      const row = { ...data, createdAt: new Date() };
      this.funnelVersions.push(row);
      return row;
    },
    findUnique: async ({
      where,
    }: {
      where: { funnelId_version: { funnelId: string; version: number } };
    }) => {
      const { funnelId, version } = where.funnelId_version;
      return (
        this.funnelVersions.find((v) => v.funnelId === funnelId && v.version === version) ?? null
      );
    },
    /** `where: { funnelId }`, newest first (`orderBy: { version: "desc" }`). */
    findMany: async ({ where }: { where: { funnelId: string } }) =>
      this.funnelVersions
        .filter((v) => v.funnelId === where.funnelId)
        .sort((a, b) => b.version - a.version),
  };

  /** Who has which funnel open in the editor (FunnelPresence rows). */
  funnelPresences: {
    funnelId: string;
    adminKey: string;
    displayName: string;
    lastSeenAt: Date;
  }[] = [];
  /** Every funnelPresence call throws Prisma's P2021, as before the migration has run. */
  presenceTableMissing = false;
  /**
   * The next presence upsert finds the row "created by another tab" and fails with P2002, like
   * Postgres when two first heartbeats race.
   */
  simulatePresenceRace = false;

  private presenceGuard() {
    if (this.presenceTableMissing) {
      throw Object.assign(new Error("The table `public.FunnelPresence` does not exist"), {
        code: "P2021",
      });
    }
  }

  private findPresence(key: { funnelId: string; adminKey: string }) {
    return this.funnelPresences.find(
      (row) => row.funnelId === key.funnelId && row.adminKey === key.adminKey,
    );
  }

  funnelPresence = {
    /** The `where` forms the presence routes use: a row key, `lastSeenAt: { gte | lt }`. */
    updateMany: async ({
      where,
      data,
    }: {
      where: { funnelId: string; adminKey: string; lastSeenAt: { gte: Date } };
      data: { lastSeenAt: Date };
    }) => {
      this.presenceGuard();
      const row = this.findPresence(where);
      if (!row || row.lastSeenAt < where.lastSeenAt.gte) return { count: 0 };
      row.lastSeenAt = data.lastSeenAt;
      return { count: 1 };
    },
    upsert: async (args: {
      where: { funnelId_adminKey: { funnelId: string; adminKey: string } };
      create: FakeDb["funnelPresences"][number];
      update: { displayName: string; lastSeenAt: Date };
    }) => {
      this.presenceGuard();
      if (this.simulatePresenceRace) {
        this.simulatePresenceRace = false;
        this.funnelPresences.push({ ...args.create, lastSeenAt: new Date(0) });
        throw Object.assign(new Error("Unique constraint failed"), { code: "P2002" });
      }
      const existing = this.findPresence(args.where.funnelId_adminKey);
      if (existing) Object.assign(existing, args.update);
      else this.funnelPresences.push({ ...args.create });
    },
    update: async ({
      where,
      data,
    }: {
      where: { funnelId_adminKey: { funnelId: string; adminKey: string } };
      data: { displayName: string; lastSeenAt: Date };
    }) => {
      this.presenceGuard();
      const row = this.findPresence(where.funnelId_adminKey);
      if (!row) throw Object.assign(new Error("Record not found"), { code: "P2025" });
      Object.assign(row, data);
    },
    deleteMany: async ({
      where,
    }: {
      where: { funnelId?: string; adminKey?: string; lastSeenAt?: { lt: Date } };
    }) => {
      this.presenceGuard();
      const doomed = (row: FakeDb["funnelPresences"][number]) =>
        (where.funnelId === undefined || row.funnelId === where.funnelId) &&
        (where.adminKey === undefined || row.adminKey === where.adminKey) &&
        (where.lastSeenAt === undefined || row.lastSeenAt < where.lastSeenAt.lt);
      const before = this.funnelPresences.length;
      this.funnelPresences = this.funnelPresences.filter((row) => !doomed(row));
      return { count: before - this.funnelPresences.length };
    },
    /** `lastSeenAt: { gte }`, with the funnel's slug (`select: { funnel: { select: { slug } } }`). */
    findMany: async ({ where }: { where: { lastSeenAt: { gte: Date } } }) => {
      this.presenceGuard();
      return this.funnelPresences
        .filter((row) => row.lastSeenAt >= where.lastSeenAt.gte)
        .map((row) => {
          const funnel = this.funnels.find((f) => this.funnelRow(f).id === row.funnelId);
          if (!funnel) throw new Error("presence row references a missing funnel");
          return {
            adminKey: row.adminKey,
            displayName: row.displayName,
            funnel: { slug: funnel.slug },
          };
        });
    },
  };

  /** The screen library's starred screens (ScreenStar rows). */
  screenStars: { funnelId: string; nodeId: string; createdAt: Date }[] = [];
  /** Every screenStar call throws Prisma's P2021, as before the migration has run. */
  screenStarTableMissing = false;

  private screenStarGuard() {
    if (this.screenStarTableMissing) {
      throw Object.assign(new Error("The table `public.ScreenStar` does not exist"), {
        code: "P2021",
      });
    }
  }

  screenStar = {
    findMany: async () => {
      this.screenStarGuard();
      return this.screenStars.map(({ funnelId, nodeId }) => ({ funnelId, nodeId }));
    },
    /** Mirrors the (funnelId, nodeId) primary key: a second star of a screen changes nothing. */
    upsert: async ({
      where,
    }: {
      where: { funnelId_nodeId: { funnelId: string; nodeId: string } };
    }) => {
      this.screenStarGuard();
      const { funnelId, nodeId } = where.funnelId_nodeId;
      if (!this.screenStars.some((s) => s.funnelId === funnelId && s.nodeId === nodeId)) {
        this.screenStars.push({ funnelId, nodeId, createdAt: new Date() });
      }
    },
    /** `{ funnelId, nodeId }` (one screen) or `{ funnelId, nodeId: { notIn } }` (the rest). */
    deleteMany: async ({
      where,
    }: {
      where: { funnelId: string; nodeId: string | { notIn: string[] } };
    }) => {
      this.screenStarGuard();
      const { funnelId, nodeId } = where;
      const doomed = (s: FakeDb["screenStars"][number]) =>
        s.funnelId === funnelId &&
        (typeof nodeId === "string" ? s.nodeId === nodeId : !nodeId.notIn.includes(s.nodeId));
      const before = this.screenStars.length;
      this.screenStars = this.screenStars.filter((s) => !doomed(s));
      return { count: before - this.screenStars.length };
    },
  };

  /** The plan catalog (BillingPlan rows). */
  billingPlans: {
    id: string;
    name: string;
    label: string | null;
    paddlePriceId: string;
    paddleDiscountId: string | null;
    billingInterval: string;
    billingFrequency: number;
    trialInterval: string | null;
    trialFrequency: number | null;
    showOnPricing: boolean;
    pricingOrder: number;
    archivedAt: Date | null;
    createdAt: Date;
  }[] = [];
  /** Every billingPlan call throws Prisma's P2021, as before the migration has run. */
  billingPlanTableMissing = false;

  private planGuard() {
    if (this.billingPlanTableMissing) {
      throw Object.assign(new Error("The table `public.BillingPlan` does not exist"), {
        code: "P2021",
      });
    }
  }

  /** A catalog plan with defaults, for tests to push into `billingPlans`. */
  static plan(over: Partial<FakeDb["billingPlans"][number]> & { id: string }) {
    return {
      name: over.id,
      label: null,
      paddlePriceId: `pri_${over.id}`,
      paddleDiscountId: null,
      billingInterval: "month",
      billingFrequency: 1,
      trialInterval: null,
      trialFrequency: null,
      showOnPricing: false,
      pricingOrder: 0,
      archivedAt: null,
      createdAt: new Date("2026-11-01T00:00:00Z"),
      ...over,
    };
  }

  billingPlan = {
    /**
     * The `where` forms services/plans.ts and the admin routes use: `{}`, `{ id: { in } }`,
     * `showOnPricing`, `archivedAt: null`. Ordered by `pricingOrder`, then `createdAt`.
     */
    findMany: async ({
      where = {},
    }: {
      where?: { id?: { in: string[] }; showOnPricing?: boolean; archivedAt?: null };
    } = {}) => {
      this.planGuard();
      return this.billingPlans
        .filter(
          (p) =>
            (where.id === undefined || where.id.in.includes(p.id)) &&
            (where.showOnPricing === undefined || p.showOnPricing === where.showOnPricing) &&
            (!("archivedAt" in where) || p.archivedAt === null),
        )
        .sort(
          (a, b) =>
            a.pricingOrder - b.pricingOrder || a.createdAt.getTime() - b.createdAt.getTime(),
        );
    },
    findUnique: async ({ where }: { where: { id: string } }) => {
      this.planGuard();
      return this.billingPlans.find((p) => p.id === where.id) ?? null;
    },
    /** Mirrors the unique `paddlePriceId`: a second plan for a price throws Prisma's P2002. */
    create: async ({
      data,
    }: {
      data: Omit<FakeDb["billingPlans"][number], "id" | "createdAt" | "archivedAt">;
    }) => {
      this.planGuard();
      if (this.billingPlans.some((p) => p.paddlePriceId === data.paddlePriceId)) {
        throw Object.assign(new Error("Unique constraint failed"), { code: "P2002" });
      }
      const row = FakeDb.plan({ ...data, id: `plan${this.nextId++}`, createdAt: new Date() });
      this.billingPlans.push(row);
      return row;
    },
    update: async ({ where, data }: { where: { id: string }; data: object }) => {
      this.planGuard();
      const row = this.billingPlans.find((p) => p.id === where.id);
      if (!row) throw Object.assign(new Error("Record not found"), { code: "P2025" });
      Object.assign(row, data);
      return row;
    },
  };

  /** Uploaded funnel media (FunnelAsset rows). */
  funnelAssets: {
    id: string;
    kind: "image" | "video";
    contentType: string;
    sizeBytes: number;
    key: string;
    status: "pending" | "ready";
    name: string;
    width: number | null;
    height: number | null;
    createdBy: string;
    createdAt: Date;
  }[] = [];
  /** Every funnelAsset call throws Prisma's P2021, as before the migration has run. */
  assetTableMissing = false;

  private assetGuard() {
    if (this.assetTableMissing) {
      throw Object.assign(new Error("The table `public.FunnelAsset` does not exist"), {
        code: "P2021",
      });
    }
  }

  /** A ready asset with defaults and a cuid-like id, for tests to push into `funnelAssets`. */
  static asset(over: Partial<FakeDb["funnelAssets"][number]> & { id: string }) {
    return {
      kind: "image" as const,
      contentType: "image/png",
      sizeBytes: 1000,
      key: `funnel-assets/${over.id}.png`,
      status: "ready" as const,
      name: `${over.id}.png`,
      width: 800,
      height: 600,
      createdBy: "user_admin",
      createdAt: new Date("2026-11-01T00:00:00Z"),
      ...over,
    };
  }

  funnelAsset = {
    create: async ({
      data,
    }: {
      data: Omit<FakeDb["funnelAssets"][number], "id" | "status" | "createdAt">;
    }) => {
      this.assetGuard();
      if (this.funnelAssets.some((a) => a.key === data.key)) {
        throw Object.assign(new Error("Unique constraint failed"), { code: "P2002" });
      }
      // Ids sort by creation, like cuids, and differ in more than the last character.
      const row = FakeDb.asset({
        ...data,
        id: `casset${String(this.nextId++).padStart(19, "0")}`,
        status: "pending",
        createdAt: new Date(),
      });
      this.funnelAssets.push(row);
      return row;
    },
    findUnique: async ({ where }: { where: { id: string } }) => {
      this.assetGuard();
      return this.funnelAssets.find((a) => a.id === where.id) ?? null;
    },
    update: async ({
      where,
      data,
    }: {
      where: { id: string };
      data: Partial<FakeDb["funnelAssets"][number]>;
    }) => {
      this.assetGuard();
      const row = this.funnelAssets.find((a) => a.id === where.id);
      if (!row) throw Object.assign(new Error("Record not found"), { code: "P2025" });
      Object.assign(row, data);
      return row;
    },
    /** `status`, optional `kind` and `id: { in }`; newest first (`orderBy: { createdAt: "desc" }`). */
    findMany: async ({
      where,
      take,
    }: {
      where: { status?: "pending" | "ready"; kind?: "image" | "video"; id?: { in: string[] } };
      take?: number;
    }) => {
      this.assetGuard();
      return this.funnelAssets
        .filter(
          (a) =>
            (where.status === undefined || a.status === where.status) &&
            (where.kind === undefined || a.kind === where.kind) &&
            (where.id === undefined || where.id.in.includes(a.id)),
        )
        .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
        .slice(0, take);
    },
  };

  /**
   * Both Prisma transaction forms: an array of (already running) fake ops, or an interactive
   * callback that gets the client. The fake can't roll back — tests don't rely on rollback.
   */
  $transaction = async (arg: Promise<unknown>[] | ((tx: FakeDb) => Promise<unknown>)) =>
    typeof arg === "function" ? arg(this) : Promise.all(arg);

  webhookEvent = {
    /** Mirrors the @@unique([source, eventId]) index: a duplicate throws Prisma's P2002. */
    create: async ({ data }: { data: { source: string; eventId: string; type: string } }) => {
      if (this.webhookEvents.some((e) => e.source === data.source && e.eventId === data.eventId)) {
        throw Object.assign(new Error("Unique constraint failed"), { code: "P2002" });
      }
      this.webhookEvents.push(data);
      return data;
    },
  };

  /** Small content fixture in the shape our `select`s return: 1 free + 1 paid lesson. */
  content = {
    course: { slug: "speak-with-confidence", title: "Speak with Confidence", summary: "S" },
    lessons: [
      {
        slug: "find-your-pace",
        title: "Find your pace",
        order: 1,
        isFree: true,
        videoUrl: null,
        body: "## Pace",
        exercises: [fakeExercise("find-your-pace-read", "read_aloud")],
      },
      {
        slug: "power-of-the-pause",
        title: "The power of the pause",
        order: 2,
        isFree: false,
        videoUrl: "https://example.com/v.mp4",
        body: "## Pauses",
        exercises: [fakeExercise("power-of-the-pause-read", "read_aloud")],
      },
    ],
    baseline: fakeExercise("baseline", "read_aloud") as ReturnType<typeof fakeExercise> | null,
    /** The funnel's speaking checks (`check-<goal>`), standalone like the baseline. */
    speakingChecks: [
      fakeExercise("check-general", "free_speech"),
      fakeExercise("check-job-interviews", "free_speech"),
    ],
    /** Standalone practice exercises (drills, legends, challenges). */
    practice: [
      fakeExercise("drill-topic-coffee", "free_speech"),
      fakeExercise("legend-gettysburg", "read_aloud"),
      fakeExercise("mode-topic", "free_speech"),
    ],
  };

  course = {
    findMany: async () => [
      {
        ...this.content.course,
        lessons: this.content.lessons.map(({ slug, title, order, isFree, exercises }) => ({
          slug,
          title,
          order,
          isFree,
          exercises: exercises.map((e) => ({ slug: e.slug })),
        })),
      },
    ],
  };

  lesson = {
    findUnique: async ({ where }: { where: { slug: string } }) => {
      const lesson = this.content.lessons.find((l) => l.slug === where.slug);
      if (!lesson) return null;
      const { slug, title } = this.content.course;
      return { ...lesson, course: { slug, title } };
    },
  };

  /** Finds an exercise by id, with its lesson's `isFree` (null lesson = baseline). */
  private findExercise(id: string) {
    for (const lesson of this.content.lessons) {
      const exercise = lesson.exercises.find((e) => e.id === id);
      if (exercise) return { ...exercise, lesson: { isFree: lesson.isFree } };
    }
    const standalone = [
      this.content.baseline,
      ...this.content.speakingChecks,
      ...this.content.practice,
    ].find((e) => e?.id === id);
    return standalone ? { ...standalone, lesson: null } : null;
  }

  exercise = {
    findUnique: async ({ where }: { where: { slug?: string; id?: string } }) => {
      if (where.id !== undefined) return this.findExercise(where.id);
      if (where.slug === "baseline") return this.content.baseline;
      return (
        [...this.content.speakingChecks, ...this.content.practice].find(
          (e) => e.slug === where.slug,
        ) ?? null
      );
    },
    /**
     * Two shapes: standalone exercises whose slug starts with one of the `OR` prefixes (practice
     * modes), or every exercise with at least one attempt matching `attempts.some` (Path
     * progress), each once.
     */
    findMany: async ({
      where,
    }: {
      where:
        | { OR: { slug: { startsWith: string } }[] }
        | { attempts: { some: { userId: string; status: Attempt["status"] } } };
    }) => {
      if ("OR" in where) {
        return this.content.practice.filter((e) =>
          where.OR.some((condition) => e.slug.startsWith(condition.slug.startsWith)),
        );
      }
      const { userId, status } = where.attempts.some;
      const all = [
        ...this.content.lessons.flatMap((lesson) => lesson.exercises),
        ...(this.content.baseline ? [this.content.baseline] : []),
        ...this.content.speakingChecks,
        ...this.content.practice,
      ];
      return all.filter((exercise) =>
        this.attempts.some(
          (a) => a.exerciseId === exercise.id && a.userId === userId && a.status === status,
        ),
      );
    },
  };

  /** Gives the (already provisioned) user an active Pro subscription. */
  makePro(userId: string) {
    this.subscriptions.push({
      userId,
      funnelSessionId: null,
      plan: "pro",
      status: "active",
      currentPeriodEnd: null,
      source: "paddle",
      providerCustomerId: "ctm_test",
      providerSubscriptionId: `sub_manual_${userId}`,
      lastEventAt: null,
      updatedAt: new Date(),
    });
  }

  // Structural fake: only the members above exist. The cast is the one deliberate escape
  // hatch from strict typing, confined to tests.
  asClient(): DbClient {
    return this as unknown as DbClient;
  }
}

/** Fake identity provider: token "valid:<clerkUserId>" is valid, anything else is rejected. */
export class FakeAuth implements AuthProvider {
  emailLookups = 0;
  failEmailLookup = false;

  async verifySessionToken(token: string) {
    if (!token.startsWith("valid:")) throw new Error("invalid token");
    return { clerkUserId: token.slice("valid:".length) };
  }

  async getPrimaryEmail(clerkUserId: string) {
    this.emailLookups++;
    if (this.failEmailLookup) throw new Error("Clerk API down");
    return `${clerkUserId}@example.com`;
  }

  /** Clerk display names by user id; a missing id has no name (null). */
  displayNames = new Map<string, string | null>();
  nameLookups = 0;
  failNameLookup = false;

  async getDisplayName(clerkUserId: string) {
    this.nameLookups++;
    if (this.failNameLookup) throw new Error("Clerk API down");
    return this.displayNames.get(clerkUserId) ?? null;
  }
}

/** In-memory "bucket": tests put objects in `objects` to simulate a finished browser upload. */
export class FakeStorage implements Storage {
  objects = new Map<string, number>(); // key → size in bytes
  uploads: {
    key: string;
    contentType: string;
    size?: { minBytes: number; maxBytes: number };
  }[] = [];

  async createUpload(
    key: string,
    contentType: string,
    size?: { minBytes: number; maxBytes: number },
  ): Promise<PresignedUpload> {
    this.uploads.push({ key, contentType, ...(size && { size }) });
    return {
      url: "https://s3.example.com/test-bucket",
      fields: { key, "Content-Type": contentType, Policy: "signed-policy" },
      maxBytes: size?.maxBytes ?? 10 * 1024 * 1024,
      expiresAt: new Date(Date.now() + 300_000).toISOString(),
    };
  }

  async getObjectSize(key: string) {
    return this.objects.get(key) ?? null;
  }

  submitted: string[] = []; // keys whose "pending" tag was removed

  async markSubmitted(key: string) {
    this.submitted.push(key);
  }

  /** A stand-in for a pre-signed GET: the key and expiry, readable by tests. */
  async createDownloadUrl(key: string, expiresInSec: number) {
    return `https://s3.example.com/test-bucket/${key}?expires=${expiresInSec}`;
  }
}

/**
 * Payment provider fake. A webhook "verifies" when the paddle-signature header is "valid"; the
 * body is then our normalized event as JSON (the real Paddle parsing is unit-tested separately).
 */
export class FakePayments implements PaymentProvider {
  constructor(readonly source: "paddle" | "stripe" = "paddle") {}
  /** Prices Paddle "has": active and recurring unless a test says otherwise. */
  prices = new Map<string, Awaited<ReturnType<PaymentProvider["describePrice"]>>>([
    ["pri_test_monthly", { billing: { interval: "month", frequency: 1 }, trial: null }],
  ]);
  /** Discounts Paddle "has" that can be used at checkout. */
  discounts = new Set<string>();
  /** Every checkout opened, for tests to inspect (Stripe's buyer and return URLs). */
  checkouts: {
    buyer: { userId: string | null; email: string | null; funnelSessionId: string | null };
    sale: { priceId: string; discountId: string | null };
    urls: { success: string; cancel: string };
  }[] = [];
  async createCheckout(
    buyer: { userId: string | null; email: string | null; funnelSessionId: string | null },
    sale: { priceId: string; discountId: string | null },
    urls: { success: string; cancel: string },
  ) {
    this.checkouts.push({ buyer, sale, urls });
    if (this.source === "stripe") {
      return { provider: "stripe" as const, url: "https://checkout.stripe.com/c/pay/cs_test" };
    }
    if (!buyer.userId) throw new Error("Paddle checkout needs an account");
    return {
      priceId: sale.priceId,
      discountId: sale.discountId,
      customData: { userId: buyer.userId },
      customerEmail: buyer.email,
    };
  }
  /** Stripe's quote: the price as a test sets it (Paddle's pages ask Paddle.js). */
  quotes = new Map<string, Awaited<ReturnType<PaymentProvider["quote"]>>>();
  async quote(priceId: string) {
    return this.source === "stripe" ? (this.quotes.get(priceId) ?? null) : null;
  }
  async describePrice(priceId: string) {
    return this.prices.get(priceId) ?? null;
  }
  async discountUsable(discountId: string) {
    return this.discounts.has(discountId);
  }
  async getPortalUrl({ providerCustomerId }: { providerCustomerId: string }, _returnUrl: string) {
    return `https://sandbox-customer-portal.paddle.com/${providerCustomerId}`;
  }
  async verifyAndParseWebhook(rawBody: string, headers: Record<string, unknown>) {
    if (headers[`${this.source}-signature`] !== "valid") throw new WebhookSignatureError();
    const event = JSON.parse(rawBody) as NormalizedEvent & { occurredAt: string };
    const occurredAt = new Date(event.occurredAt);
    if (event.kind === "ignored") return { ...event, occurredAt };
    return {
      ...event,
      occurredAt,
      subscription: {
        ...event.subscription,
        funnelSessionId: event.subscription.funnelSessionId ?? null,
        currentPeriodEnd: event.subscription.currentPeriodEnd
          ? new Date(event.subscription.currentPeriodEnd)
          : null,
      },
    };
  }
}

/** Bot check: tokens equal to "human" pass. */
export class FakeBotCheck implements BotCheck {
  async verify(token: string) {
    return token === "human";
  }
}

/** In-memory counter with the same semantics as the Redis limiter (no expiry needed in tests). */
export class FakeRateLimiter implements RateLimiter {
  counts = new Map<string, number>();
  async hit(key: string, limit: number) {
    const count = (this.counts.get(key) ?? 0) + 1;
    this.counts.set(key, count);
    return count <= limit;
  }
}

export class FakeQueue implements AnalysisQueue {
  enqueued: string[] = [];
  failNext = false;

  requestIds: (string | undefined)[] = [];

  async enqueueAnalysis(attemptId: string, requestId?: string) {
    this.requestIds.push(requestId);
    if (this.failNext) {
      this.failNext = false;
      throw new Error("Redis unavailable");
    }
    // Mirrors BullMQ's jobId dedup: adding an existing id is a no-op.
    if (!this.enqueued.includes(attemptId)) this.enqueued.push(attemptId);
  }

  async close() {}
}

export function buildTestServer(
  opts: {
    db?: FakeDb;
    auth?: FakeAuth;
    storage?: FakeStorage;
    queue?: FakeQueue;
    rateLimiter?: FakeRateLimiter;
    /** null = billing not configured. Default: a FakePayments. */
    payments?: PaymentProvider | null;
    /** Override env values (e.g. low rate limits). */
    env?: Partial<Env>;
    logStream?: Writable;
    events?: AttemptEventHub;
  } = {},
) {
  const db = opts.db ?? new FakeDb();
  const auth = opts.auth ?? new FakeAuth();
  const up = async () => {};
  return buildServer({
    env: { ...testEnv, ...opts.env },
    ...(opts.logStream && { logStream: opts.logStream }),
    db: db.asClient(),
    auth,
    storage: opts.storage ?? new FakeStorage(),
    queue: opts.queue ?? new FakeQueue(),
    botCheck: new FakeBotCheck(),
    rateLimiter: opts.rateLimiter ?? new FakeRateLimiter(),
    locks: createInMemoryKeyedLock(),
    attemptEvents: opts.events ?? createAttemptEventHub(),
    payments: opts.payments === undefined ? new FakePayments() : opts.payments,
    healthChecks: { db: up, redis: up },
    funnelInsights: new FakeFunnelInsights(db),
  });
}

/** The insights' counts over the fake DB's arrays, with the same meaning as the SQL. */
export class FakeFunnelInsights implements FunnelInsightsRepo {
  constructor(private readonly db: FakeDb) {}

  async counts(
    funnelId: string,
    since: Date,
    splitIds: readonly string[],
  ): Promise<FunnelInsightsCounts> {
    if (this.db.missingHopsTable) {
      throw Object.assign(new Error("The table `FunnelHop` does not exist"), { code: "P2021" });
    }
    const hops = this.db.funnelHops.filter((h) => h.funnelId === funnelId && h.createdAt >= since);
    const distinct = (rows: typeof hops) => new Set(rows.map((h) => h.visitId)).size;
    const groups = <K extends string>(key: (h: (typeof hops)[number]) => K) => {
      const out = new Map<K, typeof hops>();
      for (const hop of hops) out.set(key(hop), [...(out.get(key(hop)) ?? []), hop]);
      return out;
    };
    const session = (id: string | null) => this.db.funnelSessions.find((s) => s.id === id);
    const paid = (userId: string | null | undefined) =>
      userId != null && this.db.subscriptions.some((s) => s.userId === userId && s.plan === "pro");

    const edges = [...groups((h) => `${h.from}\u0000${h.exit}\u0000${h.to}`).values()].map(
      (rows) => {
        const [first] = rows;
        return {
          from: first?.from ?? "",
          exit: first?.exit ?? "",
          to: first?.to ?? "",
          sessions: rows.length,
        };
      },
    );
    const branches = [...groups((h) => `${h.from}\u0000${h.exit}`).entries()].flatMap(
      ([key, rows]) => {
        const [node = "", branch = ""] = key.split("\u0000");
        if (!splitIds.includes(node)) return [];
        // One row per visit; its session is gone (null) once the cleanup deleted it.
        const visits = [...new Map(rows.map((h) => [h.visitId, h.sessionId])).values()];
        return [
          {
            node,
            branch,
            visitors: visits.length,
            signups: visits.filter((id) => session(id)?.userId != null).length,
            purchases: visits.filter((id) => paid(session(id)?.userId)).length,
          },
        ];
      },
    );
    return {
      sessions: distinct(hops),
      nodes: [...groups((h) => h.to).entries()].map(([to, rows]) => ({
        to,
        sessions: distinct(rows),
      })),
      edges,
      branches,
    };
  }
}

/** JSON with object keys sorted, to compare JSON values as Postgres compares jsonb. */
function sortedJson(value: unknown): string {
  return JSON.stringify(value, (_key, v: unknown) =>
    v && typeof v === "object" && !Array.isArray(v)
      ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => a.localeCompare(b)))
      : v,
  );
}
