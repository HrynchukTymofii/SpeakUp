"use client";

import { createContext, useContext, type ReactNode } from "react";
import { PRICE_SETS } from "@/config/funnel";
import type { PricePlan } from "@/services/types";

/** Paywall plans, loaded on the server (Stripe when STRIPE_SECRET_KEY is set) and handed down from the page. */
const Plans = createContext<PricePlan[]>(PRICE_SETS.control);

export function PlansProvider({ plans, children }: { plans: PricePlan[]; children: ReactNode }) {
  return <Plans.Provider value={plans}>{children}</Plans.Provider>;
}

export const usePlans = () => useContext(Plans);
