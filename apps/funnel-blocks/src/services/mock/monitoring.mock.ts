/**
 * MOCK TO BE REPLACED — Error reporting and real-user speed (web vitals).
 *
 * Real integration: Sentry (or similar) for captureException — init it in src/instrumentation-client.ts; send
 * vitals to the same tool or to analytics. Tag every report with { screen, in_app, variants } so in-app-browser
 * problems stand out. Error reporting doesn't use cookies and can run without measurement consent.
 */
import { devlog } from "../devlog";
import type { MonitoringService } from "../types";

export const mockMonitoring: MonitoringService = {
  captureException(error, context) {
    const e =
      error instanceof Error
        ? {
            name: error.name,
            message: error.message,
            stack: error.stack?.split("\n").slice(0, 4).join("\n"),
          }
        : { value: String(error) };
    devlog("monitoring", "exception", { ...e, ...context });
    if (process.env.NODE_ENV !== "production") console.error("[monitoring]", error, context);
  },
  vital(metric, context) {
    devlog("monitoring", `vital ${metric.name}`, {
      value: Math.round(metric.value * 1000) / 1000,
      rating: metric.rating,
      ...context,
    });
  },
};
