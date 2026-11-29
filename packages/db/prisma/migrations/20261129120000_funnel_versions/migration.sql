-- Immutable funnel versions (issue #67). Expand step only: one new table with its primary key and
-- FK. No existing table is altered, so the running API keeps working during the deploy.

-- CreateTable
CREATE TABLE "FunnelVersion" (
    "funnelId" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "definition" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FunnelVersion_pkey" PRIMARY KEY ("funnelId","version")
);

-- AddForeignKey
ALTER TABLE "FunnelVersion" ADD CONSTRAINT "FunnelVersion_funnelId_fkey" FOREIGN KEY ("funnelId") REFERENCES "Funnel"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Backfill: the live revision of every funnel that has been published (it has screens). Earlier
-- revisions were overwritten in place before this table existed, so they can't be recovered.
INSERT INTO "FunnelVersion" ("funnelId", "version", "definition", "createdAt")
SELECT "id", "version", "definition", "updatedAt"
FROM "Funnel"
WHERE jsonb_typeof("definition"->'steps') = 'array'
  AND jsonb_array_length("definition"->'steps') > 0
ON CONFLICT DO NOTHING;
