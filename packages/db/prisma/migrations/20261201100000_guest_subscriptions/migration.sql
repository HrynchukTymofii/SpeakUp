-- Stripe guest checkout (Unmuted v1, #92): a funnel visitor pays before any account exists, so
-- a subscription may wait on its funnel session until the buyer signs up and claims it.
-- Expand only: a column becomes optional and one is added. The running API always sets userId.
ALTER TABLE "Subscription" ALTER COLUMN "userId" DROP NOT NULL;
ALTER TABLE "Subscription" ADD COLUMN "funnelSessionId" TEXT;
CREATE INDEX "Subscription_funnelSessionId_idx" ON "Subscription"("funnelSessionId");
