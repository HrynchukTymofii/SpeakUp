import {
  FUNNEL_MAX_NODES,
  FunnelSessionAnswersSchema,
  FunnelStepIdSchema,
  isBlockScreen,
  isSplitNode,
  pickSplitBranch,
  type FunnelAnswerValue,
  type SessionSplits,
} from "@speakup/shared";
import { z } from "zod";
import type { BlockFunnelDefinition } from "./graph";

/**
 * One visitor's session in the browser: its id, its A/B split draws and what it stores between
 * visits. Until the API serves block funnels (SPEC §12, phase 4) splits are drawn here, from the
 * session id, so a reload or a second tab always lands on the same branch.
 */

/** A new session id (random, so draws can't be guessed or picked). */
export function newSessionId(): string {
  return crypto.randomUUID();
}

/**
 * A whole number from 0 to 99 for split `nodeId` of session `sessionId`: the same for the same
 * pair, spread evenly over sessions. FNV-1a, then a murmur3 finalizer so ids that differ only in
 * their last characters still spread over every roll.
 */
export function splitRoll(sessionId: string, nodeId: string): number {
  let hash = 0x811c9dc5;
  for (const char of `${sessionId}:${nodeId}`) {
    hash ^= char.codePointAt(0) ?? 0;
    hash = Math.imul(hash, 0x01000193);
  }
  hash ^= hash >>> 16;
  hash = Math.imul(hash, 0x85ebca6b);
  hash ^= hash >>> 13;
  hash = Math.imul(hash, 0xc2b2ae35);
  hash ^= hash >>> 16;
  return (hash >>> 0) % 100;
}

/**
 * The branch of every split of `def` for this session: `overrides` that name a branch of their
 * split win (the app allows them only with its demo tools on, `?split=`), the rest are drawn
 * with `splitRoll` against the branches' weights.
 */
export function drawSplits(
  def: BlockFunnelDefinition,
  sessionId: string,
  overrides: SessionSplits = {},
): SessionSplits {
  const out: SessionSplits = {};
  for (const [id, node] of Object.entries(def.nodes)) {
    if (isBlockScreen(node) || !isSplitNode(node)) continue;
    const wanted = Object.hasOwn(overrides, id) ? overrides[id] : undefined;
    out[id] = node.content.branches.some((branch) => branch.id === wanted)
      ? (wanted ?? "")
      : pickSplitBranch(node, splitRoll(sessionId, id));
  }
  return out;
}

/** What the player keeps between visits (local storage is a boundary: read it with Zod). */
export const StoredSessionSchema = z.object({
  sessionId: z.string().min(8).max(64),
  answers: FunnelSessionAnswersSchema,
  path: z.array(FunnelStepIdSchema).max(FUNNEL_MAX_NODES),
  /** The exit button pressed on a screen, by screen id (walk.ts `WalkState.pressed`). */
  pressed: z.record(FunnelStepIdSchema, z.string().regex(/^[a-z0-9-]{1,64}$/)).default({}),
  /** When it was last saved (ms since the epoch), so an old run can expire. */
  updatedAt: z.number().int().nonnegative().optional(),
});
export type StoredSession = z.infer<typeof StoredSessionSchema>;

/** A stored session from its raw JSON; undefined for nothing, bad JSON or a wrong shape. */
export function readStoredSession(raw: string | null | undefined): StoredSession | undefined {
  if (!raw) return undefined;
  try {
    const parsed = StoredSessionSchema.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : undefined;
  } catch {
    return undefined;
  }
}

/** What the player reports (the app sends it to its tracking). */
export type FunnelPlayerEvent =
  | { type: "screen_viewed"; nodeId: string; variantId: string | undefined }
  | { type: "answer"; nodeId: string; key: string; value: FunnelAnswerValue }
  | { type: "exit"; nodeId: string; exit: string; to: string | undefined };
