"use client";

import {
  BLOCK_ICONS,
  CUSTOM_BLOCKS,
  CustomBlockNameSchema,
  GAP_PX_MAX,
  MARGIN_PX_MAX,
  PADDING_PX_MAX,
  TEXT_INPUT_MAX_LENGTH,
  ThemeColorTokenSchema,
  ThemeRadiusSchema,
  ThemeSizeSchema,
  nodeExits,
  type BlockScreenNode,
  type CustomBlockName,
  type FunnelBlock,
  type FunnelDefinitionV2,
  type FunnelImage,
  type OptionsBlock,
} from "@speakup/shared";
import { useId, useState, type ReactNode } from "react";
import { ImageField, VideoField } from "../media";
import { uniqueId } from "../model";
import { FieldError, INPUT, OtherErrors, fieldProps, type NodeDraft } from "../node-form";
import {
  OVERRIDABLE,
  addOption,
  blockErrorPath,
  followExits,
  removeOption,
  setBlockOverride,
  setOptionOverride,
  setRouting,
  takenQuestionKeys,
  updateBlock,
  type BlockPath,
  type OverrideField,
} from "./blocks-model";
import { PxField, SidesField, type Sides } from "./spacing-field";

/**
 * The fields of one block, by its type. On the screen itself every field edits the block. In a
 * variation (`variant`), only what a variation may change (OVERRIDABLE: copy and looks) is
 * editable, showing the variation's value else the screen's; editing it writes the variation's
 * `content.blocks[blockId]`. Every other field shows the screen's value, read only. Each field
 * shows the schema's error at its own path; errors no field shows are listed under the form.
 */

type Variant = { id: string; index: number };

/** What a field needs from the block it's on. */
type Binding = {
  block: FunnelBlock;
  draft: NodeDraft;
  node: BlockScreenNode;
  variant: Variant | undefined;
  /** Where the block's own errors are: `content.blocks.2`. */
  at: string;
  /** Can this field be edited here (always on the screen; overridable ones in a variation)? */
  editable: (key: string) => boolean;
  /** The value shown: the variation's change, else the block's. */
  value: (key: string) => unknown;
  /** Where its errors are, dotted: the block's path, or the variation's for an overridable one. */
  path: (key: string) => string;
  error: (key: string) => string | undefined;
  set: (key: string, value: unknown) => void;
  /** Replaces the block (on the screen only); `rewire` adjusts the edges when exits change. */
  replace: (block: FunnelBlock, rewire?: (def: FunnelDefinitionV2) => FunnelDefinitionV2) => void;
};

/** The block with `patch` applied; an undefined value leaves the field out. */
function patched(block: FunnelBlock, patch: Record<string, unknown>): FunnelBlock {
  const next: Record<string, unknown> = { ...block, ...patch };
  for (const [key, value] of Object.entries(patch)) if (value === undefined) delete next[key];
  // The schema checks the result before it reaches the funnel.
  return next as FunnelBlock;
}

function bind(
  block: FunnelBlock,
  path: BlockPath,
  draft: NodeDraft,
  node: BlockScreenNode,
  variant: Variant | undefined,
): Binding {
  const base = blockErrorPath(path);
  const own = variant
    ? (node.variants?.[variant.index]?.content.blocks?.[block.id] as
        Record<string, unknown> | undefined)
    : undefined;
  const overridable = (key: string) => (OVERRIDABLE[block.type] as readonly string[]).includes(key);
  const editable = (key: string) => !variant || overridable(key);
  const variantPath = (key: string) =>
    `variants.${variant?.index ?? 0}.content.blocks.${block.id}.${key}`;
  const replace: Binding["replace"] = (next, rewire) =>
    draft.update({ ...node, content: updateBlock(node.content, path, () => next) }, rewire);
  return {
    block,
    draft,
    node,
    variant,
    at: base,
    editable,
    value: (key) =>
      variant && overridable(key) && own?.[key] !== undefined
        ? own[key]
        : (block as Record<string, unknown>)[key],
    path: (key) => (variant && overridable(key) ? variantPath(key) : `${base}.${key}`),
    error: (key) =>
      (variant && overridable(key) ? draft.errorAt(variantPath(key)) : undefined) ??
      draft.errorAt(`${base}.${key}`),
    set(key, value) {
      if (!variant) return replace(patched(block, { [key]: value }));
      if (!overridable(key)) return;
      draft.update(
        setBlockOverride(node, variant.id, block.id, key as OverrideField, value as never),
      );
    },
    replace,
  };
}

// ---------- Choices ----------

const COLOR_NAMES: Record<string, string> = {
  background: "Background",
  surface: "Surface",
  text: "Text",
  mutedText: "Muted text",
  primary: "Primary",
  primaryText: "Text on primary",
  accent: "Accent",
  border: "Border",
  dark: "Dark",
  darkText: "Text on dark",
  darkMutedText: "Muted text on dark",
  darkAccent: "Accent on dark",
  success: "Success",
  danger: "Danger",
};
type Choice = { value: string; label: string };
const choices = (values: readonly string[], names: Record<string, string> = {}): Choice[] =>
  values.map((value) => ({ value, label: names[value] ?? value }));
export const COLORS = choices(ThemeColorTokenSchema.options, COLOR_NAMES);
const SIZES = choices(ThemeSizeSchema.options);
const RADII = choices(ThemeRadiusSchema.options);
const ICONS = choices(BLOCK_ICONS);
const ALIGN = choices(["start", "center", "end"], { start: "Start", center: "Center", end: "End" });
const WEIGHTS = choices(["regular", "medium", "bold"], {
  regular: "Regular",
  medium: "Medium",
  bold: "Bold",
});

// ---------- Fields ----------

/**
 * A text box bound to `k`. `optional`: emptied, the field is left out. In a variation, emptied,
 * the variation's change is dropped and the screen's copy shows again (as the placeholder, so the
 * box stays empty to type into).
 */
function Text({
  b,
  k,
  label,
  multiline = false,
  optional = false,
  hint,
}: {
  b: Binding;
  k: string;
  label: string;
  multiline?: boolean;
  optional?: boolean;
  hint?: string;
}) {
  const value = b.value(k);
  const [emptied, setEmptied] = useState(false);
  const fromScreen = b.variant !== undefined && b.editable(k);
  const screenValue = (b.block as Record<string, unknown>)[k];
  return (
    <TextInput
      label={optional ? `${label} (optional)` : label}
      value={emptied ? "" : typeof value === "string" ? value : ""}
      placeholder={fromScreen && typeof screenValue === "string" ? screenValue : undefined}
      onChange={(next) => {
        setEmptied(fromScreen && next === "");
        b.set(k, next === "" && (optional || fromScreen) ? undefined : next);
      }}
      disabled={!b.editable(k)}
      multiline={multiline}
      hint={hint}
      error={b.error(k)}
    />
  );
}

function TextInput({
  label,
  value,
  onChange,
  disabled = false,
  multiline = false,
  hint,
  error,
  placeholder,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string | undefined;
  disabled?: boolean;
  multiline?: boolean;
  hint?: string | undefined;
  error?: string | undefined;
}) {
  const id = useId();
  const common = {
    ...fieldProps(id, error),
    value,
    disabled,
    placeholder,
    onChange: (e: { target: { value: string } }) => onChange(e.target.value),
  };
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <label htmlFor={id} className="text-sm font-bold">
        {label}
      </label>
      {hint && <p className="text-xs text-muted">{hint}</p>}
      {multiline ? (
        <textarea {...common} rows={3} className={`${INPUT} py-2.5 disabled:bg-card-2`} />
      ) : (
        <input {...common} type="text" className={`${INPUT} disabled:bg-card-2`} />
      )}
      <FieldError id={id} error={error} />
    </div>
  );
}

/** A select bound to `k`; "" (shown as `unset`) leaves the field out. */
function Select({
  b,
  k,
  label,
  options,
  unset = "Theme default",
}: {
  b: Binding;
  k: string;
  label: string;
  options: readonly Choice[];
  /** null: the field must be set. */
  unset?: string | null;
}) {
  const value = b.value(k);
  return (
    <SelectInput
      label={label}
      value={value === undefined ? "" : String(value)}
      options={unset === null ? options : [{ value: "", label: unset }, ...options]}
      onChange={(next) => b.set(k, next === "" ? undefined : next)}
      disabled={!b.editable(k)}
      error={b.error(k)}
    />
  );
}

export function SelectInput({
  label,
  value,
  options,
  onChange,
  disabled = false,
  error,
}: {
  label: string;
  value: string;
  options: readonly Choice[];
  onChange: (value: string) => void;
  disabled?: boolean;
  error?: string | undefined;
}) {
  const id = useId();
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <label htmlFor={id} className="text-sm font-bold">
        {label}
      </label>
      <select
        {...fieldProps(id, error)}
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value)}
        className={`${INPUT} disabled:bg-card-2`}
      >
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
      <FieldError id={id} error={error} />
    </div>
  );
}

/** A checkbox bound to `k`; the field is left out when it means the default (`defaultOn`). */
function Check({
  b,
  k,
  label,
  hint,
  defaultOn = false,
  checked,
  onToggle,
}: {
  b: Binding;
  k: string;
  label: string;
  hint?: string;
  /** The field's meaning when left out (stackOnMobile is on unless false). */
  defaultOn?: boolean;
  /** Whether it's on, when that isn't the field being true (a multiple choice's `route`). */
  checked?: boolean;
  /** Instead of setting the field (routing, which changes more). */
  onToggle?: (on: boolean) => void;
}) {
  const value = b.value(k);
  const on = checked ?? (value === undefined ? defaultOn : value === true);
  return (
    <CheckInput
      label={label}
      hint={hint}
      checked={on}
      disabled={!b.editable(k)}
      error={b.error(k)}
      onChange={(next) => {
        if (onToggle) return onToggle(next);
        // Left out when it means the default.
        b.set(k, next === defaultOn ? undefined : next);
      }}
    />
  );
}

export function CheckInput({
  label,
  hint,
  checked,
  disabled = false,
  error,
  onChange,
}: {
  label: string;
  hint?: string | undefined;
  checked: boolean;
  disabled?: boolean;
  error?: string | undefined;
  onChange: (on: boolean) => void;
}) {
  const id = useId();
  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-start gap-3">
        <input
          {...fieldProps(id, error)}
          type="checkbox"
          checked={checked}
          disabled={disabled}
          onChange={(e) => onChange(e.target.checked)}
          className="mt-0.5 size-5 shrink-0 accent-ink"
        />
        <div className="flex flex-col gap-0.5">
          <label htmlFor={id} className="text-sm font-bold">
            {label}
          </label>
          {hint && <p className="text-xs text-muted">{hint}</p>}
        </div>
      </div>
      <FieldError id={id} error={error} />
    </div>
  );
}

/** A whole number bound to `k`, shown in `scale` units (seconds for ms); empty leaves it out. */
function NumberInput({
  b,
  k,
  label,
  min,
  max,
  scale = 1,
  optional = false,
}: {
  b: Binding;
  k: string;
  label: string;
  min: number;
  max: number;
  scale?: number;
  optional?: boolean;
}) {
  const id = useId();
  const value = b.value(k);
  const error = b.error(k);
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-sm font-bold">
        {optional ? `${label} (optional)` : label}
      </label>
      <input
        {...fieldProps(id, error)}
        type="number"
        inputMode="numeric"
        min={min}
        max={max}
        disabled={!b.editable(k)}
        value={typeof value === "number" ? value / scale : ""}
        onChange={(e) => {
          if (e.target.value === "") {
            if (optional) b.set(k, undefined);
            return;
          }
          b.set(k, Math.round(Number(e.target.value) * scale));
        }}
        className={`${INPUT} w-28 disabled:bg-card-2`}
      />
      <FieldError id={id} error={error} />
    </div>
  );
}

/** A list of short lines (a chart's axis, a progress's steps): edit, add, remove. */
function Lines({
  b,
  k,
  label,
  item,
  min,
  max,
}: {
  b: Binding;
  k: string;
  label: string;
  item: string;
  min: number;
  max: number;
}) {
  const id = useId();
  const raw = b.value(k);
  const lines = Array.isArray(raw) ? (raw as string[]) : [];
  const disabled = !b.editable(k);
  return (
    <fieldset className="flex flex-col gap-2">
      <legend id={id} className="mb-1 text-sm font-bold">
        {label}
      </legend>
      {lines.map((line, i) => (
        <div key={i} className="flex items-end gap-1">
          <div className="min-w-0 flex-1">
            <TextInput
              label={`${item} ${i + 1}`}
              value={line}
              disabled={disabled}
              onChange={(next) =>
                b.set(
                  k,
                  lines.map((l, j) => (j === i ? next : l)),
                )
              }
              error={b.error(`${k}.${i}`)}
            />
          </div>
          <button
            type="button"
            className="btn btn-sm min-h-11 btn-ghost"
            disabled={disabled || lines.length <= min}
            title={lines.length <= min ? `Keep at least ${min}` : undefined}
            onClick={() =>
              b.set(
                k,
                lines.filter((_, j) => j !== i),
              )
            }
          >
            Remove {item.toLowerCase()} {i + 1}
          </button>
        </div>
      ))}
      <FieldError id={id} error={b.error(k)} />
      <button
        type="button"
        className="btn btn-sm min-h-11 w-fit btn-secondary"
        disabled={disabled || lines.length >= max}
        title={lines.length >= max ? `At most ${max}` : undefined}
        onClick={() => b.set(k, [...lines, `${item} ${lines.length + 1}`])}
      >
        Add {item.toLowerCase()}
      </button>
    </fieldset>
  );
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  const id = useId();
  return (
    <section aria-labelledby={id} className="flex flex-col gap-3">
      <h4 id={id} className="text-sm font-bold text-muted uppercase">
        {title}
      </h4>
      {children}
    </section>
  );
}

// ---------- The form ----------

/** Fields whose errors the forms show where they are; anything else is listed under the form. */
const SHOWN = [
  "text",
  "level",
  "size",
  "weight",
  "color",
  "align",
  "style",
  "icon",
  "image",
  "shape",
  "radius",
  "fit",
  "maxWidth",
  "src",
  "asset",
  "poster",
  "alt",
  "video",
  "label",
  "variant",
  "action",
  "mode",
  "question",
  "layout",
  "columns",
  "imageStyle",
  "autoAdvance",
  "routeByAnswer",
  "max",
  "kind",
  "placeholder",
  "required",
  "maxLength",
  "startLabel",
  "endLabel",
  "axisLabels",
  "caption",
  "items",
  "durationMs",
  "advanceWhenDone",
  "height",
  "component",
  "props",
  "gap",
  "justify",
  "wrap",
  "fullBleed",
  "expandOnDesktop",
  "stackOnMobile",
  "background",
  "border",
  "margin",
  "padding",
  // A container's blocks have their own forms.
  "blocks",
];

export function BlockFields({
  block,
  path,
  draft,
  node,
  definition,
  variant,
}: {
  block: FunnelBlock;
  path: BlockPath;
  draft: NodeDraft;
  node: BlockScreenNode;
  definition: FunnelDefinitionV2;
  variant?: Variant | undefined;
}) {
  const b = bind(block, path, draft, node, variant);
  const at = variant
    ? `variants.${variant.index}.content.blocks.${block.id}`
    : blockErrorPath(path);
  const optionPaths =
    block.type === "options"
      ? block.options.flatMap((option, i) =>
          variant
            ? [`${at}.options.${option.id}`]
            : ["label", "hint", "value", "id", "image", "icon"].map(
                (field) => `${at}.options.${i}.${field}`,
              ),
        )
      : [];
  // Errors at the block itself ("Add a Continue button…") and any its fields don't show.
  const others = draft.errorsIn(at, [...SHOWN.map((key) => `${at}.${key}`), ...optionPaths]);
  return (
    <div className="flex flex-col gap-5">
      {variant && (
        <p className="text-xs text-muted">
          A variation changes copy and looks only: greyed fields are the screen&apos;s own.
        </p>
      )}
      <OtherErrors errors={others} />
      <TypeFields b={b} path={path} definition={definition} />
      <Spacing b={b} />
    </div>
  );
}

function TypeFields({
  b,
  path,
  definition,
}: {
  b: Binding;
  path: BlockPath;
  definition: FunnelDefinitionV2;
}) {
  const { block } = b;
  switch (block.type) {
    case "heading":
      return (
        <>
          <Text b={b} k="text" label="Text" hint="*accent* and **bold** marks work here." />
          <SelectInput
            label="Level"
            value={String(block.level ?? 1)}
            options={choices(["1", "2", "3"], { 1: "1 (screen title)", 2: "2", 3: "3" })}
            disabled={!b.editable("level")}
            error={b.error("level")}
            onChange={(next) => b.set("level", next === "1" ? undefined : Number(next))}
          />
          <Select b={b} k="size" label="Size" options={SIZES} unset="By level" />
          <Select b={b} k="weight" label="Weight" options={WEIGHTS} />
          <Select b={b} k="color" label="Colour" options={COLORS} />
          <Select b={b} k="align" label="Align" options={ALIGN} />
        </>
      );
    case "text":
      return (
        <>
          <Text
            b={b}
            k="text"
            label="Text"
            multiline
            hint="*accent*, **bold** and [links](/legal/terms) to pages on this site."
          />
          <Select
            b={b}
            k="style"
            label="Style"
            options={choices(["body", "small", "quote", "label"], {
              body: "Body",
              small: "Small",
              quote: "Quote",
              label: "Label",
            })}
            unset="Body"
          />
          <Select b={b} k="color" label="Colour" options={COLORS} />
          <Select b={b} k="align" label="Align" options={ALIGN} />
          <Select b={b} k="icon" label="Icon" options={ICONS} unset="No icon" />
        </>
      );
    case "image":
      return (
        <>
          <ImageInput b={b} />
          <Select
            b={b}
            k="shape"
            label="Shape"
            options={choices(["rect", "round"], { rect: "Rectangle", round: "Round" })}
            unset="Rectangle"
          />
          <Select b={b} k="radius" label="Corners" options={RADII} />
          <Select
            b={b}
            k="fit"
            label="Fit"
            options={choices(["contain", "cover"], { contain: "Contain", cover: "Cover" })}
            unset="Contain"
          />
          <Select b={b} k="maxWidth" label="Widest" options={SIZES} unset="Full width" />
        </>
      );
    case "video":
      return <VideoInput b={b} />;
    case "button":
      return <ButtonFields b={b} />;
    case "options":
      return <OptionsFields b={b} path={path} definition={definition} />;
    case "input":
      return <InputFields b={b} definition={definition} />;
    case "chart":
      return (
        <>
          <Select
            b={b}
            k="kind"
            label="Chart"
            options={choices(["growth", "compare"], {
              growth: "Growth curve",
              compare: "With practice and without",
            })}
            unset={null}
          />
          <Text b={b} k="startLabel" label="Start label" />
          <Text b={b} k="endLabel" label="End label" />
          <Lines b={b} k="axisLabels" label="Axis labels" item="Label" min={2} max={4} />
          <Text b={b} k="caption" label="Caption" optional />
        </>
      );
    case "progress":
      return (
        <>
          <Select
            b={b}
            k="style"
            label="Style"
            options={choices(["bar", "ring"], { bar: "Bar", ring: "Ring" })}
            unset={null}
          />
          <Lines b={b} k="items" label="Steps it ticks off" item="Step" min={1} max={5} />
          <NumberInput b={b} k="durationMs" label="Takes (seconds)" min={1} max={20} scale={1000} />
          <Check b={b} k="advanceWhenDone" label="Move on when done" />
        </>
      );
    case "spacer":
      return (
        <PxField
          label="Height"
          value={b.value("height") as number | "auto"}
          onChange={(next) => b.set("height", next)}
          max={MARGIN_PX_MAX}
          allowAuto
          required
          disabled={!b.editable("height")}
          error={b.error("height")}
        />
      );
    case "custom":
      return <CustomFields b={b} definition={definition} />;
    case "row":
      return (
        <>
          <Gap b={b} />
          <Select
            b={b}
            k="align"
            label="Align (across)"
            options={choices(["start", "center", "end", "stretch"], {
              start: "Start",
              center: "Center",
              end: "End",
              stretch: "Stretch",
            })}
          />
          <Select
            b={b}
            k="justify"
            label="Justify (along)"
            options={choices(["start", "center", "end", "between"], {
              start: "Start",
              center: "Center",
              end: "End",
              between: "Space between",
            })}
          />
          <Check b={b} k="wrap" label="Wrap" />
          <Check b={b} k="stackOnMobile" label="Stack on a phone" defaultOn />
          <Check b={b} k="fullBleed" label="Edge to edge" hint="Past the screen's padding." />
          <Check b={b} k="expandOnDesktop" label="Wider on a desktop" />
        </>
      );
    case "stack":
      return (
        <>
          <Gap b={b} />
          <Select b={b} k="background" label="Background" options={COLORS} unset="None" />
          <Check b={b} k="border" label="Border" />
          <Select b={b} k="radius" label="Corners" options={RADII} />
        </>
      );
  }
}

function Gap({ b }: { b: Binding }) {
  return (
    <PxField
      label="Gap"
      value={b.value("gap") as number | undefined}
      onChange={(next) => b.set("gap", next)}
      max={GAP_PX_MAX}
      disabled={!b.editable("gap")}
      error={b.error("gap")}
    />
  );
}

/** Margin (px or auto per side) and padding (px only), the schema's ranges. */
function Spacing({ b }: { b: Binding }) {
  return (
    <Group title="Spacing">
      <SidesField
        legend="Margin"
        value={b.value("margin") as Sides | undefined}
        onChange={(next) => b.set("margin", next)}
        max={MARGIN_PX_MAX}
        allowAuto
        disabled={!b.editable("margin")}
        errorAt={(side) => b.error(`margin.${side}`)}
      />
      <SidesField
        legend="Padding"
        value={b.value("padding") as Sides | undefined}
        onChange={(next) => b.set("padding", next)}
        max={PADDING_PX_MAX}
        allowAuto={false}
        disabled={!b.editable("padding")}
        errorAt={(side) => b.error(`padding.${side}`)}
      />
    </Group>
  );
}

function ImageInput({ b }: { b: Binding }) {
  if (!b.editable("image")) return null;
  return (
    <ImageField
      value={b.value("image")}
      set={(next) => b.set("image", next)}
      draft={b.draft}
      path={b.path("image")}
    />
  );
}

/**
 * A video block's source: an uploaded video (with its poster), or a video on this site. A
 * variation swaps the whole source (`video`).
 */
function VideoInput({ b }: { b: Binding }) {
  const { block } = b;
  if (block.type !== "video") return null;
  const own = b.variant ? (b.value("video") as Record<string, unknown> | undefined) : undefined;
  const source = (own ?? block) as { src?: string; asset?: string; poster?: string; alt: string };
  const current = { src: source.src, asset: source.asset, poster: source.poster, alt: source.alt };
  const write = (next: typeof current) => {
    const clean = Object.fromEntries(Object.entries(next).filter(([, v]) => v !== undefined));
    if (b.variant) b.set("video", clean);
    else
      b.replace(
        patched(block, { src: next.src, asset: next.asset, poster: next.poster, alt: next.alt }),
      );
  };
  const path = b.variant ? b.path("video") : b.at;
  return (
    <>
      {current.src === undefined && (
        <VideoField
          value={current.asset === undefined ? undefined : current}
          set={(next) => {
            const video = next as { asset?: string; poster?: string; alt?: string } | undefined;
            write({
              src: undefined,
              asset: video?.asset,
              poster: video?.poster,
              alt: video?.alt ?? current.alt,
            });
          }}
          draft={b.draft}
          path={path}
        />
      )}
      {current.asset === undefined && (
        <>
          <TextInput
            label="Or a video on this site"
            hint="A path, like /funnel/intro.mp4."
            value={current.src ?? ""}
            onChange={(src) => write({ ...current, src: src === "" ? undefined : src })}
            error={b.draft.errorAt(`${path}.src`)}
          />
          {current.src !== undefined && (
            <TextInput
              label="Alt text"
              value={current.alt}
              onChange={(alt) => write({ ...current, alt })}
              error={b.draft.errorAt(`${path}.alt`)}
            />
          )}
        </>
      )}
    </>
  );
}

const ACTIONS = choices(["next", "exit", "link"], {
  next: "Continue (submits the screen)",
  exit: "Leave by its own exit",
  link: "Open a page on this site",
});

function ButtonFields({ b }: { b: Binding }) {
  const { block } = b;
  if (block.type !== "button") return null;
  const { action } = block;
  const editable = b.editable("action");
  const setAction = (type: string) => {
    if (type === "next") b.set("action", { type: "next" });
    if (type === "exit") {
      const exit = uniqueId(new Set([...nodeExits(b.node), "next", "else"]), "skip");
      b.set("action", { type: "exit", exit });
    }
    if (type === "link") b.set("action", { type: "link", href: "/legal/terms" });
  };
  return (
    <>
      <Text b={b} k="label" label="Label" />
      <Select
        b={b}
        k="variant"
        label="Look"
        options={choices(["primary", "secondary", "ghost"], {
          primary: "Primary",
          secondary: "Secondary",
          ghost: "Ghost",
        })}
        unset="Primary"
      />
      <Select b={b} k="icon" label="Icon" options={ICONS} unset="No icon" />
      <SelectInput
        label="When pressed"
        value={action.type}
        options={ACTIONS}
        disabled={!editable}
        onChange={setAction}
        error={b.error("action")}
      />
      {action.type === "exit" && (
        <TextInput
          label="Exit name"
          hint="Its own wire on the board."
          value={action.exit}
          disabled={!editable}
          onChange={(exit) => b.set("action", { type: "exit", exit })}
          error={b.error("action.exit")}
        />
      )}
      {action.type === "link" && (
        <TextInput
          label="Page"
          hint="A path on this site, like /legal/terms."
          value={action.href}
          disabled={!editable}
          onChange={(href) => b.set("action", { type: "link", href })}
          error={b.error("action.href")}
        />
      )}
    </>
  );
}

function OptionsFields({
  b,
  path,
  definition,
}: {
  b: Binding;
  path: BlockPath;
  definition: FunnelDefinitionV2;
}) {
  const { block, draft, variant } = b;
  if (block.type !== "options") return null;
  const onScreen = !variant;
  const rewire = followExits(definition, draft.id);
  const routes = block.mode === "single" ? block.routeByAnswer === true : block.route !== undefined;
  const setMode = (mode: string) => {
    if (mode === block.mode) return;
    const next: OptionsBlock = { ...block, mode: mode === "multi" ? "multi" : "single" };
    // What only the other mode takes goes, so the block stays valid; routing is switched off.
    delete next.autoAdvance;
    delete next.routeByAnswer;
    delete next.max;
    delete next.route;
    if (next.mode === "multi") {
      if (next.layout === "yesno") delete next.layout;
      next.options = next.options.map((option) => {
        const multi = { ...option };
        delete multi.reaction;
        delete multi.pickDate;
        return multi;
      });
    }
    b.replace(next, rewire);
  };
  return (
    <>
      <SelectInput
        label="Answers"
        value={block.mode}
        options={choices(["single", "multi"], { single: "One answer", multi: "Several answers" })}
        disabled={!onScreen}
        onChange={setMode}
        error={b.error("mode")}
      />
      <TextInput
        label="Question key"
        hint="Where the answer is saved; unique in the funnel."
        value={block.question.key}
        disabled={!onScreen}
        onChange={(key) => b.set("question", { ...block.question, key })}
        error={b.error("question.key") ?? b.error("question")}
      />
      <Select
        b={b}
        k="layout"
        label="Layout"
        options={choices(
          block.mode === "single" ? ["list", "grid", "chips", "yesno"] : ["list", "grid", "chips"],
          { list: "List", grid: "Grid", chips: "Chips", yesno: "Yes / no" },
        )}
        unset="List"
      />
      {block.layout === "grid" && (
        <NumberInput b={b} k="columns" label="Columns" min={1} max={3} optional />
      )}
      <Select
        b={b}
        k="imageStyle"
        label="Option pictures"
        options={choices(["tile", "art", "card", "round"], {
          tile: "Tile",
          art: "Art",
          card: "Card",
          round: "Round",
        })}
        unset="Tile"
      />
      {block.mode === "single" ? (
        <Check
          b={b}
          k="autoAdvance"
          label="Leave on the pick"
          hint="No Continue button needed when it's the only question."
        />
      ) : (
        <NumberInput b={b} k="max" label="Most picks" min={1} max={20} optional />
      )}
      <Check
        b={b}
        k={block.mode === "single" ? "routeByAnswer" : "route"}
        label="Route by answer"
        checked={routes}
        hint={
          block.mode === "single"
            ? "Each option gets its own exit on the board, leading where Continue led."
            : "Each option gets a rule and its own exit (else: none picked matches). Rules naming several options are set in the JSON."
        }
        onToggle={(on) => b.replace(setRouting(block, on), rewire)}
      />
      {routes && block.mode === "multi" && (
        <OtherErrors errors={draft.errorsIn(`${blockErrorPath(path)}.route`)} />
      )}
      <OptionRows b={b} block={block} path={path} />
    </>
  );
}

function OptionRows({ b, block, path }: { b: Binding; block: OptionsBlock; path: BlockPath }) {
  const id = useId();
  const { draft, node, variant } = b;
  const at = blockErrorPath(path);
  const own = variant
    ? node.variants?.[variant.index]?.content.blocks?.[block.id]?.options
    : undefined;
  const setOption = (
    i: number,
    field: "label" | "hint" | "value" | "icon" | "image",
    value: unknown,
  ) => {
    const option = block.options[i];
    if (!option) return;
    if (variant) {
      if (field === "value" || field === "icon") return;
      draft.update(setOptionOverride(node, variant.id, block.id, option.id, field, value as never));
      return;
    }
    const options = block.options.map((o, j) => {
      if (j !== i) return o;
      const next: Record<string, unknown> = { ...o, [field]: value };
      if (value === undefined) delete next[field];
      return next as typeof o;
    });
    b.replace({ ...block, options });
  };
  const errorOf = (i: number, optionId: string, field: string) =>
    (variant
      ? draft.errorAt(
          `variants.${variant.index}.content.blocks.${block.id}.options.${optionId}.${field}`,
        )
      : undefined) ?? draft.errorAt(`${at}.options.${i}.${field}`);
  return (
    <fieldset className="flex flex-col gap-3">
      <legend id={id} className="mb-1 text-sm font-bold">
        Options
      </legend>
      {block.options.map((option, i) => {
        const name = `Option ${i + 1}`;
        const shown = { ...option, ...own?.[option.id] };
        return (
          <div key={option.id} className="flex flex-col gap-2 rounded-xl border border-line p-3">
            <TextInput
              label={`${name} label`}
              value={shown.label}
              onChange={(label) => setOption(i, "label", label)}
              error={errorOf(i, option.id, "label") ?? errorOf(i, option.id, "id")}
            />
            <TextInput
              label={`${name} hint (optional)`}
              value={shown.hint ?? ""}
              onChange={(hint) => setOption(i, "hint", hint === "" ? undefined : hint)}
              error={errorOf(i, option.id, "hint")}
            />
            <details className="flex flex-col gap-2">
              <summary className="min-h-11 cursor-pointer py-2 text-sm font-semibold">
                {name}: saved value, icon, picture
              </summary>
              <div className="flex flex-col gap-3 pt-2">
                <TextInput
                  label={`${name} saved as`}
                  hint="The answer stored; options keep their id when it changes."
                  value={option.value}
                  disabled={Boolean(variant)}
                  onChange={(value) => setOption(i, "value", value)}
                  error={errorOf(i, option.id, "value")}
                />
                <SelectInput
                  label={`${name} icon`}
                  value={option.icon ?? ""}
                  options={[{ value: "", label: "No icon" }, ...ICONS]}
                  disabled={Boolean(variant)}
                  onChange={(icon) => setOption(i, "icon", icon === "" ? undefined : icon)}
                  error={errorOf(i, option.id, "icon")}
                />
                <ImageField
                  value={shown.image as FunnelImage | undefined}
                  set={(image) => setOption(i, "image", image)}
                  draft={draft}
                  path={
                    variant
                      ? `variants.${variant.index}.content.blocks.${block.id}.options.${option.id}.image`
                      : `${at}.options.${i}.image`
                  }
                />
              </div>
            </details>
            {!variant && (
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  className="btn btn-sm min-h-11 btn-ghost"
                  disabled={i === 0}
                  onClick={() => b.replace(moveOption(block, i, -1))}
                >
                  Move {name.toLowerCase()} up
                </button>
                <button
                  type="button"
                  className="btn btn-sm min-h-11 btn-ghost"
                  disabled={i === block.options.length - 1}
                  onClick={() => b.replace(moveOption(block, i, 1))}
                >
                  Move {name.toLowerCase()} down
                </button>
                <button
                  type="button"
                  className="btn btn-sm min-h-11 btn-ghost"
                  disabled={block.options.length === 1}
                  title={
                    block.options.length === 1 ? "A question needs at least one option" : undefined
                  }
                  onClick={() => draft.update(removeOption(node, path, option.id))}
                >
                  Remove {name.toLowerCase()}
                </button>
              </div>
            )}
          </div>
        );
      })}
      <FieldError id={id} error={draft.errorAt(`${at}.options`)} />
      {!variant && (
        <button
          type="button"
          className="btn btn-sm min-h-11 w-fit btn-secondary"
          disabled={block.options.length >= 20}
          title={block.options.length >= 20 ? "A question has at most 20 options" : undefined}
          onClick={() => draft.update({ ...node, content: addOption(node.content, path) })}
        >
          Add option
        </button>
      )}
    </fieldset>
  );
}

/** Moves option `i` one place up (−1) or down (+1). */
function moveOption(block: OptionsBlock, i: number, by: -1 | 1): OptionsBlock {
  const to = i + by;
  if (to < 0 || to >= block.options.length) return block;
  const options = [...block.options];
  const [option] = options.splice(i, 1);
  if (option) options.splice(to, 0, option);
  return { ...block, options };
}

function InputFields({ b, definition }: { b: Binding; definition: FunnelDefinitionV2 }) {
  const { block, node } = b;
  if (block.type !== "input") return null;
  const setKind = (kind: string) => {
    if (kind === block.kind) return;
    if (kind === "email") {
      // The email is the lead's, not an answer: no question, no length.
      b.replace(patched(block, { kind, question: undefined, maxLength: undefined }));
      return;
    }
    const key = uniqueId(takenQuestionKeys(definition, node.content), "question");
    b.replace(patched(block, { kind, question: { key }, maxLength: TEXT_INPUT_MAX_LENGTH }));
  };
  return (
    <>
      <SelectInput
        label="Asks for"
        value={block.kind}
        options={choices(["text", "email"], {
          text: "A short typed answer",
          email: "The email (makes this the sign-up screen when required)",
        })}
        disabled={!b.editable("kind")}
        onChange={setKind}
        error={b.error("kind")}
      />
      <Text b={b} k="label" label="Label" optional />
      <Text b={b} k="placeholder" label="Placeholder" optional />
      <Check b={b} k="required" label="Required" />
      {block.kind === "text" && (
        <>
          <TextInput
            label="Question key"
            hint="Where the answer is saved; unique in the funnel."
            value={block.question?.key ?? ""}
            disabled={!b.editable("question")}
            onChange={(key) => b.set("question", { ...block.question, key })}
            error={b.error("question.key") ?? b.error("question")}
          />
          <NumberInput
            b={b}
            k="maxLength"
            label="Longest answer (characters)"
            min={1}
            max={TEXT_INPUT_MAX_LENGTH}
          />
        </>
      )}
    </>
  );
}

const CUSTOM_NAMES: Record<CustomBlockName, string> = {
  science_quote: "Research line (by an answer)",
  own_voice_figure: "Own voice figure",
  quiet_cost_counter: "Cost of staying quiet counter",
  friend_says: "What a friend would say",
  minutes_dials: "Minutes-a-day dials (asks a question)",
  predict_summary: "Plan end date",
  plan_summary: "Plan recap",
  commit_slides: "Promise slides",
  consent_banner: "Terms and privacy consent",
};

/** A component's starting props: valid where they can be, else what to fill in (named by errors). */
function startingProps(component: CustomBlockName, key: () => string): Record<string, unknown> {
  switch (component) {
    case "minutes_dials":
      return { question: { key: key() }, minutes: [5, 10, 15] };
    case "commit_slides":
      return { slides: ["I will practise every day", "I will speak up once this week"] };
    case "consent_banner":
      return { termsHref: "/legal/terms", privacyHref: "/legal/privacy" };
    default:
      return {};
  }
}

/**
 * A custom block: which component (a closed list, written in code) and its props, as JSON checked
 * against that component's own schema.
 */
function CustomFields({ b, definition }: { b: Binding; definition: FunnelDefinitionV2 }) {
  const { block, node, draft } = b;
  const id = useId();
  const shown = block.type === "custom" ? JSON.stringify(block.props, null, 2) : "";
  const [text, setText] = useState({ for: shown, value: shown });
  const [parseError, setParseError] = useState<string | null>(null);
  if (block.type !== "custom") return null;
  // Props changed from outside (another component picked): show them.
  const value = text.for === shown ? text.value : shown;
  const propsErrors = draft.errorsIn(`${b.at}.props`);
  const error = parseError ?? propsErrors[0];
  return (
    <>
      <SelectInput
        label="Component"
        value={block.component}
        options={CustomBlockNameSchema.options.map((name) => ({
          value: name,
          label: CUSTOM_NAMES[name],
        }))}
        disabled={!b.editable("component")}
        onChange={(next) => {
          const component = CustomBlockNameSchema.safeParse(next);
          if (!component.success) return;
          const props = startingProps(component.data, () =>
            uniqueId(takenQuestionKeys(definition, node.content), "question"),
          );
          setParseError(null);
          b.replace({ ...block, component: component.data, props });
        }}
        error={b.error("component")}
      />
      <div className="flex flex-col gap-1.5">
        <label htmlFor={id} className="text-sm font-bold">
          Props (JSON)
        </label>
        <p className="text-xs text-muted">
          Checked against the component&apos;s own fields
          {Object.keys(CUSTOM_BLOCKS[block.component].shape).length === 0
            ? ": it takes none."
            : `: ${Object.keys(CUSTOM_BLOCKS[block.component].shape).join(", ")}.`}
        </p>
        <textarea
          {...fieldProps(id, error)}
          value={value}
          disabled={!b.editable("props")}
          rows={5}
          spellCheck={false}
          onChange={(e) => {
            setText({ for: shown, value: e.target.value });
            let parsed: unknown;
            try {
              parsed = JSON.parse(e.target.value);
            } catch {
              setParseError("Not valid JSON yet");
              return;
            }
            if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
              setParseError("Props are an object: { … }");
              return;
            }
            setParseError(null);
            const next = { ...block, props: parsed as Record<string, unknown> };
            setText({ for: JSON.stringify(next.props, null, 2), value: e.target.value });
            b.replace(next);
          }}
          className={`${INPUT} py-2.5 font-mono text-xs disabled:bg-card-2`}
        />
        <FieldError id={id} error={error} />
      </div>
    </>
  );
}
