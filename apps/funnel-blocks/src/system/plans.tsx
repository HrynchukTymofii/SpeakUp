"use client";

import { createContext, useContext, type ReactNode } from "react";
import { PRICE_SETS } from "@/config/funnel";
import type { PricePlan } from "@/services/types";

/**
 * Paywall plans, loaded on the server (Stripe when STRIPE_SECRET_KEY is set, lib/stripe-plans.ts) and handed down
 * from the page: wrap the player in PlansProvider. System screens get only the session through their props, so the
 * plans come through context. Without a provider the configured control set shows.
 */
const Plans = createContext<PricePlan[]>(PRICE_SETS.control);

export function PlansProvider({ plans, children }: { plans: PricePlan[]; children: ReactNode }) {
  return <Plans.Provider value={plans}>{children}</Plans.Provider>;
}

export const usePlans = () => useContext(Plans);
