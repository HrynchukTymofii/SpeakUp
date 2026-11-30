-- The paywall's countdown (Unmuted v1, #92): when a session's offer ends. Expand only: a new
-- nullable column the running API never reads.
ALTER TABLE "FunnelSession" ADD COLUMN "offerExpiresAt" TIMESTAMP(3);
