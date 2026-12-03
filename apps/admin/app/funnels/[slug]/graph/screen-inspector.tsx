"use client";

import {
  FunnelMascotMoodSchema,
  isBlockScreen,
  isScreenNode,
  type FunnelMascotMood,
  type FunnelNodeDef,
  type FunnelTemplateOption,
  isMultiChoice,
  isSingleChoice,
} from "@speakup/shared";
import { useId } from "react";
import { BlockSummary } from "./block-summary";
import type { GraphEditorProps } from "./editor-props";
import { uniqueId } from "./model";
import {
  FormSection,
  IconButton,
  INPUT,
  NumberField,
  OtherErrors,
  SelectField,
  TextField,
  fieldProps,
  FieldError,
  move,
  slotOf,
  useNodeDraft,
  withContent,
  type NodeDraft,
} from "./node-form";
import { ImageField, VideoField } from "./media";
import { PaywallPlansField } from "./paywall-plans";
import { TEMPLATE_INFO, nodeTitle } from "./templates";

/**
 * The fields of each template's content, in the order the inspector shows them. Slots are the
 * approved pieces a renderer fills (packages/shared funnel-templates.ts); `variant` marks the ones
 * a content variant may change too (copy and looks, never options or timing). Questions, their
 * keys and routing are in QuestionSettings.
 */
export type Slot =
  | { key: string; kind: "text" | "longText"; label: string; optional: boolean; variant: true }
  | { key: "mascot"; kind: "mascot"; variant: true }
  | { key: "image"; kind: "image"; variant: true }
  | { key: "video"; kind: "video"; variant: true }
  | { key: "buttonLabel"; kind: "button"; variant: true }
  | { key: string; kind: "lines"; label: string; item: string; variant: true }
  | { key: "options"; kind: "options"; variant: false }
  | { key: "personalizer"; kind: "personalizer"; variant: false }
  | {
      key: string;
      kind: "number";
      label: string;
      min: number;
      max: number;
      scale: number;
      variant: false;
    };

const text = (key: string, label: string, optional = false): Slot => ({
  key,
  kind: "text",
  label: optional ? `${label} (optional)` : label,
  optional,
  variant: true,
});
const heading = text("heading", "Heading");
const subtitle = text("subtitle", "Subtitle", true);
const mascot: Slot = { key: "mascot", kind: "mascot", variant: true };
const image: Slot = { key: "image", kind: "image", variant: true };
const video: Slot = { key: "video", kind: "video", variant: true };
const button: Slot = { key: "buttonLabel", kind: "button", variant: true };
const options: Slot = { key: "options", kind: "options", variant: false };

/** Both plan loaders edit the same things. */
const LOADER_SLOTS: readonly Slot[] = [
  heading,
  { key: "checklist", kind: "lines", label: "Checklist", item: "Checklist line", variant: true },
  {
    key: "durationMs",
    kind: "number",
    label: "Loading time (seconds)",
    min: 1,
    max: 60,
    scale: 1000,
    variant: false,
  },
];

/** A union, router or split isn't a screen: it has no slots; nor has a block screen (its blocks). */
export const SLOTS: Record<FunnelNodeDef["template"], readonly Slot[]> = {
  single_choice: [heading, subtitle, mascot, image, options],
  multi_choice: [heading, subtitle, mascot, image, button, options],
  single_choice_bottom: [heading, subtitle, mascot, image, options],
  multi_choice_bottom: [heading, subtitle, mascot, image, button, options],
  slider: [
    heading,
    text("lowLabel", "Label at 1"),
    text("highLabel", "Label at 5"),
    mascot,
    image,
    button,
  ],
  statement: [
    { key: "personalizer", kind: "personalizer", variant: false },
    // Both may be left out when a personalizer writes the copy: the schema says when they're needed.
    { key: "heading", kind: "text", label: "Heading", optional: true, variant: true },
    { key: "body", kind: "longText", label: "Body", optional: true, variant: true },
    mascot,
    image,
    video,
    button,
  ],
  // Tone, art, changing lines, compare cards, counter and calendar are edited as JSON.
  reflection: [
    { key: "heading", kind: "text", label: "Heading", optional: true, variant: true },
    { key: "body", kind: "longText", label: "Body", optional: true, variant: true },
    { key: "source", kind: "text", label: "Source line", optional: true, variant: true },
    image,
    video,
    button,
  ],
  video: [
    heading,
    { key: "takeaways", kind: "lines", label: "Takeaways", item: "Takeaway", variant: true },
    button,
    {
      key: "unlockAfterSec",
      kind: "number",
      label: "Continue unlocks after (seconds)",
      min: 1,
      max: 600,
      scale: 1,
      variant: false,
    },
  ],
  loader_with_questions: LOADER_SLOTS,
  loader_ring: LOADER_SLOTS,
  mic_permission: [
    text("heading", "Heading", true),
    subtitle,
    button,
    text("skipLabel", "Skip button (makes the voice check optional)", true),
  ],
  recording: [],
  auth_gate: [],
  results: [],
  plan_summary: [button],
  // Copy and art are the quiz's code; which screen it is changes in JSON.
  quiz_screen: [],
  // Their archetypes, answers, steps and calendar are edited as JSON for now.
  email_gate: [
    text("heading", "Heading", true),
    subtitle,
    text("optInLabel", "Newsletter checkbox", true),
    button,
  ],
  profile: [text("heading", "Heading", true), button],
  plan_ready: [heading, text("proof", "Social proof line", true), button],
  paywall: [],
  blocks: [],
  union: [],
  router: [],
  split: [],
};

const MOOD_NAMES: Record<FunnelMascotMood, string> = {
  idle: "Calm",
  listening: "Listening",
  happy: "Happy",
  thinking: "Thinking",
};
const MOODS = [
  { value: "" as const, label: "No mascot" },
  ...FunnelMascotMoodSchema.options.map((mood) => ({ value: mood, label: MOOD_NAMES[mood] })),
];

const PERSONALIZERS = [
  { value: "" as const, label: "Written here" },
  { value: "goalReflection" as const, label: "Reflection on the goal (from the answers)" },
  { value: "symptomReflection" as const, label: "Reflection on nerves (from the answers)" },
];

/**
 * The selected screen's content as form fields, one per slot of its template, with the schema's
 * errors inline. Every valid edit goes to the page at once, so the preview follows as you type.
 * A block screen's blocks are listed read only, with "Edit as JSON" (BlockSummary).
 */
export function ScreenInspector({
  definition,
  onChange,
  selectedId,
  wiring,
}: GraphEditorProps & {
  /** Where an option is wired ("→ Recording"), shown next to it; none: nothing shown. */
  wiring?: (optionId: string) => string;
}) {
  const draft = useNodeDraft({ definition, selectedId, onChange });
  if (!draft) {
    return <p className="text-sm text-muted">Select a screen on the canvas to edit it.</p>;
  }
  const { node } = draft;
  const slots = SLOTS[node.template];
  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-1">
        <h2 className="text-xl font-bold tracking-[-0.01em]">
          {TEMPLATE_INFO[node.template].name}
        </h2>
        <p className="text-sm break-words text-muted">{nodeTitle(node)}</p>
      </div>
      <TextField
        label="Name in the library"
        hint="How the board and the screen library call this screen. Left empty, it’s the heading."
        value={node.name ?? ""}
        // Empty is left out, so the screen is called by its heading again.
        onChange={(next) => draft.update(withName(node, next))}
        placeholder={nodeTitle(withName(node, ""))}
        error={draft.errorAt("name")}
      />
      {isBlockScreen(node) ? (
        <div key={draft.id} className="flex flex-col gap-3">
          <BlockSummary content={node.content} definition={definition} onChange={onChange} />
          <OtherErrors errors={draft.errorsIn("content")} />
        </div>
      ) : slots.length === 0 ? (
        <>
          <p className="text-sm text-muted">
            This screen&apos;s copy is built in: there&apos;s nothing to edit here
            {node.template === "paywall" ? " but the plans it offers." : "."}
          </p>
          {node.template === "paywall" && <PaywallPlansField key={draft.id} draft={draft} />}
        </>
      ) : (
        // Keyed by screen, so fields holding half-typed values start fresh on another screen.
        <div key={draft.id} className="flex flex-col gap-5">
          {slots.map((slot) =>
            slot.kind === "options" ? (
              <OptionsField key={slot.key} draft={draft} wiring={wiring} />
            ) : (
              <SlotField key={slot.key} slot={slot} draft={draft} />
            ),
          )}
          <OtherErrors
            errors={draft.errorsIn(
              "content",
              // Questions and routing have their own panel; their errors are shown there.
              [
                ...slots.map((slot) => `content.${slot.key}`),
                "content.question",
                "content.route",
                "content.routeByAnswer",
                "content.questions",
              ],
            )}
          />
        </div>
      )}
    </div>
  );
}

/** The screen with this name in the library; an empty one is left out (it's called by its heading). */
function withName(node: FunnelNodeDef, name: string): FunnelNodeDef {
  if (!isScreenNode(node)) return node;
  const named: FunnelNodeDef = { ...node };
  if (name === "") delete named.name;
  else named.name = name;
  return named;
}

/** One slot's field. Shared with a variation's tab (screen-dialog.tsx), which writes into it. */
export function SlotField({
  slot,
  draft,
  value = slotOf(draft.node, slot.key),
  set = (next) => draft.update(withContent(draft.node, { [slot.key]: next })),
  path = `content.${slot.key}`,
}: {
  slot: Slot;
  draft: NodeDraft;
  value?: unknown;
  set?: (value: unknown) => void;
  /** Where its errors are: `content.heading`, or `variants.0.content.heading` for a variant. */
  path?: string;
}) {
  const error = draft.errorAt(path);
  switch (slot.kind) {
    case "text":
    case "longText":
      return (
        <TextField
          label={slot.label}
          multiline={slot.kind === "longText"}
          value={typeof value === "string" ? value : ""}
          // An optional slot left empty is left out, not saved as "".
          onChange={(next) => set(next === "" && slot.optional ? undefined : next)}
          error={error}
        />
      );
    case "button":
      return (
        <TextField
          label="Button label (optional)"
          value={typeof value === "string" ? value : ""}
          onChange={(next) => set(next === "" ? undefined : next)}
          placeholder="Continue"
          error={error}
        />
      );
    case "mascot":
      return (
        <SelectField
          label="Mascot"
          value={typeof value === "string" ? (value as FunnelMascotMood) : ""}
          options={MOODS}
          onChange={(mood) => set(mood === "" ? undefined : mood)}
          error={error}
        />
      );
    case "image":
      return <ImageField value={value} set={set} draft={draft} path={path} />;
    case "video":
      return <VideoField value={value} set={set} draft={draft} path={path} />;
    case "lines":
      return (
        <LinesField
          label={slot.label}
          item={slot.item}
          value={Array.isArray(value) ? (value as string[]) : []}
          set={set}
          draft={draft}
          path={path}
        />
      );
    case "number": {
      const n = typeof value === "number" ? value / slot.scale : slot.min;
      return (
        <NumberField
          label={slot.label}
          value={n}
          min={slot.min}
          max={slot.max}
          onChange={(next) => set(Math.round(next * slot.scale))}
          error={error}
        />
      );
    }
    case "personalizer":
      return (
        <SelectField
          label="Copy"
          value={typeof value === "string" ? (value as "goalReflection") : ""}
          options={PERSONALIZERS}
          onChange={(next) => set(next === "" ? undefined : next)}
          error={error}
        />
      );
    case "options":
      return <OptionsField draft={draft} />;
  }
}

/** A list of lines (takeaways, a checklist): add, edit, reorder, remove. */
function LinesField({
  label,
  item,
  value,
  set,
  draft,
  path,
}: {
  label: string;
  item: string;
  value: string[];
  set: (value: unknown) => void;
  draft: NodeDraft;
  path: string;
}) {
  const id = useId();
  return (
    <div className="flex flex-col gap-2">
      <p id={id} className="text-sm font-bold">
        {label}
      </p>
      {value.length > 0 && (
        <ol aria-labelledby={id} className="flex flex-col gap-2">
          {value.map((line, i) => {
            const name = `${item} ${i + 1}`;
            return (
              <li key={i} className="flex flex-col gap-1">
                <div className="flex items-center gap-1">
                  <LineInput
                    label={name}
                    value={line}
                    onChange={(next) => set(value.map((l, j) => (j === i ? next : l)))}
                    error={draft.errorAt(`${path}.${i}`)}
                  />
                  <IconButton
                    icon="arrowUp"
                    label={`Move ${name} up`}
                    disabled={i === 0}
                    onClick={() => set(move(value, i, -1))}
                  />
                  <IconButton
                    icon="arrowDown"
                    label={`Move ${name} down`}
                    disabled={i === value.length - 1}
                    onClick={() => set(move(value, i, 1))}
                  />
                  <IconButton
                    icon="close"
                    label={`Remove ${name}`}
                    onClick={() => set(value.filter((_, j) => j !== i))}
                  />
                </div>
              </li>
            );
          })}
        </ol>
      )}
      <FieldError id={id} error={draft.errorAt(path)} />
      <button
        type="button"
        className="btn btn-sm min-h-11 w-fit btn-secondary"
        disabled={value.length >= 10}
        onClick={() => set([...value, ""])}
      >
        Add {item.toLowerCase()}
      </button>
    </div>
  );
}

/** One line of a list: the label is for screen readers, the list's own label is on screen. */
function LineInput({
  label,
  value,
  onChange,
  error,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  error: string | undefined;
}) {
  const id = useId();
  return (
    <div className="flex min-w-0 flex-1 flex-col gap-1">
      <label htmlFor={id} className="sr-only">
        {label}
      </label>
      <input
        {...fieldProps(id, error)}
        type="text"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className={INPUT}
      />
      <FieldError id={id} error={error} />
    </div>
  );
}

/** Most options a question can have (StaticOptionsSchema). */
const OPTIONS_MAX = 20;

function OptionsField({
  draft,
  wiring,
}: {
  draft: NodeDraft;
  wiring?: ((optionId: string) => string) | undefined;
}) {
  const id = useId();
  const list = slotOf(draft.node, "options");
  if (!Array.isArray(list)) {
    return (
      <FormSection title="Options">
        <p className="text-sm text-muted">
          The options come from the visitor&apos;s speaking check: the areas it found to work on.
        </p>
      </FormSection>
    );
  }
  const optionList = list as FunnelTemplateOption[];
  const setOptions = (next: FunnelTemplateOption[]) =>
    draft.update(withContent(draft.node, { options: next }));
  const add = () => {
    const taken = new Set(optionList.flatMap((o) => [o.id, o.value]));
    const optionId = uniqueId(taken, "option");
    setOptions([
      ...optionList,
      { id: optionId, value: optionId, label: `Option ${optionList.length + 1}` },
    ]);
  };
  return (
    <div className="flex flex-col gap-2">
      <p id={id} className="text-sm font-bold">
        Options
      </p>
      <ol aria-labelledby={id} className="flex flex-col gap-2">
        {optionList.map((option, i) => (
          <li key={option.id} className="flex items-start gap-1">
            <LineInput
              label={`Option ${i + 1}`}
              value={option.label}
              onChange={(label) =>
                setOptions(optionList.map((o, j) => (j === i ? { ...o, label } : o)))
              }
              error={
                draft.errorAt(`content.options.${i}.label`) ??
                draft.errorAt(`content.options.${i}.id`) ??
                draft.errorAt(`content.options.${i}.value`)
              }
            />
            {wiring && (
              <span
                title={wiring(option.id)}
                className="max-w-48 shrink-0 self-center truncate text-xs font-semibold text-muted"
              >
                {wiring(option.id)}
              </span>
            )}
            <IconButton
              icon="arrowUp"
              label={`Move “${option.label}” up`}
              disabled={i === 0}
              onClick={() => setOptions(move(optionList, i, -1))}
            />
            <IconButton
              icon="arrowDown"
              label={`Move “${option.label}” down`}
              disabled={i === optionList.length - 1}
              onClick={() => setOptions(move(optionList, i, 1))}
            />
            <IconButton
              icon="close"
              label={`Remove “${option.label}”`}
              disabled={optionList.length === 1}
              onClick={() => draft.update(removeOption(draft.node, option.id))}
            />
          </li>
        ))}
      </ol>
      <FieldError id={id} error={draft.errorAt("content.options")} />
      <button
        type="button"
        className="btn btn-sm min-h-11 w-fit btn-secondary"
        disabled={optionList.length >= OPTIONS_MAX}
        onClick={add}
      >
        Add option
      </button>
    </div>
  );
}

/**
 * The screen without an option, and without every mention of it: routing rules that name it
 * (a rule left naming nothing goes, and routing with it when no rule is left) and the `savesTo`
 * mapping of its value. Otherwise removing an option would leave the screen invalid.
 */
export function removeOption(node: FunnelNodeDef, optionId: string): FunnelNodeDef {
  if (!isSingleChoice(node) && !isMultiChoice(node)) return node;
  const { content } = node;
  if (!Array.isArray(content.options)) return node;
  const removed = content.options.find((o) => o.id === optionId);
  const patch: Record<string, unknown> = {
    options: content.options.filter((o) => o.id !== optionId),
  };
  if (isMultiChoice(node) && node.content.route) {
    const rules = node.content.route.rules
      .map((rule) => ({ ...rule, when: rule.when.filter((id) => id !== optionId) }))
      .filter((rule) => rule.when.length > 0);
    patch.route = rules.length > 0 ? { rules } : undefined;
  }
  const map = content.question.savesTo?.map;
  if (map && removed && Object.hasOwn(map, removed.value)) {
    const rest = Object.fromEntries(Object.entries(map).filter(([from]) => from !== removed.value));
    patch.question = {
      ...content.question,
      savesTo: { ...content.question.savesTo, map: rest },
    };
  }
  return withContent(node, patch);
}
