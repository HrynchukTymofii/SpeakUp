"use client";

import { useId } from "react";
import { FieldError, INPUT, fieldProps } from "../node-form";

/**
 * Lengths on a block: whole px in the schema's range (funnel-blocks.ts MARGIN_PX_MAX and the
 * rest). "auto" is offered only where the schema takes it (a margin side, a spacer's height): it
 * pushes the block away, as a button pinned to the bottom of the screen.
 */

export type PxValue = number | "auto" | undefined;

/** One length: a px box, and an "auto" switch where `allowAuto`. Empty is "not set". */
export function PxField({
  label,
  value,
  onChange,
  max,
  allowAuto = false,
  required = false,
  disabled = false,
  error,
}: {
  label: string;
  value: PxValue;
  onChange: (value: PxValue) => void;
  max: number;
  allowAuto?: boolean;
  /** A spacer's height must be set: emptying the box keeps the last value. */
  required?: boolean;
  disabled?: boolean;
  error?: string | undefined;
}) {
  const id = useId();
  const auto = value === "auto";
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <label htmlFor={id} className="text-xs font-bold">
        {label} (px)
      </label>
      <div className="flex items-center gap-2">
        <input
          {...fieldProps(id, error)}
          type="number"
          inputMode="numeric"
          min={0}
          max={max}
          step={1}
          disabled={disabled || auto}
          value={typeof value === "number" ? value : ""}
          placeholder={auto ? "auto" : "–"}
          onChange={(e) => {
            if (e.target.value === "") {
              if (!required) onChange(undefined);
              return;
            }
            onChange(Number(e.target.value));
          }}
          className={`${INPUT} w-24`}
        />
        {allowAuto && (
          <label className="flex min-h-11 items-center gap-1.5 text-xs font-semibold">
            <input
              type="checkbox"
              aria-label={`${label}: auto`}
              checked={auto}
              disabled={disabled}
              onChange={(e) => onChange(e.target.checked ? "auto" : required ? 0 : undefined)}
              className="size-5 accent-ink"
            />
            auto
          </label>
        )}
      </div>
      <FieldError id={id} error={error} />
    </div>
  );
}

const SIDES = ["top", "right", "bottom", "left"] as const;
type Side = (typeof SIDES)[number];
export type Sides = Partial<Record<Side, number | "auto">>;

/**
 * A margin or padding: one length per side. A side left empty is left out, and so is the whole
 * object when no side is set.
 */
export function SidesField({
  legend,
  value,
  onChange,
  max,
  allowAuto,
  disabled = false,
  errorAt,
}: {
  legend: string;
  value: Sides | undefined;
  onChange: (value: Sides | undefined) => void;
  max: number;
  allowAuto: boolean;
  disabled?: boolean;
  errorAt: (side: Side) => string | undefined;
}) {
  const set = (side: Side, next: PxValue) => {
    const sides: Sides = { ...value };
    if (next === undefined) delete sides[side];
    else sides[side] = next;
    onChange(Object.keys(sides).length > 0 ? sides : undefined);
  };
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="mb-1 text-sm font-bold">{legend}</legend>
      <div className="grid grid-cols-2 gap-3">
        {SIDES.map((side) => (
          <PxField
            key={side}
            label={`${legend} ${side}`}
            value={value?.[side]}
            onChange={(next) => set(side, next)}
            max={max}
            allowAuto={allowAuto}
            disabled={disabled}
            error={errorAt(side)}
          />
        ))}
      </div>
    </fieldset>
  );
}
