"use client";

import { useEffect, useId, useRef, type ReactNode, type RefObject } from "react";
import { Mascot, type MascotMood } from "./mascot";

/**
 * A modal dialog on the native `<dialog>`: `showModal()` gives the inert page behind it, focus
 * kept inside and Escape for free, so none of that is rebuilt here. `open` stays the source of
 * truth: Escape and other browser close requests only ask the caller to close (`onClose`).
 * The caller passes the buttons as children; `initialFocusRef` should point at the safe action.
 */
export function Dialog({
  open,
  onClose,
  title,
  description,
  mascot,
  children,
  initialFocusRef,
  wide = false,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  /** Shown above the title, decorative. */
  mascot?: MascotMood;
  children: ReactNode;
  /** Focused when the dialog opens; defaults to its first button. */
  initialFocusRef?: RefObject<HTMLElement | null>;
  /** 64rem instead of 28rem: a form with room beside it (the funnel editor's screen pop-up). */
  wide?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  const titleId = `${id}-title`;
  const descriptionId = `${id}-description`;

  useEffect(() => {
    const dialog = ref.current;
    if (!open || !dialog) return;
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    if (!dialog.open) dialog.showModal();
    (initialFocusRef?.current ?? dialog.querySelector("button"))?.focus();
    return () => {
      if (dialog.open) dialog.close();
      opener?.focus();
    };
  }, [open, initialFocusRef]);

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      aria-describedby={description ? descriptionId : undefined}
      onCancel={(event) => {
        // Escape: let the caller decide, so the dialog never closes behind React's back.
        event.preventDefault();
        onClose();
      }}
      onClose={() => {
        // The browser may also close it without a `cancel` (e.g. a repeated Escape). Our own
        // close() runs after `open` turned false, and a dialog that is open again (React's
        // dev-mode effect re-run) was not really closed, so neither is reported.
        if (open && !ref.current?.open) onClose();
      }}
      className={`m-auto ${wide ? "w-[min(100%_-_2rem,64rem)]" : "w-[min(100%_-_2rem,28rem)]"} max-w-none border-0 bg-transparent p-0 text-ink backdrop:bg-ink/40 motion-safe:animate-[funnel-pop_0.2s_ease_backwards]`}
    >
      <div className="card flex max-h-[calc(100dvh_-_2rem)] flex-col gap-4 overflow-y-auto p-6">
        {mascot && <Mascot mood={mascot} size={72} className="self-center" />}
        <div className="flex flex-col gap-2">
          <h2 id={titleId} className="text-xl font-bold tracking-[-0.01em]">
            {title}
          </h2>
          {description && (
            <p id={descriptionId} className="text-muted">
              {description}
            </p>
          )}
        </div>
        <div className="flex flex-col gap-3">{children}</div>
      </div>
    </dialog>
  );
}
