import {
  FunnelAnswerKeySchema,
  MultiAnswerKeySchema,
  type FunnelAnswerKey,
  type FunnelRouterNodeDef,
  type FunnelRule,
  type FunnelSplitNodeDef,
} from "@speakup/shared";
import { FIELD_NAMES, FIELD_VALUES } from "./templates";

/**
 * The router editor's model (funnel builder phase 7): a router's rules are `FunnelRule`s, edited
 * as a list of conditions on app fields that must all (or any) hold. Rules nested deeper (a `not`,
 * a group inside a group) are kept as they are and edited as JSON.
 */

/** One comparison on one app field. */
export type Condition = Extract<FunnelRule, { answer: string }>;
export type ConditionOp = Condition["op"];

/** A rule as the form edits it. */
export type EditableRule = { match: "all" | "any"; conditions: Condition[] };

const isCondition = (rule: FunnelRule): rule is Condition => "answer" in rule;

/** The rule as conditions, or null when it's nested deeper than the form shows. */
export function editableRule(rule: FunnelRule): EditableRule | null {
  if (isCondition(rule)) return { match: "all", conditions: [rule] };
  if ("all" in rule && rule.all.every(isCondition)) return { match: "all", conditions: rule.all };
  if ("any" in rule && rule.any.every(isCondition)) return { match: "any", conditions: rule.any };
  return null;
}

/** The form's conditions as a rule: one condition on its own, more in an `all` or `any`. */
export function ruleOf({ match, conditions }: EditableRule): FunnelRule {
  const [only] = conditions;
  if (conditions.length === 1 && only) return only;
  return match === "all" ? { all: conditions } : { any: conditions };
}

const isMulti = (field: FunnelAnswerKey) =>
  (MultiAnswerKeySchema.options as readonly string[]).includes(field);

/** The app fields a rule can read, in the editor's words. */
export const RULE_FIELDS = FunnelAnswerKeySchema.options.map((field) => ({
  value: field,
  label: FIELD_NAMES[field],
}));

export const OP_LABELS: Record<ConditionOp, string> = {
  equals: "is",
  notEquals: "is not",
  in: "is one of",
  includes: "includes",
  answered: "is answered",
  notAnswered: "isn't answered",
};

/** What a field can be compared with: a list holds values, any other field is one value. */
export function opsFor(field: FunnelAnswerKey): ConditionOp[] {
  return isMulti(field)
    ? ["includes", "answered", "notAnswered"]
    : ["equals", "notEquals", "in", "answered", "notAnswered"];
}

/** The values a field holds, as the form's options; the self-rating is 1 to 5. */
export function valuesFor(field: FunnelAnswerKey): { value: string; label: string }[] {
  if (field === "self-rating") {
    return [1, 2, 3, 4, 5].map((n) => ({ value: String(n), label: String(n) }));
  }
  return FIELD_VALUES[field].map(({ value, label }) => ({ value, label }));
}

/** A picked value as the rule stores it: the self-rating is a number. */
const stored = (field: FunnelAnswerKey, value: string): string | number =>
  field === "self-rating" ? Number(value) : value;

/**
 * A condition on `field` with operator `op` (the field's first operator when it can't take that
 * one), comparing with `values` where it needs any (its first value when none is given).
 */
export function condition(
  field: FunnelAnswerKey,
  op: ConditionOp,
  values: readonly string[] = [],
): Condition {
  const ops = opsFor(field);
  const use = ops.includes(op) ? op : (ops[0] ?? "answered");
  const first = values[0] ?? valuesFor(field)[0]?.value ?? "";
  switch (use) {
    case "answered":
    case "notAnswered":
      return { answer: field, op: use };
    case "includes":
      // A list field (opsFor): its keys are MultiAnswerKey.
      return { answer: field, op: use, value: first } as Condition;
    case "in":
      return {
        answer: field,
        op: use,
        values: (values.length > 0 ? values : [first]).map((v) => stored(field, v)),
      } as Condition;
    default:
      return { answer: field, op: use, value: stored(field, first) } as Condition;
  }
}

/** The values a condition compares with, as the form's strings. */
export function conditionValues(c: Condition): string[] {
  if ("values" in c) return c.values.map(String);
  if ("value" in c) return [String(c.value)];
  return [];
}

const valueLabel = (field: FunnelAnswerKey, value: string) =>
  valuesFor(field).find((v) => v.value === value)?.label ?? value;

/** "Goal is Pitching": a condition in words. */
export function describeCondition(c: Condition): string {
  const values = conditionValues(c).map((v) => valueLabel(c.answer, v));
  const list = values.length > 1 ? values.join(" or ") : (values[0] ?? "");
  return `${FIELD_NAMES[c.answer]} ${OP_LABELS[c.op]}${list ? ` ${list}` : ""}`;
}

/** A rule in words, for a rule without a label of its own: "Goal is Pitching and Time is 5 min". */
export function describeRule(rule: FunnelRule): string {
  const editable = editableRule(rule);
  if (!editable) return "Custom rule";
  return editable.conditions
    .map(describeCondition)
    .join(editable.match === "all" ? " and " : " or ");
}

/** A new router: one rule ("Goal is answered"), the admin edits it right away. */
export function blankRouter(): FunnelRouterNodeDef {
  return {
    template: "router",
    content: { rules: [{ id: "rule-1", when: { answer: "goal", op: "answered" } }] },
  };
}

/** A new A/B split: two branches, half the visitors each. */
export function blankSplit(): FunnelSplitNodeDef {
  return {
    template: "split",
    content: {
      branches: [
        { id: "a", label: "A", weight: 50 },
        { id: "b", label: "B", weight: 50 },
      ],
    },
  };
}

type Branch = FunnelSplitNodeDef["content"]["branches"][number];

/**
 * The branches with one more, named by the next letter and getting no visitors yet, so the shares
 * still add up until the admin moves some to it.
 */
export function addBranch(branches: readonly Branch[]): Branch[] {
  const ids = new Set(branches.map((b) => b.id));
  const letter = "abcdefghij".split("").find((l) => !ids.has(l)) ?? "branch";
  const id = ids.has(letter) ? `${letter}-${branches.length + 1}` : letter;
  return [...branches, { id, label: letter.toUpperCase(), weight: 0 }];
}

/** The same branches with the visitors shared out evenly; what doesn't divide goes to the first. */
export function evenWeights(branches: readonly Branch[]): Branch[] {
  const each = Math.floor(100 / branches.length);
  const rest = 100 - each * branches.length;
  return branches.map((b, i) => ({ ...b, weight: each + (i === 0 ? rest : 0) }));
}
