"use client";

import type { ReactNode } from "react";
import { Icon } from "@/components/icons";

/** Small shared building blocks for funnel steps (mobile-first, one column). */

export function StepHeading({ title, subtitle }: { title: string; subtitle?: string }) {
  return (
    <div className="flex flex-col gap-2">
      <h1 className="font-display text-[28px] leading-[1.12] font-bold tracking-[-0.025em] text-balance text-ink">
        {title}
      </h1>
      {subtitle && <p className="text-base leading-relaxed text-muted">{subtitle}</p>}
    </div>
  );
}

/** How a choice draws its options (the content's `layout`). */
export type OptionLook = "list" | "grid" | "chips";

/** The options' container for each look. */
export const OPTION_LIST_CLASS: Record<OptionLook, string> = {
  list: "flex flex-col gap-3",
  grid: "grid grid-cols-2 gap-3",
  chips: "flex flex-wrap justify-center gap-2",
};

/**
 * A tappable answer: a big button (list), a card with an optional photo (grid) or a small pill
 * (chips). `index` staggers the fade-in (60 ms per option).
 */
export function OptionButton({
  label,
  hint,
  media,
  selected,
  onClick,
  index,
  multi,
  disabled,
  look = "list",
}: {
  label: string;
  hint?: string | undefined;
  /** The option's photo, drawn on a grid card above the label. */
  media?: ReactNode;
  selected: boolean;
  onClick: () => void;
  index: number;
  multi?: boolean;
  disabled?: boolean;
  look?: OptionLook;
}) {
  const tone = selected
    ? "border-ink bg-card text-ink shadow-soft"
    : "border-transparent bg-card text-ink shadow-soft-sm hover:bg-card-2";
  const common = `funnel-option border-[1.5px] font-bold transition-[background-color,border-color,transform,opacity] duration-150 active:scale-[0.99] disabled:opacity-40 ${tone}`;
  const props = {
    type: "button" as const,
    onClick,
    disabled,
    "aria-pressed": multi ? selected : undefined,
    style: { animationDelay: `${index * 60}ms` },
  };
  if (look === "chips") {
    return (
      <button {...props} className={`${common} min-h-11 rounded-full px-4 py-2 text-[15px]`}>
        {label}
      </button>
    );
  }
  if (look === "grid") {
    return (
      <button
        {...props}
        className={`${common} flex flex-col overflow-hidden rounded-[20px] text-center`}
      >
        {media && <span className="block aspect-[4/5] w-full bg-card-2">{media}</span>}
        <span className="flex min-h-14 flex-col items-center justify-center px-3 py-3">
          <span className="text-base">{label}</span>
          {hint && <span className="text-sm font-semibold text-muted">{hint}</span>}
        </span>
      </button>
    );
  }
  return (
    <button
      {...props}
      className={`${common} flex min-h-15 w-full items-center justify-between gap-3 rounded-[20px] px-5 py-4 text-left text-base`}
    >
      <span className="flex flex-col">
        <span>{label}</span>
        {hint && <span className="text-sm font-semibold text-muted">{hint}</span>}
      </span>
      {multi && (
        <span
          aria-hidden
          className={`flex size-6 shrink-0 items-center justify-center rounded-lg border-[1.5px] ${
            selected ? "border-ink bg-ink text-page" : "border-line-2"
          }`}
        >
          {selected && <Icon name="check" className="size-3.5" strokeWidth={2.5} />}
        </span>
      )}
    </button>
  );
}

/** An "Is this you?" statement as a speech-bubble quote card. */
export function QuoteCard({ children }: { children: ReactNode }) {
  return (
    <blockquote className="relative rounded-3xl bg-card px-6 py-5 font-display text-xl leading-snug font-semibold text-ink shadow-soft-sm">
      <span
        aria-hidden
        className="absolute -top-3 left-5 font-display text-5xl leading-none text-brand"
      >
        “
      </span>
      {children}
    </blockquote>
  );
}

/** Full-width primary button pinned to the bottom on phones (thumb reach), inline on desktop. */
export function ContinueButton({
  onClick,
  disabled,
  children = "Continue",
}: {
  onClick: () => void;
  disabled?: boolean;
  children?: ReactNode;
}) {
  return (
    <div className="sticky bottom-0 -mx-4 mt-auto bg-gradient-to-t from-page via-page to-page/0 px-4 pt-6 pb-[max(1rem,env(safe-area-inset-bottom))]">
      <button
        type="button"
        onClick={onClick}
        disabled={disabled}
        className="btn btn-primary min-h-14 w-full text-[17px]"
      >
        {children}
      </button>
    </div>
  );
}

export function Card({ children, className = "" }: { children: ReactNode; className?: string }) {
  // A caller's own background (e.g. a pastel) replaces the default card surface + border;
  // two bg-* utilities on one element would fight over CSS order.
  const surface = /(^|\s)bg-/.test(className) ? "" : "bg-card";
  return <div className={`rounded-3xl p-5 shadow-soft-sm ${surface} ${className}`}>{children}</div>;
}

/** Check mark bullet used in feature / takeaway lists. */
export function Tick({ tone = "sage" }: { tone?: "sage" | "peach" }) {
  return (
    <span
      aria-hidden
      className={`mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full text-on-pastel ${
        tone === "sage" ? "bg-sage" : "bg-peach"
      }`}
    >
      <Icon name="check" className="size-3.5" strokeWidth={2.5} />
    </span>
  );
}

/** A bottom sheet over the step (answer drawers, loader questions). Named by its heading. */
export function FunnelSheet({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="fixed inset-0 z-30 flex items-end justify-center bg-black/70 backdrop-blur-sm">
      <div
        role="dialog"
        aria-modal="true"
        aria-label={label}
        className="funnel-sheet w-full max-w-md rounded-t-[32px] border-t border-line bg-card p-6 pb-[max(2rem,env(safe-area-inset-bottom))] shadow-soft"
      >
        {children}
      </div>
    </div>
  );
}
