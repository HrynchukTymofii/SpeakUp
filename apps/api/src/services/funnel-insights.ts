import { Prisma, type DbClient } from "@speakup/db";

/** Counts behind the funnel insights, over one funnel's FunnelHop rows since a date. */
export interface FunnelInsightsCounts {
  /** Distinct sessions that walked any wire. */
  sessions: number;
  /** Distinct sessions that reached each node (`to`). */
  nodes: { to: string; sessions: number }[];
  /** Sessions per wire; the start is `from` = "" and `exit` = "". */
  edges: { from: string; exit: string; to: string; sessions: number }[];
  /** Per branch (`exit`) of each split asked for (`node`): who went that way and what they did. */
  branches: {
    node: string;
    branch: string;
    visitors: number;
    signups: number;
    purchases: number;
  }[];
}

/**
 * Where the insights' numbers come from. An interface so route tests count over the fake DB's
 * arrays; the SQL below is the real one.
 */
export interface FunnelInsightsRepo {
  counts(funnelId: string, since: Date, splitIds: readonly string[]): Promise<FunnelInsightsCounts>;
}

/**
 * The counts in SQL: distinct visits (`visitId`, the session's id, kept after the session is
 * deleted) over the funnel's rows in the range (the (funnelId, createdAt) index). A wire's rows
 * are already one per visit (the unique key), so a plain count is distinct there. A sign-up is a
 * claimed session; a purchase, a claimed session whose account has a Pro subscription (any
 * status: it bought, even if it later cancelled). A hop whose session the cleanup deleted
 * (`sessionId` NULL) was never claimed: it counts as a visitor only.
 */
export function createPrismaFunnelInsightsRepo(db: DbClient): FunnelInsightsRepo {
  return {
    async counts(funnelId, since, splitIds) {
      const inRange = Prisma.sql`h."funnelId" = ${funnelId} AND h."createdAt" >= ${since}`;
      const branches =
        splitIds.length === 0
          ? Promise.resolve([])
          : db.$queryRaw<FunnelInsightsCounts["branches"]>`
              SELECT h."from" AS node, h."exit" AS branch,
                COUNT(DISTINCT h."visitId")::int AS visitors,
                COUNT(DISTINCT h."visitId") FILTER (WHERE s."userId" IS NOT NULL)::int
                  AS signups,
                COUNT(DISTINCT h."visitId") FILTER (WHERE paid."userId" IS NOT NULL)::int
                  AS purchases
              FROM "FunnelHop" h
              LEFT JOIN "FunnelSession" s ON s."id" = h."sessionId"
              LEFT JOIN (
                SELECT DISTINCT "userId" FROM "Subscription" WHERE "plan" = 'pro'
              ) paid ON paid."userId" = s."userId"
              WHERE ${inRange} AND h."from" IN (${Prisma.join(splitIds)})
              GROUP BY h."from", h."exit"`;
      const [total, nodes, edges, perBranch] = await Promise.all([
        db.$queryRaw<{ sessions: number }[]>`
          SELECT COUNT(DISTINCT h."visitId")::int AS sessions
          FROM "FunnelHop" h WHERE ${inRange}`,
        db.$queryRaw<FunnelInsightsCounts["nodes"]>`
          SELECT h."to", COUNT(DISTINCT h."visitId")::int AS sessions
          FROM "FunnelHop" h WHERE ${inRange}
          GROUP BY h."to"`,
        db.$queryRaw<FunnelInsightsCounts["edges"]>`
          SELECT h."from", h."exit", h."to", COUNT(*)::int AS sessions
          FROM "FunnelHop" h WHERE ${inRange}
          GROUP BY h."from", h."exit", h."to"`,
        branches,
      ]);
      return { sessions: total[0]?.sessions ?? 0, nodes, edges, branches: perBranch };
    },
  };
}
