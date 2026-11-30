/**
 * In-memory log of everything the mocks and the deferred Pixel "sent", shown in the ?debug=1 panel and the console
 * (development only). Real implementations don't need to write here.
 */
import { DEMO_TOOLS } from "@/funnel/quiz/config/funnel";
export interface DevLogEntry {
  at: number;
  channel: "pixel" | "capi" | "stripe" | "api" | "analytics" | "monitoring";
  name: string;
  payload: unknown;
}

const log: DevLogEntry[] = [];
const subs = new Set<() => void>();

// QA and end-to-end tests read the log from the page (only where demo tools are on).
if (typeof window !== "undefined" && DEMO_TOOLS)
  (window as unknown as { __devlog: DevLogEntry[] }).__devlog = log;

export function devlog(channel: DevLogEntry["channel"], name: string, payload: unknown) {
  log.push({ at: Date.now(), channel, name, payload });
  if (log.length > 300) log.shift();
  if (process.env.NODE_ENV !== "production") console.debug(`[${channel}] ${name}`, payload);
  subs.forEach((s) => s());
}

export function getDevLog(): DevLogEntry[] {
  return log;
}

export function onDevLog(fn: () => void) {
  subs.add(fn);
  return () => {
    subs.delete(fn);
  };
}
