"use client";

import {
  FunnelNodeSchema,
  ROUTER_RULES_MAX,
  ROUTER_RULES_MIN,
  SPLIT_BRANCHES_MAX,
  SPLIT_BRANCHES_MIN,
  isRouterNode,
  isSplitNode,
  type FunnelAnswerKey,
  type FunnelNodeDef,
  type FunnelRouterNodeDef,
  type FunnelSplitNodeDef,
} from "@speakup/shared";
import { useId, useRef, useState } from "react";
import { Dialog } from "@/components/dialog";
import type { GraphEditorProps } from "./editor-props";
import { uniqueId, updateNode } from "./model";
import {
  FormSection,
  IconButton,
  NumberField,
  OtherErrors,
  SelectField,
  TextField,
  issueMessage,
  move,
} from "./node-form";
import {
  OP_LABELS,
  RULE_FIELDS,
  addBranch,
  condition,
  conditionValues,
  editableRule,
  evenWeights,
  opsFor,
  ruleOf,
  valuesFor,
  type Condition,
  type ConditionOp,
  type EditableRule,
} from "./routing";

type RouterRule = FunnelRouterNodeDef["content"]["rules"][number];

/**
 * A router or an A/B split opened from the board. A router: its rules in order, each a name for
 * the board and conditions on app fields (all or any must hold); visitors leave through the first
 * rule that holds, else through Else. A split: its branches, each a name and the share of
 * visitors it gets, adding up to 100%. Like the screen pop-up, every valid edit reaches the page
 * at once; one that isn't valid stays in the form with its reason. **Done** closes.
 */
export function RoutingDialog({
  definition,
  onChange,
  nodeId,
  onClose,
}: Pick<GraphEditorProps, "definition" | "onChange"> & { nodeId: string; onClose: () => void }) {
  const node = Object.hasOwn(definition.nodes, nodeId) ? definition.nodes[nodeId] : undefined;
  // The form's own copy: an edit the schema refuses stays here, with its reason.
  const [draft, setDraft] = useState<FunnelNodeDef | undefined>(node);
  const [errors, setErrors] = useState<string[]>([]);
  const form = useRef<HTMLDivElement>(null);
  const [firstField] = useState(() => ({
    get current() {
      return form.current?.querySelector<HTMLElement>("input, select") ?? null;
    },
  }));
  if (!node || !draft) return null;

  const apply = (next: FunnelNodeDef) => {
    setDraft(next);
    const parsed = FunnelNodeSchema.safeParse(next);
    if (!parsed.success) {
      setErrors(parsed.error.issues.map(issueMessage));
      return;
    }
    setErrors([]);
    onChange(updateNode(definition, nodeId, parsed.data));
  };

  return (
    <Dialog
      open
      onClose={onClose}
      title={isSplitNode(draft) ? "A/B split" : "Router"}
      description={
        isSplitNode(draft)
          ? "Each visitor is sent down one branch, by these shares, when their visit starts, and stays on it. New shares apply to new visitors."
          : "Visitors go on through the first rule their answers match. Everyone else leaves through Else."
      }
      initialFocusRef={firstField}
    >
      <div ref={form} className="flex max-h-[60vh] flex-col gap-6 overflow-y-auto pr-1">
        {isRouterNode(draft) && <RouterForm router={draft} onChange={apply} />}
        {isSplitNode(draft) && <SplitForm split={draft} onChange={apply} />}
        <OtherErrors errors={errors} />
      </div>
      <button type="button" className="btn btn-primary" onClick={onClose}>
        Done
      </button>
    </Dialog>
  );
}

type SplitBranch = FunnelSplitNodeDef["content"]["branches"][number];

function SplitForm({
  split,
  onChange,
}: {
  split: FunnelSplitNodeDef;
  onChange: (next: FunnelSplitNodeDef) => void;
}) {
  const { branches } = split.content;
  const setBranches = (next: SplitBranch[]) => onChange({ ...split, content: { branches: next } });
  const setBranch = (i: number, patch: Partial<SplitBranch>) =>
    setBranches(branches.map((b, j) => (j === i ? { ...b, ...patch } : b)));
  const total = branches.reduce((sum, b) => sum + b.weight, 0);
  return (
    <FormSection title="Branches">
      <ol className="flex flex-col gap-4">
        {branches.map((branch, i) => (
          <li key={branch.id}>
            <fieldset
              aria-label={`Branch ${i + 1}`}
              className="flex flex-col gap-3 rounded-2xl border border-line p-3"
            >
              <div className="flex items-center gap-1">
                <h4 className="flex-1 text-sm font-bold">Branch {i + 1}</h4>
                <IconButton
                  icon="close"
                  label={`Remove branch ${i + 1}`}
                  disabled={branches.length <= SPLIT_BRANCHES_MIN}
                  onClick={() => setBranches(branches.filter((_, j) => j !== i))}
                />
              </div>
              <TextField
                label={`Branch ${i + 1} name`}
                value={branch.label}
                onChange={(label) => setBranch(i, { label })}
              />
              <NumberField
                label={`Branch ${i + 1} share of visitors (%)`}
                value={branch.weight}
                min={0}
                max={100}
                onChange={(weight) => setBranch(i, { weight })}
              />
            </fieldset>
          </li>
        ))}
      </ol>
      <div className="flex flex-wrap gap-2">
        {branches.length < SPLIT_BRANCHES_MAX && (
          <button
            type="button"
            className="btn btn-sm min-h-11 btn-secondary w-fit"
            onClick={() => setBranches(addBranch(branches))}
          >
            Add branch
          </button>
        )}
        <button
          type="button"
          className="btn btn-sm min-h-11 btn-secondary w-fit"
          onClick={() => setBranches(evenWeights(branches))}
        >
          Split evenly
        </button>
      </div>
      <p className={`text-sm font-medium ${total === 100 ? "text-muted" : "text-danger"}`}>
        Total: {total}% {total === 100 ? "" : "(must add up to 100%)"}
      </p>
    </FormSection>
  );
}

function RouterForm({
  router,
  onChange,
}: {
  router: FunnelRouterNodeDef;
  onChange: (next: FunnelRouterNodeDef) => void;
}) {
  const { rules } = router.content;
  const setRules = (next: RouterRule[]) => onChange({ ...router, content: { rules: next } });
  const setRule = (i: number, rule: RouterRule) =>
    setRules(rules.map((r, j) => (j === i ? rule : r)));
  return (
    <FormSection title="Rules, in order">
      <ol className="flex flex-col gap-4">
        {rules.map((rule, i) => (
          <li key={rule.id}>
            <RuleFields
              index={i}
              count={rules.length}
              rule={rule}
              onChange={(next) => setRule(i, next)}
              onMove={(by) => setRules(move(rules, i, by))}
              onRemove={() => setRules(rules.filter((_, j) => j !== i))}
            />
          </li>
        ))}
      </ol>
      {rules.length < ROUTER_RULES_MAX && (
        <button
          type="button"
          className="btn btn-sm min-h-11 btn-secondary w-fit"
          onClick={() =>
            setRules([
              ...rules,
              {
                id: uniqueId(new Set(rules.map((r) => r.id)), `rule-${rules.length + 1}`),
                when: { answer: "goal", op: "answered" },
              },
            ])
          }
        >
          Add rule
        </button>
      )}
      <p className="text-sm text-muted">Everyone else leaves through Else.</p>
    </FormSection>
  );
}

function RuleFields({
  index,
  count,
  rule,
  onChange,
  onMove,
  onRemove,
}: {
  index: number;
  count: number;
  rule: RouterRule;
  onChange: (rule: RouterRule) => void;
  onMove: (by: -1 | 1) => void;
  onRemove: () => void;
}) {
  const legend = useId();
  const editable = editableRule(rule.when);
  const setLabel = (label: string) => {
    const { label: _old, ...rest } = rule;
    void _old;
    onChange(label === "" ? rest : { ...rest, label });
  };
  const setEditable = (next: EditableRule) => onChange({ ...rule, when: ruleOf(next) });
  return (
    <fieldset
      aria-labelledby={legend}
      className="flex flex-col gap-3 rounded-2xl border border-line p-3"
    >
      <div className="flex items-center gap-1">
        <h4 id={legend} className="flex-1 text-sm font-bold">
          Rule {index + 1}
        </h4>
        <IconButton
          icon="arrowUp"
          label={`Move rule ${index + 1} up`}
          disabled={index === 0}
          onClick={() => onMove(-1)}
        />
        <IconButton
          icon="arrowDown"
          label={`Move rule ${index + 1} down`}
          disabled={index === count - 1}
          onClick={() => onMove(1)}
        />
        <IconButton
          icon="close"
          label={`Remove rule ${index + 1}`}
          disabled={count <= ROUTER_RULES_MIN}
          onClick={onRemove}
        />
      </div>
      <TextField
        label="Name on the board"
        hint="Optional. Without one, the board shows the conditions."
        value={rule.label ?? ""}
        onChange={setLabel}
      />
      {editable ? (
        <ConditionsFields rule={editable} onChange={setEditable} />
      ) : (
        <p className="text-sm text-muted">
          This rule is nested deeper than the form shows. Edit it in the funnel’s JSON.
        </p>
      )}
    </fieldset>
  );
}

function ConditionsFields({
  rule,
  onChange,
}: {
  rule: EditableRule;
  onChange: (rule: EditableRule) => void;
}) {
  const { match, conditions } = rule;
  const setCondition = (i: number, c: Condition) =>
    onChange({ match, conditions: conditions.map((old, j) => (j === i ? c : old)) });
  return (
    <div className="flex flex-col gap-3">
      {conditions.length > 1 && (
        <SelectField
          label="Visitors match"
          value={match}
          options={[
            { value: "all", label: "All of these" },
            { value: "any", label: "Any of these" },
          ]}
          onChange={(next) => onChange({ match: next, conditions })}
        />
      )}
      <ul className="flex flex-col gap-3">
        {conditions.map((c, i) => (
          <li key={i} className="flex flex-col gap-2 rounded-xl bg-card-2 p-3">
            <ConditionFields
              number={i + 1}
              condition={c}
              onChange={(next) => setCondition(i, next)}
              onRemove={
                conditions.length > 1
                  ? () => onChange({ match, conditions: conditions.filter((_, j) => j !== i) })
                  : undefined
              }
            />
          </li>
        ))}
      </ul>
      <button
        type="button"
        className="btn btn-sm min-h-11 btn-secondary w-fit"
        onClick={() =>
          onChange({ match, conditions: [...conditions, condition("goal", "answered")] })
        }
      >
        Add condition
      </button>
    </div>
  );
}

function ConditionFields({
  number,
  condition: c,
  onChange,
  onRemove,
}: {
  number: number;
  condition: Condition;
  onChange: (c: Condition) => void;
  onRemove: (() => void) | undefined;
}) {
  const values = conditionValues(c);
  const options = valuesFor(c.answer);
  return (
    <>
      <div className="flex items-end gap-2">
        <div className="min-w-0 flex-1">
          <SelectField
            label={`Condition ${number}: answer`}
            value={c.answer}
            options={RULE_FIELDS}
            onChange={(field: FunnelAnswerKey) => onChange(condition(field, c.op))}
          />
        </div>
        {onRemove && (
          <IconButton icon="close" label={`Remove condition ${number}`} onClick={onRemove} />
        )}
      </div>
      <SelectField
        label={`Condition ${number}: test`}
        value={c.op}
        options={opsFor(c.answer).map((op) => ({ value: op, label: OP_LABELS[op] }))}
        onChange={(op: ConditionOp) => onChange(condition(c.answer, op, values))}
      />
      {c.op === "in" ? (
        <fieldset className="flex flex-col gap-1">
          <legend className="text-sm font-bold">Condition {number}: values</legend>
          {options.map((option) => {
            const checked = values.includes(option.value);
            return (
              <label key={option.value} className="flex min-h-11 items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  className="size-4 accent-ink"
                  checked={checked}
                  // One value stays picked: "is one of" nothing would never hold.
                  disabled={checked && values.length === 1}
                  onChange={() =>
                    onChange(
                      condition(
                        c.answer,
                        "in",
                        checked
                          ? values.filter((v) => v !== option.value)
                          : [...values, option.value],
                      ),
                    )
                  }
                />
                {option.label}
              </label>
            );
          })}
        </fieldset>
      ) : (
        values.length > 0 && (
          <SelectField
            label={`Condition ${number}: value`}
            value={values[0] ?? ""}
            options={options}
            onChange={(value) => onChange(condition(c.answer, c.op, [value]))}
          />
        )
      )}
    </>
  );
}
