-- Funnel presence (issue #66): which admins have a funnel open in the editor. Expand step only:
-- one new table with its primary key, index and FK. No existing table is altered, so the running
-- API keeps working during the deploy; the new API tolerates the table being absent until this runs.

-- CreateTable
CREATE TABLE "FunnelPresence" (
    "funnelId" TEXT NOT NULL,
    "clerkUserId" TEXT NOT NULL,
    "displayName" TEXT NOT NULL,
    "lastSeenAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "FunnelPresence_pkey" PRIMARY KEY ("funnelId","clerkUserId")
);

-- CreateIndex
CREATE INDEX "FunnelPresence_lastSeenAt_idx" ON "FunnelPresence"("lastSeenAt");

-- AddForeignKey
ALTER TABLE "FunnelPresence" ADD CONSTRAINT "FunnelPresence_funnelId_fkey" FOREIGN KEY ("funnelId") REFERENCES "Funnel"("id") ON DELETE CASCADE ON UPDATE CASCADE;

