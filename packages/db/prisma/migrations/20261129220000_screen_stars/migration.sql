-- Screen library stars (issue #70). Expand step only: one new table with its primary key and FK.
-- No existing table is altered, so the running API keeps working during the deploy; the new API
-- lists no stars (and refuses to star) until this has run.

-- CreateTable
CREATE TABLE "ScreenStar" (
    "funnelId" TEXT NOT NULL,
    "nodeId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ScreenStar_pkey" PRIMARY KEY ("funnelId","nodeId")
);

-- AddForeignKey
ALTER TABLE "ScreenStar" ADD CONSTRAINT "ScreenStar_funnelId_fkey" FOREIGN KEY ("funnelId") REFERENCES "Funnel"("id") ON DELETE CASCADE ON UPDATE CASCADE;
