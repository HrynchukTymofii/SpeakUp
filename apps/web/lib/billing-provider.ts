import { publicEnv } from "@/lib/env";

/** Whether Stripe sells (its hosted checkout page) rather than Paddle (its overlay). */
export const stripeBilling = () => publicEnv.NEXT_PUBLIC_BILLING_PROVIDER === "stripe";
