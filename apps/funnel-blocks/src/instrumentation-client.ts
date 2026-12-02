/**
 * Runs before the app becomes interactive: catch errors that happen outside React (event handlers, timers,
 * promises, third-party scripts) and report them. Replace the mock in services/index.ts with Sentry (or similar).
 */
import { services } from "@/services";

try {
  window.addEventListener("error", (e) => {
    // Cross-origin script errors arrive without details; they are noise.
    if (!e.error && e.message === "Script error.") return;
    services.monitoring.captureException(e.error ?? e.message, {
      source: "window.onerror",
      file: e.filename,
      line: e.lineno,
    });
  });
  window.addEventListener("unhandledrejection", (e) => {
    services.monitoring.captureException(e.reason, { source: "unhandledrejection" });
  });
} catch {
  /* never let monitoring break the page */
}
