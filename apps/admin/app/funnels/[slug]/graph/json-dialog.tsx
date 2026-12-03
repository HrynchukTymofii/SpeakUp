"use client";

import { FunnelDraftDefinitionV2Schema, type FunnelDefinitionV2 } from "@speakup/shared";
import { useId, useRef, useState } from "react";
import { Dialog } from "@/components/dialog";
import { issueMessage } from "./node-form";

/**
 * Checks edited JSON as a draft the API would accept: it must parse, and pass the shared draft
 * schema (the structure only, as Save checks it; the graph rules wait for Publish). Returns the
 * definition, or what's wrong, each schema error with its path ("nodes.time.content.heading:
 * Can't be empty").
 */
export function parseDraftJson(
  text: string,
): { ok: true; definition: FunnelDefinitionV2 } | { ok: false; errors: string[] } {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch (error) {
    const reason = error instanceof Error ? error.message : "it can't be read";
    return { ok: false, errors: [`This isn't valid JSON: ${reason}`] };
  }
  const parsed = FunnelDraftDefinitionV2Schema.safeParse(value);
  if (parsed.success) return { ok: true, definition: parsed.data };
  return {
    ok: false,
    errors: [
      ...new Set(
        parsed.error.issues.map((issue) => {
          const path = issue.path.map(String).join(".");
          return path ? `${path}: ${issueMessage(issue)}` : issueMessage(issue);
        }),
      ),
    ],
  };
}

/**
 * "JSON": the editor's working definition as JSON, to read or edit by hand. **Apply** checks it
 * (`parseDraftJson`) and, if it passes, replaces the editor's definition, unsaved, like any other
 * edit; otherwise the errors are listed and nothing changes. **Cancel** discards the text.
 */
export function JsonDialog({
  definition,
  onApply,
  onClose,
}: {
  definition: FunnelDefinitionV2;
  onApply: (definition: FunnelDefinitionV2) => void;
  onClose: () => void;
}) {
  const ids = useId();
  const [text, setText] = useState(() => JSON.stringify(definition, null, 2));
  const [errors, setErrors] = useState<string[]>([]);
  const field = useRef<HTMLTextAreaElement>(null);

  const apply = () => {
    const result = parseDraftJson(text);
    if (result.ok) onApply(result.definition);
    else setErrors(result.errors);
  };

  return (
    <Dialog
      open
      onClose={onClose}
      title="Funnel JSON"
      description="The draft as you're editing it. Apply checks it like Save does and puts it on the board, unsaved."
      wide
      initialFocusRef={field}
    >
      <label htmlFor={`${ids}-json`} className="text-sm font-bold">
        The draft, as JSON
      </label>
      <textarea
        ref={field}
        id={`${ids}-json`}
        value={text}
        onChange={(event) => {
          setText(event.target.value);
          setErrors([]);
        }}
        spellCheck={false}
        aria-invalid={errors.length > 0 ? true : undefined}
        aria-describedby={errors.length > 0 ? `${ids}-errors` : undefined}
        rows={20}
        className="min-h-80 w-full resize-y rounded-xl border border-line-2 bg-page p-3 font-mono text-xs leading-relaxed text-ink aria-invalid:border-danger"
      />
      {errors.length > 0 && (
        <div
          id={`${ids}-errors`}
          role="alert"
          className="flex max-h-48 flex-col gap-1 overflow-y-auto text-sm font-medium text-danger"
        >
          {errors.map((error) => (
            <p key={error} className="break-words">
              {error}
            </p>
          ))}
        </div>
      )}
      <div className="flex flex-wrap justify-end gap-3">
        <button type="button" className="btn btn-secondary" onClick={onClose}>
          Cancel
        </button>
        <button type="button" className="btn btn-primary" onClick={apply}>
          Apply
        </button>
      </div>
    </Dialog>
  );
}
