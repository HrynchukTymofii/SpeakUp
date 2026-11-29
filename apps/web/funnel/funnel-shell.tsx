"use client";

import type { FunnelSessionAnswers } from "@speakup/shared";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState, type ComponentType } from "react";
import { create } from "zustand";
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
  type EngineState,
} from "./engine";
import { STEP_COMPONENTS } from "./steps";
import type { StepProps } from "./steps/props";
import { useFunnelStore, type FunnelState } from "./store";
import type { FunnelContext, FunnelStep } from "./types";

const engineState = (s: FunnelState): EngineState => ({
  answers: s.answers,
  topIssues: s.topIssues,
  completed: s.completed,
  attemptId: s.attemptId,
  claimed: s.claimed,
  path: s.path,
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
    if (token || failures > 5) return;
    const retry = setTimeout(
      () => {
        const { attribution } = useFunnelStore.getState();
        // A test run's session isn't linked to the funnel, so it never counts in its numbers
        // (a draft's screens would otherwise be counted under the live version).
        creatingSession ??= funnelApi
          .createSession(
            testRun ? {} : { funnel: { slug, version }, ...(attribution ? { attribution } : {}) },
          )
          .then(({ token: t }) => useFunnelStore.getState().setGuestToken(t))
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

/** PATCH answers + current step to the server, debounced; failures never block the UI. */
function useAnswerSync(stepId: string) {
  const token = useFunnelStore((s) => s.guestToken);
  const answers = useFunnelStore((s) => s.answers);
  const claimed = useFunnelStore((s) => s.claimed);
  useEffect(() => {
    if (!token || claimed) return;
    const timer = setTimeout(() => {
      funnelApi.updateSession(token, { answers, currentStep: stepId }).catch(() => {});
    }, 500);
    return () => clearTimeout(timer);
  }, [token, answers, stepId, claimed]);
}

/**
 * Renders one funnel node (`<basePath>/<nodeId>`): progress bar, back button, guarded navigation
 * and the slide transition. The graph comes from the FunnelProvider; each node type maps to a
 * component (`steps/index.tsx`). The visitor's path (store) is cut back or extended to the node
 * shown, so Back, the browser's back button and the guard all agree.
 */
export function FunnelShell({ stepId }: { stepId: string }) {
  const router = useRouter();
  const { graph, basePath } = useFunnel();
  const state = useFunnelStore();
  const slide = useSlideDirection((s) => s.dir);
  const setDirection = useSlideDirection((s) => s.set);
  useGuestSession();
  useAnswerSync(stepId);

  const engine = engineState(state);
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
  useEffect(() => {
    if (!shown) return;
    track("funnel_step_viewed", { step: stepId, index });
  }, [stepId, index, shown]);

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
      // Re-read: the answer just given picks the exit and may change which nodes apply.
      const next = nextNode(graph, stepId, engineState(useFunnelStore.getState()));
      useSlideDirection.getState().set("forward");
      // A funnel without a paywall ends here: the same exit as "Continue with the free plan".
      router.push(next ? `${basePath}/${next.id}` : installHref("funnel"));
      window.scrollTo({ top: 0 });
    },
    [router, stepId, graph, basePath],
  );

  // Back walks the path, over loaders (never re-enter one), like the reference funnel.
  const previous = previousNode(graph, shownPath, stepId);
  const goBack = () => {
    if (!previous) return;
    setDirection("back");
    router.push(`${basePath}/${previous.id}`);
  };

  if (!step) return <div className="flex-1" aria-busy />;

  const ctx = contextOf(graph, state);
  const direction = slide === "forward" ? "funnel-forward" : "funnel-back";
  const showProgress = PROGRESS_STEP_TYPES.has(step.type);
  const canGoBack =
    previous !== undefined && !NO_BACK_STEP_TYPES.has(step.type) && step.type !== "paywall";

  return (
    <div className="flex flex-1 flex-col gap-5">
      {showProgress && (
        <FunnelProgressBar
          value={progressOf(graph, shownPath, step, ctx)}
          canGoBack={canGoBack}
          onBack={goBack}
        />
      )}
      {/* key: a new step re-mounts → the CSS slide/fade animation plays again. */}
      <div key={step.id} className={`flex flex-1 flex-col ${direction}`}>
        <StepView step={step} ctx={ctx} onNext={goNext} />
      </div>
    </div>
  );
}

function StepView({
  step,
  ctx,
  onNext,
}: {
  step: FunnelStep;
  ctx: FunnelContext;
  onNext: (patch?: FunnelSessionAnswers) => void;
}) {
  // The map is typed per step type; TypeScript can't correlate `step.type` with the component
  // through the union, so we widen once here (the map's own type guarantees the pairing).
  const Component = STEP_COMPONENTS[step.type] as ComponentType<StepProps<typeof step.type>>;
  return <Component step={step as never} ctx={ctx} onNext={onNext} />;
}

/** `<basePath>` without a step: resume where the visitor left off. */
export function FunnelResume() {
  const router = useRouter();
  const { graph, basePath } = useFunnel();
  useEffect(() => {
    const state = engineState(useFunnelStore.getState());
    const target = furthestAllowed(graph, state, resolvePath(graph, state));
    if (target) router.replace(`${basePath}/${target.id}`);
  }, [router, graph, basePath]);
  return <div className="flex-1" aria-busy />;
}

/** Back button and progress bar above a step. Also drawn by the funnel editor's preview. */
export function FunnelProgressBar({
  value,
  canGoBack,
  onBack,
}: {
  /** 0..1 */
  value: number;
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
      <div
        className="h-2 flex-1 overflow-hidden rounded-full bg-card-2"
        role="progressbar"
        aria-label="Progress"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(value * 100)}
      >
        <div
          className="h-full rounded-full bg-ink transition-[width] duration-500 ease-out"
          style={{ width: `${value * 100}%` }}
        />
      </div>
    </div>
  );
}
