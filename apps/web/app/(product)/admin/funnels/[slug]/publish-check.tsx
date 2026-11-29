"use client";

import { missingScreens, type FunnelStepDef, type MissingScreen } from "@speakup/shared";
import { useRef, useState, type ReactNode } from "react";
import { Dialog } from "@/components/dialog";
import { Icon } from "@/components/icons";

const SCREEN_NAMES: Record<MissingScreen["type"], string> = {
  auth_gate: "Sign-up screen",
  paywall: "Paywall",
};

/**
 * A note under the editor's screen list naming the expected screens this funnel lacks. It never
 * blocks anything: a draft saves without them, and only publishing needs the required ones.
 */
export function MissingScreens({ steps }: { steps: readonly FunnelStepDef[] }) {
  const missing = missingScreens({ version: 1, steps: [...steps] });
  if (missing.length === 0) return null;
  return (
    <div className="flex flex-col gap-2 rounded-2xl border border-line bg-card-2 p-4 text-sm">
      <p className="flex items-center gap-2 font-bold">
        <Icon name="question" className="size-4" />
        Missing screens
      </p>
      <ul className="flex flex-col gap-2">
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
    </div>
  );
}

/**
 * Publish, checked first for the screens a funnel should have (missingScreens): without a sign-up
 * screen it explains why it can't publish (the API refuses it too); without a paywall it offers to
 * add one before publishing; otherwise it publishes. Render `dialog` anywhere in the editor.
 */
export function usePublishGate({
  steps,
  onPublish,
  onAddPaywall,
}: {
  steps: readonly FunnelStepDef[];
  onPublish: () => void;
  onAddPaywall: () => void;
}): { requestPublish: () => void; dialog: ReactNode } {
  const [asking, setAsking] = useState<MissingScreen["type"] | null>(null);
  const addPaywall = useRef<HTMLButtonElement>(null);
  const close = () => setAsking(null);

  const requestPublish = () => {
    const missing = new Set(
      missingScreens({ version: 1, steps: [...steps] }).map(({ type }) => type),
    );
    if (missing.has("auth_gate")) setAsking("auth_gate");
    else if (missing.has("paywall")) setAsking("paywall");
    else onPublish();
  };

  const dialog =
    asking === "auth_gate" ? (
      <Dialog
        open
        onClose={close}
        title="Sign-up screen missing"
        description="You forgot to add a sign-up screen. You can't publish without it."
        mascot="thinking"
      >
        <button type="button" className="btn btn-primary" onClick={close}>
          Got it
        </button>
      </Dialog>
    ) : asking === "paywall" ? (
      <Dialog
        open
        onClose={close}
        title="There's no paywall. Add one?"
        description="Without one, visitors go straight to the app on the free plan."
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
