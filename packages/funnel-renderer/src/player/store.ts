import type { SessionSplits } from "@speakup/shared";
import type { BlockFunnelDefinition } from "../core/graph";
import { drawSplits, newSessionId, readStoredSession, type StoredSession } from "../core/session";
import { screenOf, startScreen } from "../core/walk";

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
 * The stored run, if it still fits the definition: every screen on its path is a screen the
 * funnel has (a published change can remove one; the visitor then starts over).
 */
function restore(
  def: BlockFunnelDefinition,
  raw: string | null,
  overrides: SessionSplits | undefined,
): PlayerSnapshot | undefined {
  const session = readStoredSession(raw);
  if (!session || session.path.length === 0) return undefined;
  if (!session.path.every((id) => screenOf(def, id) !== undefined)) return undefined;
  return { session, splits: drawSplits(def, session.sessionId, overrides) };
}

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
  const { splitOverrides } = options;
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
    current =
      restore(def, raw, splitOverrides) ?? freshSession(def, newSessionId(), splitOverrides);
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
      const session = change(before.session);
      current =
        session.sessionId === before.session.sessionId
          ? { session, splits: before.splits }
          : { session, splits: drawSplits(def, session.sessionId, splitOverrides) };
      save(session);
      listeners.forEach((listener) => listener());
    },
  };
}
