"use client";

import { FUNNEL_HOPS_MAX, type FunnelSessionAnswers } from "@speakup/shared";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { create } from "zustand";
import { ApiClientError } from "@/lib/api";
import { installHref } from "@/lib/pwa/install-href";
import { setUserProperties, track } from "./analytics";
import { funnelApi } from "./api";
import { NO_BACK_STEP_TYPES, PROGRESS_STEP_TYPES } from "./config";
import { useFunnel } from "./funnel-context";
import {
  canOpen,
  contextOf,
  furthestAllowed,
  nextNode,
  nodeOf,
  pathAt,
  previousNode,
  progressOf,
  resolvePath,
  sectionProgressOf,
  shownVariant,
  awaitsDraws,
  walkFrom,
  type EngineState,
} from "./engine";
import { useFunnelStore, type FunnelState } from "./store";
import { FunnelScreen } from "./templates";

/**
 * The engine's view of the store. A test run's session counts nowhere and draws nothing, so its
 * splits never wait: each takes its first branch.
 */
const engineState = (s: FunnelState, testRun = false): EngineState => ({
  answers: s.answers,
  topIssues: s.topIssues,
  completed: s.completed,
  attemptId: s.attemptId,
  claimed: s.claimed,
  path: s.path,
  splits: testRun ? (s.splits ?? {}) : s.splits,
});

/**
 * Which way the last navigation went, so the next step slides in from the right (forward) or the
 * left (back). Set in the click handlers; not persisted (it only matters for the next animation).
 */
const useSlideDirection = create<{
  dir: "forward" | "back";
  set: (dir: "forward" | "back") => void;
}>((set) => ({ dir: "forward", set: (dir) => set({ dir }) }));

/**
 * Creates the guest session on the first visit (SPEC §15.3: "create the funnel session on step 1"),
 * tagged with the funnel shown and the first-touch attribution the FunnelProvider captured.
 * One request even if several components mount at once; retried a few times if the API is down,
 * without ever blocking the questions.
 */
let creatingSession: Promise<void> | null = null;
function useGuestSession() {
  const { slug, version, testRun } = useFunnel();
  const token = useFunnelStore((s) => s.guestToken);
  const [failures, setFailures] = useState(0);
  useEffect(() => {
    if (token) return;
    if (failures > 5) {
      // Offline: no draws will come. A split then takes its first branch rather than wait.
      const store = useFunnelStore.getState();
      if (store.splits === null) store.setSplits({});
      return;
    }
    const retry = setTimeout(
      () => {
        const { attribution } = useFunnelStore.getState();
        // A test run's session isn't linked to the funnel, so it never counts in its numbers
        // (a draft's screens would otherwise be counted under the live version).
        creatingSession ??= funnelApi
          .createSession(
            testRun ? {} : { funnel: { slug, version }, ...(attribution ? { attribution } : {}) },
          )
          .then(({ token: t, splits }) => {
            const store = useFunnelStore.getState();
            store.setGuestToken(t);
            // An API older than splits sends none: every split then takes its first branch. A test
            // run's session is unlinked (no draws): it keeps the branches the admin picks.
            if (!testRun) store.setSplits(splits ?? {});
          })
          .catch(() => setFailures((f) => f + 1))
          .finally(() => {
            creatingSession = null;
          });
      },
      failures === 0 ? 0 : 2_000 * failures,
    );
    return () => clearTimeout(retry);
  }, [token, failures, slug, version, testRun]);
}

/**
 * PATCH answers + current step to the server, debounced, with the wires walked since the last one
 * (the funnel insights); failures never block the UI. The answer is the session's split draws
 * (a split the session had none for is drawn then). After sign-up only wires are still sent: the
 * answers are already in the account. A test run sends none (its session counts nowhere).
 */
function useAnswerSync(stepId: string) {
  const { testRun } = useFunnel();
  const token = useFunnelStore((s) => s.guestToken);
  const answers = useFunnelStore((s) => s.answers);
  const claimed = useFunnelStore((s) => s.claimed);
  const hops = useFunnelStore((s) => (testRun ? NO_HOPS : s.hops));
  // What the last PATCH said: the queue emptying after a send must not send the same again.
  const lastSent = useRef<string | null>(null);
  useEffect(() => {
    if (!token || (claimed && hops.length === 0)) return;
    const timer = setTimeout(() => {
      const batch = hops.slice(0, FUNNEL_HOPS_MAX);
      const body = { answers, currentStep: stepId };
      const said = JSON.stringify(body);
      if (batch.length === 0 && said === lastSent.current) return;
      lastSent.current = said;
      const sent = (res: { splits?: Record<string, string> } | null) => {
        const store = useFunnelStore.getState();
        store.hopsSent(batch);
        // An API older than splits answers without draws: none will come.
        if (testRun) return;
        if (res?.splits) store.setSplits(res.splits);
        else if (store.splits === null) store.setSplits({});
      };
      // Offline: a split takes its first branch rather than wait for draws that can't come.
      const failed = () => {
        const store = useFunnelStore.getState();
        if (store.splits === null) store.setSplits({});
      };
      funnelApi
        .updateSession(token, batch.length > 0 ? { ...body, hops: batch } : body)
        .then(sent)
        .catch((err: unknown) => {
          // An API older than hops refuses the field (400): save the answers without them, and
          // drop the wires, which it can never store.
          if (batch.length === 0 || !(err instanceof ApiClientError) || err.status !== 400) {
            failed();
            return;
          }
          funnelApi.updateSession(token, body).then(sent).catch(failed);
        });
    }, 500);
    return () => clearTimeout(timer);
  }, [token, answers, stepId, claimed, hops, testRun]);
}

const NO_HOPS: never[] = [];

/**
 * Renders one funnel node (`<basePath>/<nodeId>`): progress bar, back button, guarded navigation
 * and the slide transition. The graph comes from the FunnelProvider; each node is drawn by its
 * template's renderer (`templates/index.tsx`). The visitor's path (store) is cut back or extended to the node
 * shown, so Back, the browser's back button and the guard all agree.
 */
export function FunnelShell({ stepId }: { stepId: string }) {
  const router = useRouter();
  const { graph, basePath, testRun } = useFunnel();
  const state = useFunnelStore();
  // Answered, but the way on meets a split whose draw the API hasn't sent yet.
  const [waiting, setWaiting] = useState(false);
  const stopWaiting = useRef<(() => void) | null>(null);
  useEffect(() => () => stopWaiting.current?.(), []);
  const slide = useSlideDirection((s) => s.dir);
  const setDirection = useSlideDirection((s) => s.set);
  useGuestSession();
  useAnswerSync(stepId);

  const engine = engineState(state, testRun);
  const path = resolvePath(graph, engine);
  const allowed = canOpen(graph, engine, path, stepId);
  // Guard: unknown node, or one the visitor hasn't reached → the furthest allowed one.
  const redirectTo = allowed ? undefined : furthestAllowed(graph, engine, path)?.id;
  const step = allowed ? nodeOf(graph, stepId) : undefined;
  const shownPath = pathAt(path, stepId);
  const index = shownPath.length - 1;

  useEffect(() => {
    if (redirectTo) router.replace(`${basePath}/${redirectTo}`);
  }, [redirectTo, router, basePath]);

  // The node is shown: the path now ends here (written only when it changed).
  const pathKey = step ? shownPath.join("/") : null;
  useEffect(() => {
    if (pathKey === null) return;
    const store = useFunnelStore.getState();
    if (store.path.join("/") !== pathKey) store.setPath(pathKey.split("/"));
  }, [pathKey]);

  const shown = step !== undefined;
  // The first screen: the wires from the start to it are walked (queued once per session).
  useEffect(() => {
    if (!shown || index !== 0) return;
    const store = useFunnelStore.getState();
    store.queueHops(walkFrom(graph, undefined, engineState(store, testRun)));
  }, [shown, index, graph, testRun]);
  // What the screen reads: answers from the screens on the path up to this one.
  const ctx = contextOf(graph, { ...state, path: shownPath });
  // Which variation the visitor sees (the wire they came through, a union, a rule or the
  // default), drawn and reported on the view, so conversion can be split by it.
  const variantId = step ? shownVariant(graph, engine, shownPath) : undefined;
  const section = step && "section" in step ? step.section : undefined;
  const screenName = step && "name" in step ? step.name : undefined;
  useEffect(() => {
    if (!shown) return;
    // The first screen of a visit starts the funnel (spec §6.2 "funnel_started").
    if (index === 0) track("funnel_started", { step: stepId });
    track("funnel_step_viewed", {
      step: stepId,
      index,
      ...(variantId === undefined ? {} : { variant_id: variantId }),
      ...(section === undefined ? {} : { section }),
      ...(screenName === undefined ? {} : { screen_name: screenName }),
    });
  }, [stepId, index, shown, variantId, section, screenName]);

  const goNext = useCallback(
    (patch?: FunnelSessionAnswers) => {
      const store = useFunnelStore.getState();
      if (patch) {
        store.setAnswers(patch);
        // Answers become user properties (funnel_goal…), so app usage can be split by them.
        setUserProperties(
          Object.fromEntries(Object.entries(patch).map(([key, value]) => [`funnel_${key}`, value])),
        );
      }
      const go = () => {
        // Re-read: the answer just given picks the exit and may change which nodes apply.
        const state = engineState(useFunnelStore.getState(), testRun);
        const next = nextNode(graph, stepId, state);
        useFunnelStore.getState().queueHops(walkFrom(graph, stepId, state));
        useSlideDirection.getState().set("forward");
        // A funnel without a paywall ends here: the same exit as "Continue with the free plan".
        router.push(next ? `${basePath}/${next.id}` : installHref("funnel"));
        window.scrollTo({ top: 0 });
      };
      if (!awaitsDraws(graph, stepId, engineState(useFunnelStore.getState(), testRun))) {
        go();
        return;
      }
      // The way on meets a split: wait for the session's draws (or for the API to give up) so the
      // visitor is never shown, or counted on, a branch the server didn't draw.
      setWaiting(true);
      stopWaiting.current?.();
      const stop = useFunnelStore.subscribe((s) => {
        if (s.splits === null) return;
        stop();
        stopWaiting.current = null;
        setWaiting(false);
        go();
      });
      stopWaiting.current = stop;
    },
    [router, stepId, graph, basePath, testRun],
  );

  // Back walks the path, over loaders (never re-enter one), like the reference funnel.
  const previous = previousNode(graph, shownPath, stepId);
  const goBack = () => {
    if (!previous) return;
    setDirection("back");
    router.push(`${basePath}/${previous.id}`);
  };

  if (!step) return <div className="flex-1" aria-busy />;

  const direction = slide === "forward" ? "funnel-forward" : "funnel-back";
  const showProgress = PROGRESS_STEP_TYPES.has(step.template);
  const canGoBack =
    previous !== undefined && !NO_BACK_STEP_TYPES.has(step.template) && step.template !== "paywall";

  return (
    <div className="flex flex-1 flex-col gap-5">
      {showProgress && (
        <FunnelProgressBar
          value={progressOf(graph, shownPath, step, ctx)}
          sections={sectionProgressOf(graph, shownPath, step, ctx)}
          canGoBack={canGoBack}
          onBack={goBack}
        />
      )}
      {/* key: a new step re-mounts → the CSS slide/fade animation plays again. */}
      <div
        key={step.id}
        aria-busy={waiting || undefined}
        className={`flex flex-1 flex-col ${direction} ${waiting ? "pointer-events-none opacity-60" : ""}`}
      >
        <FunnelScreen step={step} variantId={variantId} ctx={ctx} onNext={goNext} />
      </div>
    </div>
  );
}

/** `<basePath>` without a step: resume where the visitor left off. */
export function FunnelResume() {
  const router = useRouter();
  const { graph, basePath, testRun } = useFunnel();
  // A split at the start waits for the session's draws: try again when they come.
  const splits = useFunnelStore((s) => s.splits);
  useEffect(() => {
    const state = engineState(useFunnelStore.getState(), testRun);
    const target = furthestAllowed(graph, state, resolvePath(graph, state));
    if (target) router.replace(`${basePath}/${target.id}`);
  }, [router, graph, basePath, testRun, splits]);
  return <div className="flex-1" aria-busy />;
}

/** Back button and progress bar above a step. Also drawn by the funnel editor's preview. */
export function FunnelProgressBar({
  value,
  sections,
  canGoBack,
  onBack,
}: {
  /** 0..1 */
  value: number;
  /** The funnel's sections (sectionProgressOf): one bar each, the current one named. */
  sections?: { sections: string[]; index: number; value: number } | null;
  canGoBack: boolean;
  onBack: () => void;
}) {
  return (
    <div className="flex items-center gap-3">
      <button
        type="button"
        onClick={onBack}
        disabled={!canGoBack}
        aria-label="Back"
        className="flex size-10 shrink-0 items-center justify-center rounded-full border border-line bg-card text-lg text-ink transition-colors hover:bg-card-2 disabled:invisible"
      >
        ←
      </button>
      {sections ? (
        <div className="flex flex-1 flex-col gap-1.5">
          <p className="text-center text-xs font-bold tracking-wide text-muted uppercase">
            {sections.sections[sections.index]}
          </p>
          <div className="flex gap-1.5">
            {sections.sections.map((label, i) => (
              <Bar
                key={label}
                label={label}
                value={i < sections.index ? 1 : i > sections.index ? 0 : sections.value}
              />
            ))}
          </div>
        </div>
      ) : (
        <Bar label="Progress" value={value} />
      )}
      {/* Balances the back button, so the bar and its label sit in the middle. */}
      <span aria-hidden className="size-10 shrink-0" />
    </div>
  );
}

function Bar({ label, value }: { label: string; value: number }) {
  return (
    <div
      className="h-1.5 flex-1 overflow-hidden rounded-full bg-card-2"
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(value * 100)}
    >
      <div
        className="h-full rounded-full bg-ink transition-[width] duration-500 ease-out"
        style={{ width: `${value * 100}%` }}
      />
    </div>
  );
}
