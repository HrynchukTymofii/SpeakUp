-- Funnel routing and insights (issue #72, funnel builder phase 7). Expand step only: one column
-- with a constant default (no table rewrite on Postgres 11+) and one new table. The running API
-- never reads either. The new API doesn't touch them for funnels without A/B splits (Postgres
-- fills the default: Prisma leaves the column out of its INSERTs), so it keeps working in the
-- minutes between `cdk deploy` and this migration (MigrateCommand runs the image the deploy
-- builds). Run it before publishing a funnel that has a split.
--
-- `FunnelHop` rows outlive their session: when the daily cleanup deletes an unclaimed session,
-- `sessionId` is set to NULL (ON DELETE SET NULL) and `visitId`, the session's id copied, keeps
-- counting the visit once in the insights. They go with their funnel (ON DELETE CASCADE). The
-- start hop is stored as from = '' / exit = '' (not NULL), so the unique key really dedupes it.

-- AlterTable
ALTER TABLE "FunnelSession" ADD COLUMN     "splits" JSONB NOT NULL DEFAULT '{}'::jsonb;

-- CreateTable
CREATE TABLE "FunnelHop" (
    "id" TEXT NOT NULL,
    "sessionId" TEXT,
    "visitId" TEXT NOT NULL,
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
CREATE INDEX "FunnelHop_sessionId_idx" ON "FunnelHop"("sessionId");

-- CreateIndex
CREATE UNIQUE INDEX "FunnelHop_visitId_from_exit_to_key" ON "FunnelHop"("visitId", "from", "exit", "to");

-- AddForeignKey
ALTER TABLE "FunnelHop" ADD CONSTRAINT "FunnelHop_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "FunnelSession"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FunnelHop" ADD CONSTRAINT "FunnelHop_funnelId_fkey" FOREIGN KEY ("funnelId") REFERENCES "Funnel"("id") ON DELETE CASCADE ON UPDATE CASCADE;

