"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";
import s from "./ui.module.css";

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select, textarea, [tabindex]:not([tabindex="-1"])';

/**
 * Makes what sits behind an open sheet inert: the page column, and the floating consent card, which is portalled
 * to <body> outside the column. Returns the undo.
 */
export function inertBehind(root: ParentNode): () => void {
  const els = [...root.querySelectorAll<HTMLElement>(".app-column, [data-consent]")];
  els.forEach((e) => e.setAttribute("inert", ""));
  return () => els.forEach((e) => e.removeAttribute("inert"));
}

/**
 * Bottom sheet: r28 top, 42% navy scrim, slides up.
 * Accessible modal: rendered into <body>, the page behind is made inert (not focusable, hidden from screen readers),
 * focus moves into the sheet and is trapped there, Escape and a scrim tap close it when `onClose` is given
 * (micro-questions pass none: they must be answered), and focus returns to where it was on close.
 */
export function Sheet({
  label,
  children,
  onClose,
}: {
  label: string;
  children: ReactNode;
  onClose?: () => void;
}) {
  const ref = useRef<HTMLElement>(null);
  const closeRef = useRef(onClose);
  useEffect(() => {
    closeRef.current = onClose;
  });

  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    const restoreBehind = inertBehind(document);
    const el = ref.current!;
    const first =
      el.querySelector<HTMLElement>("[autofocus]") ??
      el.querySelector<HTMLElement>(FOCUSABLE) ??
      el;
    first.focus({ preventScroll: true });

    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && closeRef.current) {
        e.preventDefault();
        closeRef.current();
        return;
      }
      if (e.key !== "Tab") return;
      const items = [...el.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(
        (x) => x.offsetParent !== null,
      );
      if (!items.length) return e.preventDefault();
      const a = items[0];
      const z = items[items.length - 1];
      if (e.shiftKey && document.activeElement === a) {
        e.preventDefault();
        z.focus();
      } else if (!e.shiftKey && document.activeElement === z) {
        e.preventDefault();
        a.focus();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      restoreBehind();
      before?.focus?.({ preventScroll: true });
    };
  }, []);

  return createPortal(
    <div className={s.sheetWrap}>
      <div className={s.scrim} aria-hidden="true" onClick={() => closeRef.current?.()} />
      <section
        ref={ref}
        className={s.sheet}
        role="dialog"
        aria-modal="true"
        aria-label={label}
        tabIndex={-1}
      >
        <span className={s.grabber} aria-hidden="true" />
        {children}
      </section>
    </div>,
    document.body,
  );
}
