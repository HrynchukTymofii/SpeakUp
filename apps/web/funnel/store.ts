"use client";

import type {
  FunnelAttribution,
  FunnelHop,
  FunnelSessionAnswers,
  SessionSplits,
} from "@speakup/shared";
import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";

/**
 * Funnel state (SPEC §15.3): a Zustand store persisted to localStorage, so a reload — or coming
 * back tomorrow from the same browser — resumes where the visitor left off.
 *
 * The guest token lives only here (localStorage) and in the Authorization header. It is never
 * put in URLs (they end up in history, logs and analytics) and never logged.
 */
export interface FunnelState {
  /** Answers by the funnel's own question keys (definition v2 `question.key`). */
  answers: FunnelSessionAnswers;
  /** Ids of non-question steps that are done (reflections viewed, recording submitted…). */
  completed: string[];
  guestToken: string | null;
  /** The anonymous baseline attempt, once submitted. */
  attemptId: string | null;
  /** True after POST /v1/funnel/claim succeeded for the signed-in user. */
  claimed: boolean;
  /** From the results step: drives the "focus" options and the plan. */
  topIssues: string[];
  baselineScore: number | null;
  /** Node ids the visitor went through, in order (Back pops it, the guard reads it). */
  path: string[];
  /**
   * The branch the API drew for each A/B split of the version played (`FunnelSession.splits`).
   * Null until the API said (the session's creation, or an answers PATCH): navigation waits at a
   * split until then, so a visitor never sees another branch first.
   */
  splits: SessionSplits | null;
  /** Wires walked that the API hasn't stored yet (sent with the next answers PATCH). */
  hops: FunnelHop[];
  /** Every wire queued for this session (`hopKey`), so walking it again doesn't send it again. */
  hopKeys: string[];

  setAnswers: (patch: FunnelSessionAnswers) => void;
  setPath: (path: string[]) => void;
  setSplits: (splits: SessionSplits) => void;
  /** Queues the wires not queued before for this session. */
  queueHops: (hops: readonly FunnelHop[]) => void;
  /** Drops these from the queue once the API took them. */
  hopsSent: (hops: readonly FunnelHop[]) => void;
  markCompleted: (stepId: string) => void;
  setGuestToken: (token: string) => void;
  setAttemptId: (id: string) => void;
  setClaimed: () => void;
  setResultSummary: (summary: { topIssues: string[]; score: number }) => void;
  reset: () => void;

  /** The funnel this state belongs to. The store holds ONE funnel at a time (see enterFunnel). */
  funnelSlug: string | null;
  /**
   * The funnel's content revision (`Funnel.version`) the visitor plays. Once their guest session
   * exists it is pinned: the server checks their answers against that version, so they keep
   * playing it after a publish (FunnelProvider loads it).
   */
  funnelVersion: number | null;
  /** First-touch UTM + referrer host, sent when the guest session is created. */
  attribution: FunnelAttribution | null;

  /**
   * Called when a funnel page opens. A different funnel starts fresh — answers, guest token,
   * attempt and claim all belong to the previous funnel's session. The same funnel keeps the
   * visitor's progress, and the version their session is pinned to (if it has started).
   */
  enterFunnel: (slug: string, version: number) => void;
  /** Keeps the first attribution seen; later visits (other ads, reloads) don't overwrite it. */
  captureAttribution: (attribution: FunnelAttribution | null) => void;
}

/** One wire as a string, to tell wires apart. */
export const hopKey = (hop: FunnelHop) => `${hop.from ?? ""}/${hop.exit ?? ""}/${hop.to}`;

/** The persisted part of the state (everything but the actions). */
type FunnelData = Pick<
  FunnelState,
  | "answers"
  | "completed"
  | "guestToken"
  | "attemptId"
  | "claimed"
  | "topIssues"
  | "baselineScore"
  | "path"
  | "splits"
  | "hops"
  | "hopKeys"
  | "funnelSlug"
  | "funnelVersion"
  | "attribution"
>;

const initial: FunnelData = {
  answers: {},
  completed: [],
  guestToken: null,
  attemptId: null,
  claimed: false,
  topIssues: [],
  baselineScore: null,
  path: [],
  splits: null,
  hops: [],
  hopKeys: [],
  funnelSlug: null,
  funnelVersion: null,
  attribution: null,
};

/**
 * v1 (before funnels lived in the database) only ever held the `/start` funnel, which is the
 * funnel `main` now: keep that visitor's progress instead of resetting it on their next visit.
 * v2 had no `path`: it starts empty, and the engine rebuilds it from the answers (resolvePath).
 */
function migrate(persisted: unknown, version: number): FunnelData {
  const state = (persisted ?? {}) as Partial<FunnelData>;
  if (version < 2)
    return { ...initial, ...state, funnelSlug: "main", funnelVersion: null, attribution: null };
  return { ...initial, ...state };
}

export const useFunnelStore = create<FunnelState>()(
  persist(
    (set, get) => ({
      ...initial,
      setAnswers: (patch) => set((s) => ({ answers: { ...s.answers, ...patch } })),
      setPath: (path) => set({ path }),
      setSplits: (splits) => set({ splits }),
      queueHops: (hops) =>
        set((s) => {
          const keys = new Set(s.hopKeys);
          const fresh = hops.filter((hop) => {
            const key = hopKey(hop);
            if (keys.has(key)) return false;
            keys.add(key);
            return true;
          });
          return fresh.length === 0 ? s : { hops: [...s.hops, ...fresh], hopKeys: [...keys] };
        }),
      hopsSent: (sent) =>
        set((s) => {
          const gone = new Set(sent.map(hopKey));
          return { hops: s.hops.filter((hop) => !gone.has(hopKey(hop))) };
        }),
      markCompleted: (stepId) =>
        set((s) => (s.completed.includes(stepId) ? s : { completed: [...s.completed, stepId] })),
      setGuestToken: (guestToken) => set({ guestToken }),
      setAttemptId: (attemptId) => set({ attemptId }),
      setClaimed: () => set({ claimed: true }),
      setResultSummary: ({ topIssues, score }) => set({ topIssues, baselineScore: score }),
      reset: () => set(initial),
      // One update, so no subscriber ever sees the old funnel's answers under the new slug.
      enterFunnel: (slug, version) => {
        const s = get();
        if (s.funnelSlug !== slug)
          return set({ ...initial, funnelSlug: slug, funnelVersion: version });
        // A started session stays on its version; before that, the visitor gets the one shown.
        if (!s.guestToken || s.funnelVersion === null) set({ funnelVersion: version });
      },
      captureAttribution: (attribution) =>
        set((s) => (s.attribution || !attribution ? s : { attribution })),
    }),
    {
      name: "speakup-funnel",
      version: 3,
      migrate,
      // localStorage can throw (private mode, blocked storage); Zustand then just keeps state
      // in memory for this tab — the funnel still works, it only won't survive a reload.
      storage: createJSONStorage(() => localStorage),
    },
  ),
);
