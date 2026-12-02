/**
 * MOCK TO BE REPLACED — Account handoff to the Unmuted app.
 *
 * Real integration: POST /api/account/password { email, password, subscriptionId } — the account was created by the
 * Stripe webhook; this sets its first password and returns a one-time login link for the app.
 * The mock returns the app's documented funnel entry (app INTEGRATION.md #4):
 *   {APP_URL}/welcome?ref=<subscription> (APP_URL in lib/handoff.ts)
 */
import type { AccountService } from "../types";
import { devlog } from "../devlog";
import { delay } from "./delay";

export const mockAccount: AccountService = {
  async setPassword({ email, password, subscriptionId }) {
    await delay(500);
    if (password.length < 8) return { ok: false, message: "Use at least 8 characters." };
    devlog("api", "POST /api/account/password", { email, subscriptionId, password: "••••" });
    return { ok: true, appUrl: "" }; // the caller builds the app URL from APP_URL
  },
};
