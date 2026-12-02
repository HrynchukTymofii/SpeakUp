"use client";

import {
  blockContrastIssues,
  isBlockScreen,
  missingScreens,
  type BlockContrastIssue,
  type FunnelDefinitionV2,
  type MissingScreen,
} from "@speakup/shared";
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

/** Does the funnel have a block screen? Then it doesn't play at web's /f/<slug> yet. */
const hasBlockScreens = (definition: FunnelDefinitionV2) =>
  Object.values(definition.nodes).some((node) => isBlockScreen(node));

/**
 * What the gate is asking about: a missing screen, text too faint to read, or that block funnels
 * don't play at /f yet.
 */
type Asking =
  MissingScreen | { type: "contrast"; issues: BlockContrastIssue[] } | { type: "blocks" };

/** How many hard-to-read places the dialog lists; the rest are counted. */
const CONTRAST_LISTED = 5;

/**
 * Publish, checked first for the screens every path of the funnel should reach (missingScreens):
 * without a sign-up screen, or with paths that miss it, it explains why it can't publish (the API
 * refuses it too); with text on a block screen under 4.5:1 contrast (blockContrastIssues) it lists
 * where and doesn't publish (the API answers 422); without a paywall it offers to add one before
 * publishing. A funnel with block
 * screens is then warned that it doesn't play at /f yet (web answers 404 there, or the bundled
 * funnel for main; the block funnel app serves block funnels later), and published only if the
 * admin goes on. Otherwise it publishes. Render `dialog` anywhere in the editor.
 */
export function usePublishGate({
  slug,
  definition,
  onPublish,
  onAddPaywall,
}: {
  /** The funnel's slug: the warning names the address visitors use, /f/<slug>. */
  slug: string;
  /** What would be published: the saved draft. */
  definition: FunnelDefinitionV2;
  onPublish: () => void;
  onAddPaywall: () => void;
}): { requestPublish: () => void; dialog: ReactNode } {
  const [asking, setAsking] = useState<Asking | null>(null);
  const addPaywall = useRef<HTMLButtonElement>(null);
  const cancel = useRef<HTMLButtonElement>(null);
  const close = () => setAsking(null);
  // A dialog closed by the browser (Escape) closes only itself: the paywall question's own close,
  // as it gives way to the block warning, mustn't close the warning too.
  const dismiss = (type: Asking["type"]) => () =>
    setAsking((was) => (was?.type === type ? null : was));

  // The last check: a block funnel is warned before it's published.
  const publishOrWarn = () => {
    if (hasBlockScreens(definition)) setAsking({ type: "blocks" });
    else onPublish();
  };

  const requestPublish = () => {
    const missing = missingScreens(definition);
    const signUp = missing.find(({ type }) => type === "auth_gate");
    const paywall = missing.find(({ type }) => type === "paywall");
    const contrast = blockContrastIssues(definition);
    if (signUp) setAsking(signUp);
    else if (contrast.length > 0) setAsking({ type: "contrast", issues: contrast });
    else if (paywall) setAsking(paywall);
    else publishOrWarn();
  };

  const dialog =
    asking?.type === "auth_gate" ? (
      <Dialog
        key="auth_gate"
        open
        onClose={dismiss("auth_gate")}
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
    ) : asking?.type === "contrast" ? (
      <Dialog
        key="contrast"
        open
        onClose={dismiss("contrast")}
        title="Some text is hard to read"
        description="Every text needs at least 4.5:1 contrast on what it sits on before publishing. Change these colours (or the background) first:"
        mascot="thinking"
      >
        <ul className="flex flex-col gap-2 text-sm">
          {asking.issues.slice(0, CONTRAST_LISTED).map(({ path, message }) => (
            <li key={path.join("/")} className="flex flex-col gap-0.5">
              <span className="font-bold">Screen &ldquo;{String(path[1])}&rdquo;</span>
              <span className="text-muted">{message}</span>
            </li>
          ))}
          {asking.issues.length > CONTRAST_LISTED && (
            <li className="text-muted">And {asking.issues.length - CONTRAST_LISTED} more.</li>
          )}
        </ul>
        <button type="button" className="btn btn-primary" onClick={close}>
          Got it
        </button>
      </Dialog>
    ) : asking?.type === "paywall" ? (
      <Dialog
        key="paywall"
        open
        onClose={dismiss("paywall")}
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
            publishOrWarn();
          }}
        >
          Publish anyway
        </button>
      </Dialog>
    ) : asking?.type === "blocks" ? (
      <Dialog
        key="blocks"
        open
        onClose={dismiss("blocks")}
        title="Block funnels don't play at /f yet."
        // Web serves its bundled funnel at /f/main whatever is published; any other slug is a 404.
        description={`This funnel has block screens. ${
          slug === "main"
            ? "/f/main keeps showing the bundled funnel"
            : `/f/${slug} will show a 404`
        } until block funnels are served. Publishing now keeps this version ready for it.`}
        mascot="thinking"
        initialFocusRef={cancel}
      >
        <button ref={cancel} type="button" className="btn btn-primary" onClick={close}>
          Cancel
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
