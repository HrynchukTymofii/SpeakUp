"use client";

import Link from "next/link";
import { useId, useState, type ReactNode } from "react";
import type { DrillResultView } from "@/learn/drill-result";
import { Icon } from "./icons";
import { Mascot } from "./mascot";

/**
 * The result of one drill inside a Path lesson: the lesson's one number against its target, one
 * sentence, then Retry and Next. A lesson is several short recordings in a row, so this has to
 * fit a phone screen (375 x 667) without scrolling; the full report (`children`) stays one tap
 * away behind "See full report" and opens below.
 *
 * Renders siblings, not a wrapper: the button row is sticky to the bottom of the page's own
 * column, exactly like `ResultsAction`, which it replaces on this screen.
 */
export function DrillResult({ drill, children }: { drill: DrillResultView; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const headingId = useId();
  const reportId = useId();
  const { met } = drill;
  // The button the user most likely wants is the filled one; both keep their place.
  const retryStyle = met ? "btn-secondary" : "btn-primary";
  const nextStyle = met ? "btn-primary" : "btn-secondary";

  return (
    <>
      <section
        aria-labelledby={headingId}
        className="card flex flex-col items-center gap-2 text-center"
      >
        <Mascot mood={met ? "happy" : "thinking"} size={64} />
        {/* Words and an icon carry the verdict; the colour only supports them. */}
        <p className={`pill text-on-pastel ${met ? "bg-sage" : "bg-butter"}`}>
          <Icon name={met ? "check" : "retry"} className="size-3.5" strokeWidth={2.5} />
          {met ? "Target met" : "Not yet"}
        </p>
        <h1 id={headingId} className="eyebrow mt-2">
          {drill.label}
        </h1>
        <p className="font-display text-4xl leading-tight font-semibold tabular-nums">
          {drill.valueText}
        </p>
        <p className="text-sm font-semibold text-muted">{drill.targetText}</p>
        <p className="mt-2 text-[17px] leading-relaxed text-balance text-ink">{drill.sentence}</p>
      </section>

      <button
        type="button"
        aria-expanded={open}
        aria-controls={reportId}
        onClick={() => setOpen((o) => !o)}
        className="link -my-3 inline-flex min-h-11 items-center gap-1.5 self-center px-3 text-sm font-bold"
      >
        {open ? "Hide full report" : "See full report"}
        <Icon name={open ? "arrowUp" : "arrowDown"} className="size-4" />
      </button>
      {/* Always in the page so aria-controls points at something; filled only when open. */}
      <div id={reportId} hidden={!open}>
        {open && children}
      </div>

      {/* `-mb-10` takes back the page's bottom padding: with it the screen would scroll by a few
          pixels on a 667 px tall phone. The bar pads itself above the home indicator. */}
      <div className="sticky bottom-0 z-10 -mx-4 -mb-10 grid grid-cols-2 gap-3 border-t border-line bg-page/90 px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] backdrop-blur-md">
        <Link href={drill.retryHref} className={`btn px-4 ${retryStyle}`}>
          <Icon name="retry" className="size-5" />
          Retry
        </Link>
        <Link href={drill.nextHref} className={`btn px-4 ${nextStyle}`}>
          Next
          <Icon name="chevronRight" className="size-5" />
        </Link>
      </div>
    </>
  );
}
