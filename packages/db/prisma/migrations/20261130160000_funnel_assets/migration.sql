-- Uploaded funnel media (issue #72). Expand step only: two new enums and one new table. Nothing
-- existing is altered, so the running API keeps working; until this runs, the new API answers the
-- media routes with 503 and serves no assets.

-- CreateEnum
CREATE TYPE "FunnelAssetKind" AS ENUM ('image', 'video');

-- CreateEnum
CREATE TYPE "FunnelAssetStatus" AS ENUM ('pending', 'ready');

-- CreateTable
CREATE TABLE "FunnelAsset" (
    "id" TEXT NOT NULL,
    "kind" "FunnelAssetKind" NOT NULL,
    "contentType" TEXT NOT NULL,
    "sizeBytes" INTEGER NOT NULL,
    "key" TEXT NOT NULL,
    "status" "FunnelAssetStatus" NOT NULL DEFAULT 'pending',
    "name" TEXT NOT NULL,
    "width" INTEGER,
    "height" INTEGER,
    "createdBy" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FunnelAsset_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "FunnelAsset_key_key" ON "FunnelAsset"("key");

-- CreateIndex
CREATE INDEX "FunnelAsset_status_kind_createdAt_idx" ON "FunnelAsset"("status", "kind", "createdAt");

