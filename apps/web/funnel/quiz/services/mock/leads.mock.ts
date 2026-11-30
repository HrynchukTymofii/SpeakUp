/**
 * MOCK TO BE REPLACED — Leads & quiz answers.
 *
 * Real integration:
 *  - saveLead → POST /api/leads { email, sessionId, answers, profile, attribution } → { leadId }.
 *    Store the answers server-side: the app's /welcome reads them by checkout ref (app INTEGRATION.md #4),
 *    and abandoned-quiz emails need them. Add the lead to your ESP (only marketing if consent is given).
 *  - setMarketingConsent → PATCH /api/leads/:id { marketing } (double opt-in where required, e.g. EU).
 *  - saveProgress → optional, POST /api/quiz/progress (beacon, debounced) for funnel drop-off analytics.
 */
import type { LeadsService } from "../types";
import { devlog } from "../devlog";
import { delay, rid } from "./delay";

let progressTimer: ReturnType<typeof setTimeout> | null = null;

export const mockLeads: LeadsService = {
  async saveLead(input) {
    await delay(400);
    const leadId = rid("lead");
    devlog("api", "POST /api/leads", { ...input, email: input.email, leadId });
    return { leadId };
  },
  async setMarketingConsent(leadId, optIn) {
    devlog("api", "PATCH /api/leads/:id", { leadId, marketing: optIn });
    await delay(100);
  },
  saveProgress(sessionId, screen, answers) {
    if (progressTimer) clearTimeout(progressTimer);
    progressTimer = setTimeout(
      () =>
        devlog("api", "beacon /api/quiz/progress", {
          sessionId,
          screen,
          answered: Object.keys(answers).length,
        }),
      800,
    );
  },
};
