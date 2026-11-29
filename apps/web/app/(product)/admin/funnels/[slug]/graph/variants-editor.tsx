"use client";

import type {
  FunnelAnswerKey,
  FunnelDefinitionV2,
  FunnelNodeDef,
  FunnelRule,
} from "@speakup/shared";
import { useId } from "react";
import type { GraphEditorProps } from "./editor-props";
import { uniqueId } from "./model";
import {
  IconButton,
  OtherErrors,
  SelectField,
  TextField,
  slotOf,
  useNodeDraft,
  type NodeDraft,
} from "./node-form";
import { FIELD_VALUES, kindOfField } from "./question-settings";
import { SLOTS, SlotField, type Slot } from "./screen-inspector";
import { FIELD_NAMES, savedFields } from "./templates";

type Variant = NonNullable<FunnelNodeDef["variants"]>[number];

/** Most variants one screen has (the node schema's limit). */
const VARIANTS_MAX = 10;

/**
 * The selected screen's content variants: other copy for visitors whose earlier answers match a
 * rule. Each variant has an id (it's in analytics), a rule built from the app fields earlier
 * screens save, and the slots it changes; the first variant whose rule matches is shown.
 *
 * `previewVariant` / `onPreviewVariant`: which variant the page's preview shows (null: the
 * screen's own content). Leave them out and there's no preview switch.
 */
export function VariantsEditor({
  definition,
  onChange,
  selectedId,
  previewVariant = null,
  onPreviewVariant,
}: GraphEditorProps & {
  previewVariant?: string | null;
  onPreviewVariant?: (id: string | null) => void;
}) {
  const draft = useNodeDraft({ definition, selectedId, onChange });
  if (!draft) {
    return <p className="text-sm text-muted">Select a screen on the canvas to edit it.</p>;
  }
  const { node } = draft;
  const slots = SLOTS[node.template].filter((slot) => slot.variant);
  if (slots.length === 0) {
    return <p className="text-sm text-muted">This screen has no copy a variant could change.</p>;
  }
  const variants: Variant[] = node.variants ?? [];
  const fields = earlierFields(definition, draft.id);
  const setVariants = (next: Variant[]) => {
    // No variants left: the screen has none, rather than an empty list (the schema wants ≥ 1).
    const { variants: _old, ...rest } = node;
    void _old;
    draft.update((next.length > 0 ? { ...rest, variants: next } : rest) as FunnelNodeDef);
  };

  const add = () => {
    const field = fields[0];
    if (field === undefined) return;
    // Starts as a copy of the first slot that has copy, so it's valid from the start.
    const slot = slots.find((s) => slotOf(node, s.key) !== undefined) ?? slots[0];
    if (!slot) return;
    const id = uniqueId(new Set(variants.map((v) => v.id)), "variant");
    setVariants([
      ...variants,
      {
        id,
        when: { answer: field, op: "answered" },
        content: { [slot.key]: slotOf(node, slot.key) ?? startValue(slot) },
      } as Variant,
    ]);
  };

  return (
    <div key={draft.id} className="flex flex-col gap-5">
      <p className="text-xs text-muted">
        Visitors whose answers match a variant&apos;s rule see its copy instead; the first that
        matches wins.
      </p>
      {variants.map((variant, i) => (
        <VariantFields
          key={i}
          n={i + 1}
          variant={variant}
          slots={slots}
          fields={fields}
          draft={draft}
          set={(next) => setVariants(variants.map((v, j) => (j === i ? next : v)))}
          remove={() => {
            if (previewVariant === variant.id) onPreviewVariant?.(null);
            setVariants(variants.filter((_, j) => j !== i));
          }}
          previewing={previewVariant === variant.id}
          onPreview={
            onPreviewVariant &&
            (() => onPreviewVariant(previewVariant === variant.id ? null : variant.id))
          }
        />
      ))}
      {fields.length === 0 && (
        <p className="text-sm text-muted">
          A variant needs an earlier question that saves its answer to an app field.
        </p>
      )}
      <button
        type="button"
        className="btn btn-sm min-h-11 w-fit btn-secondary"
        disabled={fields.length === 0 || variants.length >= VARIANTS_MAX}
        onClick={add}
      >
        Add variant
      </button>
      <OtherErrors
        errors={draft.errorsIn(
          "variants",
          variants.map((_, i) => `variants.${i}`),
        )}
      />
    </div>
  );
}

/**
 * The app fields saved by screens that lead to this one, in definition order. A rule may only
 * read those; whether every path saves them is the funnel check's to say (shown at the rule).
 */
function earlierFields(def: FunnelDefinitionV2, id: string): FunnelAnswerKey[] {
  const before = new Set<string>();
  const stack = [id];
  for (let at = stack.pop(); at !== undefined; at = stack.pop()) {
    for (const edge of def.edges) {
      if (edge.to === at && !before.has(edge.from)) {
        before.add(edge.from);
        stack.push(edge.from);
      }
    }
  }
  before.delete(id);
  const fields = Object.entries(def.nodes)
    .filter(([key]) => before.has(key))
    .flatMap(([, node]) => savedFields(node));
  return [...new Set(fields)];
}

/** What a slot switched on in a variant starts as when the screen has no copy there itself. */
function startValue(slot: Slot): unknown {
  switch (slot.kind) {
    case "mascot":
      return "happy";
    case "lines":
      return [];
    case "image":
      return { src: "", alt: "" };
    default:
      return "";
  }
}

const slotName = (slot: Slot): string => {
  switch (slot.kind) {
    case "text":
    case "longText":
      return slot.label.replace(/ \(optional\)$/, "").toLowerCase();
    case "lines":
      return slot.label.toLowerCase();
    case "mascot":
      return "mascot";
    case "image":
      return "image";
    case "button":
      return "button label";
    default:
      return slot.key;
  }
};

function VariantFields({
  n,
  variant,
  slots,
  fields,
  draft,
  set,
  remove,
  previewing,
  onPreview,
}: {
  n: number;
  variant: Variant;
  slots: Slot[];
  fields: FunnelAnswerKey[];
  draft: NodeDraft;
  set: (variant: Variant) => void;
  remove: () => void;
  previewing: boolean;
  onPreview: (() => void) | undefined;
}) {
  const path = `variants.${n - 1}`;
  const content = variant.content as Record<string, unknown>;
  const setSlot = (key: string, value: unknown) => {
    const next: Record<string, unknown> = { ...content, [key]: value };
    if (value === undefined) delete next[key];
    set({ ...variant, content: next } as Variant);
  };
  return (
    <fieldset className="flex flex-col gap-4 rounded-2xl border border-line p-3">
      {/* A legend must be the fieldset's first child to name it; the row repeats it. */}
      <legend className="sr-only">Variant {n}</legend>
      <div className="flex items-center gap-2">
        <p aria-hidden className="flex-1 text-sm font-bold">
          Variant {n}
        </p>
        {onPreview && (
          <button
            type="button"
            aria-pressed={previewing}
            aria-label={`Preview variant ${n}`}
            onClick={onPreview}
            className={`btn btn-sm min-h-11 ${previewing ? "btn-primary" : "btn-secondary"}`}
          >
            Preview
          </button>
        )}
        <IconButton icon="close" label={`Remove variant ${n}`} onClick={remove} />
      </div>
      <TextField
        label="Variant id"
        hint="Shown in analytics: lowercase letters, digits and -."
        value={variant.id}
        onChange={(id) => set({ ...variant, id })}
        error={draft.errorAt(`${path}.id`)}
      />
      {variant.when && (
        <RuleFields
          rule={variant.when}
          fields={fields}
          error={draft.errorsIn(`${path}.when`)[0]}
          set={(when) => set({ ...variant, when })}
        />
      )}
      <div className="flex flex-col gap-3">
        <p className="text-sm font-bold">Changes</p>
        {slots.map((slot) => {
          const on = Object.hasOwn(content, slot.key);
          return (
            <div key={slot.key} className="flex flex-col gap-3">
              <Toggle
                label={`Change ${slotName(slot)}`}
                checked={on}
                onChange={(checked) =>
                  setSlot(
                    slot.key,
                    checked ? (slotOf(draft.node, slot.key) ?? startValue(slot)) : undefined,
                  )
                }
              />
              {on && (
                <SlotField
                  slot={slot.kind === "text" ? { ...slot, optional: false } : slot}
                  draft={draft}
                  value={content[slot.key]}
                  set={(value) => setSlot(slot.key, value ?? startValue(slot))}
                  path={`${path}.content.${slot.key}`}
                />
              )}
            </div>
          );
        })}
        {draft.errorAt(`${path}.content`) && (
          <p className="text-sm font-medium text-danger">{draft.errorAt(`${path}.content`)}</p>
        )}
      </div>
    </fieldset>
  );
}

function Toggle({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  const id = useId();
  return (
    <div className="flex min-h-11 items-center gap-3">
      <input
        id={id}
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="size-5 shrink-0 accent-ink"
      />
      <label htmlFor={id} className="text-sm">
        {label}
      </label>
    </div>
  );
}

// ---------- Rules ----------

/** One comparison the rule builder can show: a field, how it's compared, and with what. */
type Op = "equals" | "notEquals" | "includes" | "answered" | "notAnswered";
type Condition = { answer: FunnelAnswerKey; op: Op; value?: string | number };

const OP_NAMES: Record<Op, string> = {
  equals: "is",
  notEquals: "is not",
  includes: "includes",
  answered: "is answered",
  notAnswered: "isn't answered",
};
const opsFor = (field: FunnelAnswerKey): Op[] =>
  kindOfField(field) === "multi"
    ? ["includes", "answered", "notAnswered"]
    : ["equals", "notEquals", "answered", "notAnswered"];

/** A field's values as the rule compares them: the self-rating is a number from 1 to 5. */
const valuesOf = (field: FunnelAnswerKey): { value: string; label: string }[] =>
  field === "self-rating"
    ? [1, 2, 3, 4, 5].map((n) => ({ value: String(n), label: String(n) }))
    : [...FIELD_VALUES[field]];
const ruleValue = (field: FunnelAnswerKey, value: string): string | number =>
  field === "self-rating" ? Number(value) : value;

/**
 * The rule as a list of conditions that must all hold, or null when it's more than the builder
 * draws (any / not / in, nesting): those were written by hand and are kept as they are.
 */
function conditionsOf(rule: FunnelRule): Condition[] | null {
  const one = (r: FunnelRule): Condition | null => {
    if (!("answer" in r) || r.op === "in") return null;
    return "value" in r
      ? { answer: r.answer, op: r.op, value: r.value }
      : { answer: r.answer, op: r.op };
  };
  if ("all" in rule) {
    const list = rule.all.map(one);
    return list.every((c): c is Condition => c !== null) ? list : null;
  }
  const single = one(rule);
  return single ? [single] : null;
}

/** The conditions as a rule: one comparison alone, several under `all`. The schema checks it. */
function ruleOf(conditions: readonly Condition[]): FunnelRule {
  const rules = conditions.map(
    ({ answer, op, value }) =>
      (op === "answered" || op === "notAnswered"
        ? { answer, op }
        : { answer, op, value }) as FunnelRule,
  );
  const [first] = rules;
  return rules.length === 1 && first ? first : { all: rules };
}

/** A condition on `field` with its first comparison and first value. */
function startCondition(field: FunnelAnswerKey): Condition {
  const op = opsFor(field)[0] ?? "answered";
  const first = valuesOf(field)[0];
  return { answer: field, op, value: first ? ruleValue(field, first.value) : undefined };
}

function RuleFields({
  rule,
  fields,
  error,
  set,
}: {
  rule: FunnelRule;
  fields: FunnelAnswerKey[];
  error: string | undefined;
  set: (rule: FunnelRule) => void;
}) {
  const conditions = conditionsOf(rule);
  if (!conditions) {
    return (
      <div className="flex flex-col gap-2">
        <p className="text-sm font-bold">Shown when</p>
        <p className="text-sm text-muted">
          This rule was written by hand; it&apos;s kept as it is.
        </p>
        {fields[0] !== undefined && (
          <button
            type="button"
            className="btn btn-sm min-h-11 w-fit btn-secondary"
            onClick={() => set(ruleOf([startCondition(fields[0] as FunnelAnswerKey)]))}
          >
            Replace with a simple rule
          </button>
        )}
        {error && <p className="text-sm font-medium text-danger">{error}</p>}
      </div>
    );
  }
  // A rule may name a field no earlier screen saves (yet): keep it in the list so it shows.
  const offered = [...new Set([...fields, ...conditions.map((c) => c.answer)])];
  const setCondition = (i: number, next: Condition) =>
    set(ruleOf(conditions.map((c, j) => (j === i ? next : c))));
  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm font-bold">
        Shown when{conditions.length > 1 ? " all of these hold" : ""}
      </p>
      {conditions.map((condition, i) => {
        const needsValue = condition.op !== "answered" && condition.op !== "notAnswered";
        return (
          <div
            key={i}
            role="group"
            aria-label={`Condition ${i + 1}`}
            className="flex flex-col gap-2 rounded-xl bg-card-2 p-3"
          >
            <div className="flex items-end gap-1">
              <div className="min-w-0 flex-1">
                <SelectField
                  label="Answer"
                  value={condition.answer}
                  options={offered.map((field) => ({ value: field, label: FIELD_NAMES[field] }))}
                  onChange={(field) => setCondition(i, startCondition(field))}
                />
              </div>
              {conditions.length > 1 && (
                <IconButton
                  icon="close"
                  label={`Remove condition ${i + 1}`}
                  onClick={() => set(ruleOf(conditions.filter((_, j) => j !== i)))}
                />
              )}
            </div>
            <SelectField
              label="Comparison"
              value={condition.op}
              options={opsFor(condition.answer).map((op) => ({ value: op, label: OP_NAMES[op] }))}
              onChange={(op) => {
                const keep = condition.value !== undefined;
                setCondition(
                  i,
                  op === "answered" || op === "notAnswered"
                    ? { answer: condition.answer, op }
                    : keep
                      ? { ...condition, op }
                      : { ...startCondition(condition.answer), op },
                );
              }}
            />
            {needsValue && (
              <SelectField
                label="Value"
                value={String(condition.value ?? "")}
                options={valuesOf(condition.answer)}
                onChange={(value) =>
                  setCondition(i, { ...condition, value: ruleValue(condition.answer, value) })
                }
              />
            )}
          </div>
        );
      })}
      {error && <p className="text-sm font-medium text-danger">{error}</p>}
      <button
        type="button"
        className="btn btn-sm min-h-11 w-fit btn-secondary"
        disabled={fields.length === 0 || conditions.length >= 20}
        onClick={() => {
          const field = fields[0];
          if (field !== undefined) set(ruleOf([...conditions, startCondition(field)]));
        }}
      >
        Add condition
      </button>
    </div>
  );
}
