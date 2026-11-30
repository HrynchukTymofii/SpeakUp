-- Funnel routing and insights (issue #72, funnel builder phase 7). Expand step only: one column
-- with a constant default (no table rewrite on Postgres 11+) and one new table. The running API
-- never reads either, and the new API doesn't touch them for funnels without A/B splits, so this
-- can run before or after the deploy.
--
-- `FunnelHop` rows go with their session (ON DELETE CASCADE), so the daily cleanup of unclaimed
-- sessions removes their hops too. The start hop is stored as from = '' / exit = '' (not NULL),
-- so the unique key really dedupes it.

-- AlterTable
ALTER TABLE "FunnelSession" ADD COLUMN     "splits" JSONB NOT NULL DEFAULT '{}';

-- CreateTable
CREATE TABLE "FunnelHop" (
    "id" TEXT NOT NULL,
    "sessionId" TEXT NOT NULL,
    "funnelId" TEXT NOT NULL,
    "funnelVersion" INTEGER NOT NULL,
    "from" TEXT NOT NULL,
    "exit" TEXT NOT NULL,
    "to" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FunnelHop_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "FunnelHop_funnelId_createdAt_idx" ON "FunnelHop"("funnelId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "FunnelHop_sessionId_from_exit_to_key" ON "FunnelHop"("sessionId", "from", "exit", "to");

-- AddForeignKey
ALTER TABLE "FunnelHop" ADD CONSTRAINT "FunnelHop_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "FunnelSession"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FunnelHop" ADD CONSTRAINT "FunnelHop_funnelId_fkey" FOREIGN KEY ("funnelId") REFERENCES "Funnel"("id") ON DELETE CASCADE ON UPDATE CASCADE;

