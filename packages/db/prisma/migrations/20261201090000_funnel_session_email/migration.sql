-- Unmuted v1 email gate: the visitor's email before the paywall, on the guest session.
-- Nullable, no default: expand only, so the running API version is unaffected.
ALTER TABLE "FunnelSession" ADD COLUMN "email" TEXT;
ALTER TABLE "FunnelSession" ADD COLUMN "marketingOptIn" BOOLEAN;
ALTER TABLE "FunnelSession" ADD COLUMN "emailAt" TIMESTAMP(3);
