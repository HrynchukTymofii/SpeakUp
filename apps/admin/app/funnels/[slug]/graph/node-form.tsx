"use client";

import {
  FunnelDraftDefinitionV2Schema,
  FunnelNodeSchema,
  graphRuleIssues,
  type FunnelDefinitionV2,
  type FunnelNodeDef,
} from "@speakup/shared";
import { useId, useMemo, useState, type ReactNode } from "react";
import type { z } from "zod";
import { Icon } from "@/components/icons";
import type { GraphEditorProps } from "./editor-props";
import { updateNode } from "./model";

/**
 * What the editor's forms (inspector, question settings, variants) share: a draft of the selected
 * screen, checked with the same schema the API uses on every edit, and fields that show that
 * check's errors next to themselves.
 *
 * A field may be invalid for a while (a heading being retyped), so each form keeps its own draft
 * of the screen. Only a draft that passes `FunnelNodeSchema` reaches the page (`onChange`), so the
 * definition the page saves never holds a screen the API would refuse. Errors from the funnel as a
 * whole (a question key asked twice, a `savesTo` the field can't hold) are shown as well, at the
 * field they're about; they don't stop an edit, because fixing them may take edits elsewhere.
 */

/** An error's place in the screen, dotted: `content.options.0.label`. */
type Errors = ReadonlyMap<string, string>;

/** Zod's wording for a few common checks, in the editor's words. */
export function issueMessage(issue: z.core.$ZodIssue): string {
  if (issue.code === "too_small" && issue.origin === "string" && issue.minimum === 1) {
    return "Can't be empty";
  }
  if (issue.code === "too_small" && issue.origin === "array") {
    return `Add at least ${String(issue.minimum)}`;
  }
  if (issue.code === "too_big" && issue.origin === "string") {
    return `At most ${String(issue.maximum)} characters`;
  }
  if (issue.code === "invalid_format" && issue.format === "regex") {
    return issue.message.startsWith("Invalid")
      ? "Use lowercase letters, digits and -"
      : issue.message;
  }
  return issue.message;
}

function errorsOf(issues: readonly z.core.$ZodIssue[], strip = 0): Map<string, string> {
  const map = new Map<string, string>();
  for (const issue of issues) {
    const key = issue.path.slice(strip).map(String).join(".");
    if (!map.has(key)) map.set(key, issueMessage(issue));
  }
  return map;
}

export type NodeDraft = {
  id: string;
  node: FunnelNodeDef;
  /**
   * Puts `next` in the draft, and in the definition when the schema accepts it. `rewire` then
   * adjusts the new definition's edges (routing switched on keeps where the screen led). A rewire
   * given while the draft is invalid waits with the draft and runs with the first update that
   * passes, so a switch made mid-fix still rewires.
   */
  update: (next: FunnelNodeDef, rewire?: (def: FunnelDefinitionV2) => FunnelDefinitionV2) => void;
  /** The error at exactly this place (`content.heading`), if any. */
  errorAt: (path: string) => string | undefined;
  /** Errors at this place or inside it that `claimed` places don't show. */
  errorsIn: (path: string, claimed?: readonly string[]) => string[];
};

/** The selected screen's draft, or null when nothing (or a screen that's gone) is selected. */
export function useNodeDraft({
  definition,
  selectedId,
  onChange,
}: Pick<GraphEditorProps, "definition" | "selectedId" | "onChange">): NodeDraft | null {
  const node =
    selectedId !== null && Object.hasOwn(definition.nodes, selectedId)
      ? definition.nodes[selectedId]
      : undefined;
  type Rewire = (def: FunnelDefinitionV2) => FunnelDefinitionV2;
  const [draft, setDraft] = useState<{
    id: string | null;
    base: FunnelNodeDef | undefined;
    node: FunnelNodeDef | undefined;
    /** Rewires from updates the schema refused, computed from the last valid definition. */
    pending?: Rewire;
  }>({ id: selectedId, base: node, node });
  let current = draft;
  if (draft.id !== selectedId || draft.base !== node) {
    // Another screen, or this one changed from outside (or by our own last edit): start over.
    current = { id: selectedId, base: node, node };
    setDraft(current);
  }

  const own = useMemo(() => {
    const result = current.node ? FunnelNodeSchema.safeParse(current.node) : undefined;
    return result && !result.success ? errorsOf(result.error.issues) : new Map<string, string>();
  }, [current.node]);
  const graph = useMemo(() => funnelErrors(definition), [definition]);

  if (selectedId === null || !current.node) return null;
  const id = selectedId;
  const prefix = `nodes.${id}.`;
  // The draft's own errors win over the funnel's, which are from the last valid version.
  const errors: Errors = new Map([
    ...[...graph].flatMap(([key, message]): [string, string][] =>
      key.startsWith(prefix) ? [[key.slice(prefix.length), message]] : [],
    ),
    ...own,
  ]);

  return {
    id,
    node: current.node,
    update(next, rewire) {
      const { pending } = current;
      const all: Rewire | undefined =
        pending && rewire ? (def) => rewire(pending(def)) : (rewire ?? pending);
      const parsed = FunnelNodeSchema.safeParse(next);
      if (!parsed.success) {
        setDraft({ id, base: node, node: next, ...(all ? { pending: all } : {}) });
        return;
      }
      setDraft({ id, base: node, node: next });
      const updated = updateNode(definition, id, parsed.data);
      onChange(all ? all(updated) : updated);
    },
    errorAt: (path) => errors.get(path),
    errorsIn(path, claimed = []) {
      return [...errors.entries()]
        .filter(([key]) => key === path || key.startsWith(`${path}.`))
        .filter(([key]) => !claimed.some((c) => key === c || key.startsWith(`${c}.`)))
        .map(([, message]) => message);
    },
  };
}

/**
 * The funnel's own errors, by dotted path from the definition: its structure (the draft schema)
 * and the graph rules (a rule on a variant reading an answer not asked on every path, say), which
 * publishing needs.
 */
function funnelErrors(definition: FunnelDefinitionV2): Map<string, string> {
  const result = FunnelDraftDefinitionV2Schema.safeParse(definition);
  const errors = result.success ? new Map<string, string>() : errorsOf(result.error.issues);
  for (const { path, message } of graphRuleIssues(definition)) {
    const key = path.map(String).join(".");
    if (!errors.has(key)) errors.set(key, message);
  }
  return errors;
}

/**
 * A screen's content as a plain record, to set one slot. The schema checks the result before
 * it's used, so a slot can be written by name here.
 */
export function withContent(node: FunnelNodeDef, patch: Record<string, unknown>): FunnelNodeDef {
  const content: Record<string, unknown> = { ...node.content, ...patch };
  for (const [key, value] of Object.entries(patch)) if (value === undefined) delete content[key];
  return { ...node, content } as FunnelNodeDef;
}

/** A slot's value by name (undefined when the template has no such slot or it's unset). */
export function slotOf(node: FunnelNodeDef, key: string): unknown {
  return (node.content as Record<string, unknown>)[key];
}

// ---------- Fields ----------

export const INPUT =
  "min-h-11 w-full rounded-xl border border-line-2 bg-card px-3 text-sm text-ink placeholder:text-muted aria-invalid:border-danger";

/** The id of a field's error, for `aria-describedby`. */
const errorId = (id: string) => `${id}-error`;

export function FieldError({ id, error }: { id: string; error: string | undefined }) {
  if (!error) return null;
  return (
    <p id={errorId(id)} className="text-sm font-medium text-danger">
      {error}
    </p>
  );
}

/** Props an input gets so its label, error and invalid state are announced together. */
export function fieldProps(id: string, error: string | undefined) {
  return {
    id,
    "aria-invalid": error ? true : undefined,
    "aria-describedby": error ? errorId(id) : undefined,
  } as const;
}

export function TextField({
  label,
  value,
  onChange,
  error,
  multiline = false,
  placeholder,
  hint,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  error?: string | undefined;
  multiline?: boolean;
  placeholder?: string;
  hint?: string;
}) {
  const id = useId();
  const common = {
    ...fieldProps(id, error),
    value,
    placeholder,
    onChange: (e: { target: { value: string } }) => onChange(e.target.value),
  };
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-sm font-bold">
        {label}
      </label>
      {hint && <p className="text-xs text-muted">{hint}</p>}
      {multiline ? (
        <textarea {...common} rows={3} className={`${INPUT} py-2.5`} />
      ) : (
        <input {...common} type="text" className={INPUT} />
      )}
      <FieldError id={id} error={error} />
    </div>
  );
}

export function NumberField({
  label,
  value,
  onChange,
  error,
  min,
  max,
}: {
  label: string;
  value: number;
  onChange: (value: number) => void;
  error?: string | undefined;
  min: number;
  max: number;
}) {
  const id = useId();
  // An empty box is kept as typed (not 0), so the admin can retype the number.
  const [text, setText] = useState(String(value));
  const shown = Number(text) === value ? text : String(value);
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-sm font-bold">
        {label}
      </label>
      <input
        {...fieldProps(id, error)}
        type="number"
        inputMode="numeric"
        min={min}
        max={max}
        value={text === "" ? "" : shown}
        onChange={(e) => {
          setText(e.target.value);
          if (e.target.value !== "") onChange(Number(e.target.value));
        }}
        className={`${INPUT} w-32`}
      />
      <FieldError id={id} error={text === "" ? "Can't be empty" : error} />
    </div>
  );
}

export function SelectField<V extends string>({
  label,
  value,
  options,
  onChange,
  error,
}: {
  label: string;
  value: V;
  options: readonly { value: V; label: string }[];
  onChange: (value: V) => void;
  error?: string | undefined;
}) {
  const id = useId();
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-sm font-bold">
        {label}
      </label>
      <select
        {...fieldProps(id, error)}
        value={value}
        onChange={(e) => {
          const picked = options.find((o) => o.value === e.target.value);
          if (picked) onChange(picked.value);
        }}
        className={INPUT}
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

/** A small round button with a line icon (move, remove); `label` is what it's announced as. */
export function IconButton({
  icon,
  label,
  onClick,
  disabled = false,
}: {
  icon: "arrowUp" | "arrowDown" | "close" | "plus";
  label: string;
  onClick: () => void;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={onClick}
      className="flex size-11 shrink-0 items-center justify-center rounded-full text-ink hover:bg-card-2 disabled:opacity-35"
    >
      <Icon name={icon} className="size-4" />
    </button>
  );
}

/** A titled part of a form. */
export function FormSection({ title, children }: { title: string; children: ReactNode }) {
  const id = useId();
  return (
    <section aria-labelledby={id} className="flex flex-col gap-4">
      <h3 id={id} className="text-base font-bold">
        {title}
      </h3>
      {children}
    </section>
  );
}

/** Errors no field shows (a rule across slots), as one alert under the form. */
export function OtherErrors({ errors }: { errors: readonly string[] }) {
  if (errors.length === 0) return null;
  return (
    <div role="alert" className="flex flex-col gap-1 text-sm font-medium text-danger">
      {[...new Set(errors)].map((message) => (
        <p key={message}>{message}</p>
      ))}
    </div>
  );
}

/** Moves the item at `from` by `by` places (−1 up, +1 down). */
export function move<T>(list: readonly T[], from: number, by: -1 | 1): T[] {
  const to = from + by;
  if (to < 0 || to >= list.length) return [...list];
  const next = [...list];
  const [item] = next.splice(from, 1);
  if (item !== undefined) next.splice(to, 0, item);
  return next;
}
