"use client";

import Link from "next/link";
import { useId, useState } from "react";
import { Icon } from "@/components/icons";
import type { Device } from "../device-frame";
import { DeviceSwitch } from "../device-switch";

/**
 * The test run's controls, floating in the bottom-right corner instead of a banner over the
 * funnel, so the screens look the way a visitor sees them. A vertical pill clears the phone frame
 * on any window wide enough to show it. DOM order is the tab order.
 *
 * Below `sm` the funnel fills the screen, so the dock floats over it: it sits above the sticky
 * Continue bar (about 96 px tall) and under the loader's question sheet (backdrop z-30, the sheet
 * itself is 150 px+, too tall to clear), which is modal anyway. No funnel control is ever covered.
 *
 * The notes the old banner carried (which version runs, that checkout is real) are the dot's
 * tooltip and screen-reader text; the dot turns red when the saved draft fails the checks.
 */
export function TryDock({
  slug,
  name,
  hasDraft,
  draftInvalid,
  device,
  onDeviceChange,
  onStartOver,
  splits = [],
  onPickBranch = () => {},
}: {
  slug: string;
  name: string;
  hasDraft: boolean;
  draftInvalid: boolean;
  device: Device;
  onDeviceChange: (device: Device) => void;
  onStartOver: () => void;
  /** The funnel's A/B splits and the branch each takes in this run (none: no picker). */
  splits?: SplitPick[];
  onPickBranch?: (splitId: string, branchId: string) => void;
}) {
  const note = [
    `Test run of ${name}${hasDraft ? " with the unpublished changes" : ""}.`,
    draftInvalid
      ? "The saved changes no longer pass the checks, so this runs what visitors see."
      : null,
    "Nothing in it is saved or tracked.",
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <aside
      aria-label="Test run"
      className="surface fixed right-4 bottom-[calc(6.5rem+env(safe-area-inset-bottom))] z-20 flex flex-col items-center gap-1 rounded-full border border-line bg-card p-1 shadow-soft-sm sm:bottom-[max(1rem,env(safe-area-inset-bottom))] sm:z-40"
    >
      {/* Below 640 px the funnel is full-bleed with no frame, so there's nothing to switch. */}
      <DeviceSwitch
        device={device}
        onChange={onDeviceChange}
        className="hidden flex-col gap-1 sm:flex"
      />
      {splits.length > 0 && <SplitPicker splits={splits} onPick={onPickBranch} />}
      <button
        type="button"
        aria-label="Start over"
        onClick={onStartOver}
        className="btn btn-sm size-11 min-h-11 btn-secondary px-0"
      >
        <Icon name="refresh" className="size-5" />
      </button>
      <Link
        href={`/funnels/${slug}`}
        aria-label="Back to the editor"
        className="btn btn-sm size-11 min-h-11 btn-secondary px-0"
      >
        <Icon name="arrowLeft" className="size-5" />
      </Link>
      {/* Padding + bg-clip-content: an 8 px dot with a larger area that shows the tooltip. */}
      <span
        data-testid="test-run-marker"
        title={note}
        aria-hidden="true"
        className={`box-content size-2 rounded-full bg-clip-content p-1.5 ${draftInvalid ? "bg-danger" : "bg-brand"}`}
      />
      <span className="sr-only">{note}</span>
    </aside>
  );
}

/** One A/B split of the funnel being tried: its branches, and the one this run takes. */
export type SplitPick = {
  id: string;
  branches: { id: string; label: string }[];
  picked: string;
};

/**
 * A test run draws nothing (it counts nowhere), so each split takes its first branch
 * unless the admin picks another here: a button that opens a small panel, a select per split.
 */
function SplitPicker({
  splits,
  onPick,
}: {
  splits: SplitPick[];
  onPick: (splitId: string, branchId: string) => void;
}) {
  const id = useId();
  const [open, setOpen] = useState(false);
  return (
    <div className="relative">
      <button
        type="button"
        aria-label="A/B split branches"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen((was) => !was)}
        className={`btn btn-sm size-11 min-h-11 px-0 ${open ? "btn-primary" : "btn-secondary"}`}
      >
        <Icon name="percent" className="size-5" />
      </button>
      {open && (
        <div
          id={id}
          className="absolute right-full bottom-0 mr-2 flex w-60 flex-col gap-3 rounded-2xl border border-line bg-card p-3 text-sm shadow-soft-sm"
        >
          <p className="text-xs text-muted">
            Which branch this test run takes at each split. Picking another starts the run over.
          </p>
          {splits.map((split) => (
            <label key={split.id} className="flex flex-col gap-1 font-bold">
              Split “{split.id}”
              <select
                value={split.picked}
                onChange={(e) => onPick(split.id, e.target.value)}
                className="min-h-11 rounded-xl border border-line-2 bg-card px-3 text-sm font-normal text-ink"
              >
                {split.branches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.label}
                  </option>
                ))}
              </select>
            </label>
          ))}
        </div>
      )}
    </div>
  );
}
