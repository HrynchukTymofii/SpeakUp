import { SessionSplitsSchema, type SessionSplits } from "@speakup/shared";

/**
 * The `?split=node:branch,…` demo tool: forces A/B split branches so each can be checked by hand.
 * Only with DEMO_TOOLS (never on production); a value that isn't a list of graph ids is ignored
 * whole (Zod checks it, as any URL input). The player uses a forced branch only if it names a
 * branch of that split.
 */
export function splitOverrides(search: string, demoTools: boolean): SessionSplits | undefined {
  if (!demoTools) return undefined;
  const raw = new URLSearchParams(search).get("split");
  if (!raw) return undefined;
  const pairs = raw.split(",").map((pair) => pair.split(":"));
  if (pairs.some((pair) => pair.length !== 2)) return undefined;
  const parsed = SessionSplitsSchema.safeParse(Object.fromEntries(pairs));
  return parsed.success ? parsed.data : undefined;
}
