"use client";

import {
  isScreenNode,
  type FunnelDefinitionV2,
  type FunnelUnionInput,
  isMultiChoice,
  isSingleChoice,
} from "@speakup/shared";
import { useRef, useState } from "react";
import { Dialog } from "@/components/dialog";
import { addUnion } from "./model";
import { SelectField } from "./node-form";
import { nodeTitle } from "./templates";

/** `<node>:<rest>`: node ids never hold a colon, so the first one splits it. */
const join = (node: string, rest: string) => `${node}:${rest}`;
function split(value: string): [string, string] {
  const at = value.indexOf(":");
  return at < 0 ? [value, ""] : [value.slice(0, at), value.slice(at + 1)];
}

/** Every option a union can take: a single or multiple choice's own options, by screen. */
function unionOptions(def: FunnelDefinitionV2): { value: string; label: string }[] {
  return Object.entries(def.nodes).flatMap(([id, node]) => {
    if (!isSingleChoice(node) && !isMultiChoice(node)) return [];
    if (!Array.isArray(node.content.options)) return [];
    return node.content.options.map((option) => ({
      value: join(id, option.id),
      label: `${nodeTitle(node)}: ${option.label}`,
    }));
  });
}

/** Where a union can lead: a screen (its default decides), or one of its variations. */
function unionTargets(def: FunnelDefinitionV2): { value: string; label: string }[] {
  return Object.entries(def.nodes).flatMap(([id, node]) => {
    // A union picks a screen's variation: never a union, router or split.
    if (!isScreenNode(node)) return [];
    const title = nodeTitle(node);
    return [
      { value: id, label: title },
      ...(node.variants ?? []).map((v) => ({
        value: join(id, v.id),
        label: `${title}: variation ${v.id}`,
      })),
    ];
  });
}

/**
 * "Add union": a union needs two options from the start (the schema's minimum), so it's made
 * here, from two options and, if wanted, the screen or variation it shows. More inputs are added
 * on the board by wiring options into it.
 */
export function AddUnionDialog({
  open,
  onClose,
  definition,
  onAdd,
}: {
  open: boolean;
  onClose: () => void;
  definition: FunnelDefinitionV2;
  onAdd: (added: { def: FunnelDefinitionV2; id: string }) => void;
}) {
  const options = unionOptions(definition);
  const targets = unionTargets(definition);
  const [first, setFirst] = useState(options[0]?.value ?? "");
  const [second, setSecond] = useState(options[1]?.value ?? "");
  const [target, setTarget] = useState("");
  const [refused, setRefused] = useState(false);
  // The dialog focuses the first field when it opens: the select inside this wrapper.
  const fields = useRef<HTMLDivElement>(null);
  const [firstField] = useState(() => ({
    get current() {
      return fields.current?.querySelector("select") ?? null;
    },
  }));

  const add = () => {
    if (first === "" || second === "" || first === second) {
      setRefused(true);
      return;
    }
    const allOf: FunnelUnionInput[] = [first, second].map((value) => {
      const [node, option] = split(value);
      return { node, option };
    });
    const [node, variant] = split(target);
    const to = target === "" ? undefined : variant === "" ? { node } : { node, variant };
    onAdd(addUnion(definition, allOf, to ? { to } : {}));
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Add a union"
      description="Shows a screen or variation to visitors who picked both options. Wire more options into it on the board."
      initialFocusRef={firstField}
    >
      {options.length < 2 ? (
        <p className="text-sm text-muted">
          A union needs two options of questions with their own answers. Add a question first.
        </p>
      ) : (
        <>
          <div ref={fields} className="flex flex-col gap-3">
            <SelectField
              label="First option"
              value={first}
              options={options}
              onChange={(value) => {
                setFirst(value);
                setRefused(false);
              }}
            />
            <SelectField
              label="Second option"
              value={second}
              options={options}
              onChange={(value) => {
                setSecond(value);
                setRefused(false);
              }}
              error={refused ? "Pick two different options" : undefined}
            />
            <SelectField
              label="Then show"
              value={target}
              options={[{ value: "", label: "Not wired yet" }, ...targets]}
              onChange={setTarget}
            />
          </div>
          <button type="button" className="btn btn-primary" onClick={add}>
            Add union
          </button>
        </>
      )}
      <button type="button" className="btn btn-secondary" onClick={onClose}>
        Cancel
      </button>
    </Dialog>
  );
}
