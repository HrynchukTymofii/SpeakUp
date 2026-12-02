"use client";

import { missingScreens, type FunnelDefinitionV2, type MissingScreen } from "@speakup/shared";
import { useRef, useState, type ReactNode } from "react";
import { Dialog } from "@/components/dialog";
import { Icon } from "@/components/icons";

const SCREEN_NAMES: Record<MissingScreen["type"], string> = {
  auth_gate: "Sign-up screen",
  paywall: "Paywall",
};

/**
 * A note in the editor naming the expected screens this funnel lacks, or that some of its paths
 * miss (the canvas's problems list names those paths). It never blocks anything: a draft saves
 * without them, and only publishing needs the required ones.
 */
export function MissingScreens({ definition }: { definition: FunnelDefinitionV2 }) {
  const missing = missingScreens(definition);
  if (missing.length === 0) return null;
  return (
    // Folded by default: a note floating over the board, opened when wanted.
    <details className="max-w-sm rounded-xl border border-line bg-card px-3 py-2 text-xs shadow-soft-sm">
      <summary className="flex min-h-7 cursor-pointer items-center gap-1.5 font-bold">
        <Icon name="question" className="size-3.5" />
        Missing screens
      </summary>
      <ul className="mt-1 flex flex-col gap-2">
        {missing.map(({ type, required, message }) => (
          <li key={type} className="flex flex-col gap-0.5">
            <span className="font-bold">
              {SCREEN_NAMES[type]}{" "}
              <span className={required ? "text-danger" : "text-muted"}>
                · {required ? "needed to publish" : "suggested"}
              </span>
            </span>
            <span className="text-muted">{message}</span>
          </li>
        ))}
      </ul>
    </details>
  );
}

/**
 * Publish, checked first for the screens every path of the funnel should reach (missingScreens):
 * without a sign-up screen, or with paths that miss it, it explains why it can't publish (the API
 * refuses it too); without a paywall it offers to add one before publishing; otherwise it
 * publishes. Render `dialog` anywhere in the editor.
 */
export function usePublishGate({
  definition,
  onPublish,
  onAddPaywall,
}: {
  /** What would be published: the saved draft. */
  definition: FunnelDefinitionV2;
  onPublish: () => void;
  onAddPaywall: () => void;
}): { requestPublish: () => void; dialog: ReactNode } {
  const [asking, setAsking] = useState<MissingScreen | null>(null);
  const addPaywall = useRef<HTMLButtonElement>(null);
  const close = () => setAsking(null);

  const requestPublish = () => {
    const missing = missingScreens(definition);
    const signUp = missing.find(({ type }) => type === "auth_gate");
    const paywall = missing.find(({ type }) => type === "paywall");
    if (signUp) setAsking(signUp);
    else if (paywall) setAsking(paywall);
    else onPublish();
  };

  const dialog =
    asking?.type === "auth_gate" ? (
      <Dialog
        open
        onClose={close}
        // With a sign-up screen on some paths, the problem is the paths, not a forgotten screen.
        title={
          asking.paths.length > 0 ? "A path misses the sign-up screen" : "Sign-up screen missing"
        }
        description={
          asking.paths.length > 0
            ? asking.message
            : "You forgot to add a sign-up screen. You can't publish without it."
        }
        mascot="thinking"
      >
        <button type="button" className="btn btn-primary" onClick={close}>
          Got it
        </button>
      </Dialog>
    ) : asking?.type === "paywall" ? (
      <Dialog
        open
        onClose={close}
        title={
          asking.paths.length > 0
            ? "Some paths have no paywall. Add one?"
            : "There's no paywall. Add one?"
        }
        description={
          asking.paths.length > 0
            ? asking.message
            : "Without one, visitors go straight to the app on the free plan."
        }
        mascot="thinking"
        initialFocusRef={addPaywall}
      >
        <button
          ref={addPaywall}
          type="button"
          className="btn btn-primary"
          onClick={() => {
            close();
            onAddPaywall();
          }}
        >
          Add paywall
        </button>
        <button
          type="button"
          className="btn btn-secondary"
          onClick={() => {
            close();
            onPublish();
          }}
        >
          Publish anyway
        </button>
      </Dialog>
    ) : null;

  return { requestPublish, dialog };
}
