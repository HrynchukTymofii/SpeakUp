import type { SessionSplits } from "@speakup/shared";
import type { BlockFunnelDefinition } from "../core/graph";
import { drawSplits, newSessionId, readStoredSession, type StoredSession } from "../core/session";
import { nextScreen, screenOf, startScreen } from "../core/walk";

/**
 * The player's state for one visitor, kept in the browser's storage under a key the app picks
 * (so two funnels, or two apps on one domain, never share a run). An external store, read with
 * `useSyncExternalStore`: the server render and the first client render agree (the server
 * snapshot), and the stored run takes over right after.
 */

export interface PlayerSnapshot {
  session: StoredSession;
  /** The session's draw for every split (session.ts `drawSplits`). */
  splits: SessionSplits;
}

/** The bit of `Storage` the store uses (localStorage, or a stand-in in tests). */
export type SessionStorage = Pick<Storage, "getItem" | "setItem" | "removeItem">;

export interface PlayerStoreOptions {
  /** Defaults to the browser's localStorage (none on the server or when it's blocked). */
  storage?: SessionStorage;
  /** Split branches forced by the app's demo tools (`?split=`); see `drawSplits`. */
  splitOverrides?: SessionSplits;
  /**
   * A stored run last saved longer ago than this (ms) starts over, as does one saved without a
   * time; none: runs never expire.
   */
  maxAgeMs?: number;
}

export interface PlayerStore {
  subscribe: (listener: () => void) => () => void;
  /** The visitor's run (loaded from storage on first read). */
  get: () => PlayerSnapshot;
  /** What the server renders: a new run on the start screen, the same every time. */
  getServer: () => PlayerSnapshot;
  /** Changes the run and saves it. */
  update: (change: (session: StoredSession) => StoredSession) => void;
}

/** A Storage that keeps values in memory (tests, or when the browser's storage is blocked). */
export function memoryStorage(): SessionStorage {
  const values = new Map<string, string>();
  return {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => void values.set(key, value),
    removeItem: (key) => void values.delete(key),
  };
}

function browserStorage(): SessionStorage | undefined {
  try {
    return typeof window === "undefined" ? undefined : window.localStorage;
  } catch {
    // Storage can throw when it's blocked (some private modes, sandboxed frames).
    return undefined;
  }
}

/** The id the server snapshot uses; never saved, since the browser makes its own. */
const SERVER_SESSION_ID = "server-render";

function freshSession(
  def: BlockFunnelDefinition,
  sessionId: string,
  overrides: SessionSplits | undefined,
): PlayerSnapshot {
  const splits = drawSplits(def, sessionId, overrides);
  const start = startScreen(def, { answers: {}, path: [], splits });
  return {
    session: { sessionId, answers: {}, path: start ? [start.id] : [], pressed: {} },
    splits,
  };
}

/**
 * The stored path replayed from the start: each screen must be where the walk leads from the one
 * before, with the stored answers and pressed exits. A published change (a screen removed, an
 * edge moved) cuts the path where it stops matching; the visitor resumes there.
 */
function replay(def: BlockFunnelDefinition, session: StoredSession, splits: SessionSplits) {
  const { answers, pressed, path } = session;
  const kept: string[] = [];
  const first = startScreen(def, { answers, path: [], splits, pressed });
  if (!first || first.id !== path[0]) return kept;
  kept.push(first.id);
  for (const id of path.slice(1)) {
    const at = nextScreen(def, kept[kept.length - 1] ?? "", {
      answers,
      path: kept,
      splits,
      pressed,
    });
    if (at?.id !== id || !screenOf(def, id)) break;
    kept.push(id);
  }
  return kept;
}

/** The stored run, if it is recent enough and still starts where the funnel starts. */
function restore(
  def: BlockFunnelDefinition,
  raw: string | null,
  overrides: SessionSplits | undefined,
  maxAgeMs: number | undefined,
): PlayerSnapshot | undefined {
  const session = readStoredSession(raw);
  if (!session || session.path.length === 0) return undefined;
  if (maxAgeMs !== undefined) {
    const age = session.updatedAt === undefined ? Infinity : Date.now() - session.updatedAt;
    if (age > maxAgeMs) return undefined;
  }
  const splits = drawSplits(def, session.sessionId, overrides);
  const path = replay(def, session, splits);
  if (path.length === 0) return undefined;
  return { session: { ...session, path }, splits };
}

const stamp = (snapshot: PlayerSnapshot): PlayerSnapshot => ({
  ...snapshot,
  session: { ...snapshot.session, updatedAt: Date.now() },
});

/**
 * The store for funnel `def`, saved under `storageKey`. Apps pass a key that starts with their
 * own prefix (apps/funnel-blocks: `PROGRESS_KEY_PREFIX`, "unmuted-blocks:progress:"), so their
 * "Start over" can clear every run they saved and nothing else.
 */
export function createPlayerStore(
  def: BlockFunnelDefinition,
  storageKey: string,
  options: PlayerStoreOptions = {},
): PlayerStore {
  const { splitOverrides, maxAgeMs } = options;
  const listeners = new Set<() => void>();
  const server = freshSession(def, SERVER_SESSION_ID, splitOverrides);
  let current: PlayerSnapshot | undefined;

  const storage = () => options.storage ?? browserStorage();
  const save = (session: StoredSession) => {
    try {
      storage()?.setItem(storageKey, JSON.stringify(session));
    } catch {
      // Full or blocked storage: the run still works, it just won't survive a reload.
    }
  };

  const get = (): PlayerSnapshot => {
    if (current) return current;
    let raw: string | null = null;
    try {
      raw = storage()?.getItem(storageKey) ?? null;
    } catch {
      raw = null;
    }
    // Loading isn't activity: a restored run keeps its time; a new one is stamped now.
    current =
      restore(def, raw, splitOverrides, maxAgeMs) ??
      stamp(freshSession(def, newSessionId(), splitOverrides));
    save(current.session);
    return current;
  };

  return {
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    get,
    getServer: () => server,
    update(change) {
      const before = get();
      const session = { ...change(before.session), updatedAt: Date.now() };
      current =
        session.sessionId === before.session.sessionId
          ? { session, splits: before.splits }
          : { session, splits: drawSplits(def, session.sessionId, splitOverrides) };
      save(session);
      listeners.forEach((listener) => listener());
    },
  };
}
