"use client";

import {
  ELSE_EXIT,
  FUNNEL_OPTIONS,
  FunnelAnswerKeySchema,
  MultiAnswerKeySchema,
  NEXT_EXIT,
  funnelQuestions,
  isAllowedAnswerValue,
  type FunnelAnswerKey,
  type FunnelDefinitionV2,
  type FunnelNodeOf,
  type FunnelOption,
  type FunnelQuestionDef,
} from "@speakup/shared";
import { useId } from "react";
import type { GraphEditorProps } from "./editor-props";
import { connect, uniqueId } from "./model";
import {
  FieldError,
  FormSection,
  IconButton,
  INPUT,
  NumberField,
  OtherErrors,
  SelectField,
  TextField,
  move,
  useNodeDraft,
  withContent,
  type NodeDraft,
} from "./node-form";
import { FIELD_NAMES } from "./templates";

/** What a question's answer is: one value, several, or the slider's number. */
type Kind = "single" | "multi" | "number";

const MULTI_FIELDS: readonly FunnelAnswerKey[] = MultiAnswerKeySchema.options;
export const kindOfField = (field: FunnelAnswerKey): Kind =>
  MULTI_FIELDS.includes(field) ? "multi" : field === "self-rating" ? "number" : "single";

/** The values each app field holds (FunnelAnswers), with their labels; the slider's is a number. */
export const FIELD_VALUES: Record<FunnelAnswerKey, readonly FunnelOption[]> = {
  goal: FUNNEL_OPTIONS.goal,
  situations: FUNNEL_OPTIONS.situations,
  language: FUNNEL_OPTIONS.language,
  symptoms: FUNNEL_OPTIONS.symptoms,
  "self-rating": [],
  time: FUNNEL_OPTIONS.time,
  deadline: FUNNEL_OPTIONS.deadline,
  focus: FUNNEL_OPTIONS.focus,
  "practice-now": FUNNEL_OPTIONS.yesNo,
  reminders: FUNNEL_OPTIONS.yesNo,
};

/**
 * The selected screen's questions: each one's key and the app field its answer fills (with the
 * option → value table), and how the screen routes. A single choice routes by answer or not; a
 * multiple choice continues after the pick, or routes by rules on what was picked.
 */
export function QuestionSettings({ definition, onChange, selectedId }: GraphEditorProps) {
  const draft = useNodeDraft({ definition, selectedId, onChange });
  if (!draft) {
    return <p className="text-sm text-muted">Select a screen on the canvas to edit it.</p>;
  }
  const { node } = draft;
  let body;
  switch (node.template) {
    case "single_choice":
      body = <SingleChoice node={node} draft={draft} definition={definition} />;
      break;
    case "multi_choice":
      body = <MultiChoice node={node} draft={draft} definition={definition} />;
      break;
    case "slider":
      body = (
        <QuestionFields
          question={node.content.question}
          kind="number"
          options={[]}
          path="content.question"
          draft={draft}
          set={(question) => draft.update(withContent(node, { question }))}
        />
      );
      break;
    case "loader_with_questions":
      body = <LoaderQuestions node={node} draft={draft} definition={definition} />;
      break;
    default:
      return <p className="text-sm text-muted">This screen asks no question.</p>;
  }
  return (
    <div key={draft.id} className="flex flex-col gap-5">
      {body}
      <OtherErrors
        errors={draft.errorsIn("content", [
          "content.question",
          "content.questions",
          "content.route",
          "content.routeByAnswer",
          // The content slots are the inspector's.
          ...Object.keys(node.content)
            .filter((key) => !["question", "questions", "route", "routeByAnswer"].includes(key))
            .map((key) => `content.${key}`),
        ])}
      />
    </div>
  );
}

/** Where exit `exit` of screen `from` leads now, if anywhere. */
const targetOf = (def: FunnelDefinitionV2, from: string, exit: string) =>
  def.edges.find((edge) => edge.from === from && edge.exit === exit)?.to;

/** New exits lead where `to` says, so switching routing on or off doesn't cut the funnel. */
const leadTo =
  (from: string, exits: readonly string[], to: string | undefined) => (def: FunnelDefinitionV2) =>
    to === undefined ? def : exits.reduce((d, exit) => connect(d, from, exit, to), def);

type ScreenProps<T extends "single_choice" | "multi_choice" | "loader_with_questions"> = {
  node: FunnelNodeOf<T>;
  draft: NodeDraft;
  definition: FunnelDefinitionV2;
};

function SingleChoice({ node, draft, definition }: ScreenProps<"single_choice">) {
  const id = useId();
  const { content } = node;
  const fromProvider = !Array.isArray(content.options);
  const options = Array.isArray(content.options) ? content.options : FUNNEL_OPTIONS.focus;
  const routes = content.routeByAnswer === true;
  const toggle = () => {
    if (routes) {
      const first = Array.isArray(content.options) ? content.options[0]?.id : undefined;
      const to = first === undefined ? undefined : targetOf(definition, draft.id, first);
      draft.update(
        withContent(node, { routeByAnswer: undefined }),
        leadTo(draft.id, [NEXT_EXIT], to),
      );
    } else {
      const to = targetOf(definition, draft.id, NEXT_EXIT);
      const exits = options.map((option) => ("id" in option ? option.id : option.value));
      draft.update(withContent(node, { routeByAnswer: true }), leadTo(draft.id, exits, to));
    }
  };
  return (
    <>
      <QuestionFields
        question={content.question}
        kind="single"
        options={options}
        path="content.question"
        draft={draft}
        set={(question) => draft.update(withContent(node, { question }))}
      />
      <FormSection title="Routing">
        <div className="flex items-start gap-3">
          <input
            id={id}
            type="checkbox"
            checked={routes}
            disabled={fromProvider}
            onChange={toggle}
            aria-describedby={`${id}-hint`}
            className="mt-0.5 size-5 shrink-0 accent-ink"
          />
          <div className="flex flex-col gap-0.5">
            <label htmlFor={id} className="text-sm font-bold">
              Route by answer
            </label>
            <p id={`${id}-hint`} className="text-xs text-muted">
              {fromProvider
                ? "Options from the speaking check can't route: they change per visitor."
                : "Each option gets its own exit on the canvas, so each answer can lead somewhere else."}
            </p>
          </div>
        </div>
        <FieldError id={id} error={draft.errorAt("content.routeByAnswer")} />
      </FormSection>
    </>
  );
}

function MultiChoice({ node, draft, definition }: ScreenProps<"multi_choice">) {
  const name = useId();
  const { content } = node;
  const rules = content.route?.rules ?? [];
  const setRules = (next: typeof rules) =>
    draft.update(withContent(node, { route: { rules: next } }));

  const toContinue = () =>
    draft.update(
      withContent(node, { route: undefined }),
      leadTo(draft.id, [NEXT_EXIT], targetOf(definition, draft.id, ELSE_EXIT)),
    );
  const toRoutes = () => {
    const first = content.options[0]?.id;
    if (first === undefined) return;
    draft.update(
      withContent(node, { route: { rules: [{ exit: "route", when: [first] }] } }),
      leadTo(draft.id, [ELSE_EXIT], targetOf(definition, draft.id, NEXT_EXIT)),
    );
  };
  const addRule = () => {
    const taken = new Set([NEXT_EXIT, ELSE_EXIT, ...rules.map((rule) => rule.exit)]);
    const named = new Set(rules.flatMap((rule) => rule.when));
    const first = content.options.find((option) => !named.has(option.id)) ?? content.options[0];
    if (!first) return;
    setRules([...rules, { exit: uniqueId(taken, "route"), when: [first.id] }]);
  };

  return (
    <>
      <QuestionFields
        question={content.question}
        kind="multi"
        options={content.options}
        path="content.question"
        draft={draft}
        set={(question) => draft.update(withContent(node, { question }))}
      />
      <FormSection title="Routing">
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-1 text-sm font-bold">After the pick</legend>
          {(
            [
              ["continue", "Pick, then Continue", "One exit, whatever was picked.", toContinue],
              [
                "route",
                "Route by the pick",
                "Rules send visitors their own way by what they picked.",
                toRoutes,
              ],
            ] as const
          ).map(([value, label, hint, choose]) => (
            <div key={value} className="flex min-h-11 items-start gap-3">
              <input
                id={`${name}-${value}`}
                type="radio"
                name={name}
                checked={(value === "route") === (content.route !== undefined)}
                onChange={choose}
                aria-describedby={`${name}-${value}-hint`}
                className="mt-0.5 size-5 shrink-0 accent-ink"
              />
              <div className="flex flex-col gap-0.5">
                <label htmlFor={`${name}-${value}`} className="text-sm font-bold">
                  {label}
                </label>
                <p id={`${name}-${value}-hint`} className="text-xs text-muted">
                  {hint}
                </p>
              </div>
            </div>
          ))}
        </fieldset>
        {content.route && (
          <div className="flex flex-col gap-3">
            <p className="text-xs text-muted">
              The first rule naming any picked option decides the exit; a pick no rule names leaves
              by Else.
            </p>
            {rules.map((rule, i) => (
              <fieldset
                key={rule.exit}
                className="flex flex-col gap-2 rounded-2xl border border-line p-3"
              >
                {/* A legend must be the fieldset's first child to name it; the row repeats it. */}
                <legend className="sr-only">Rule {i + 1}</legend>
                <div className="flex items-center gap-1">
                  <p aria-hidden className="flex-1 text-sm font-bold">
                    Rule {i + 1}
                  </p>
                  <IconButton
                    icon="arrowUp"
                    label={`Move rule ${i + 1} up`}
                    disabled={i === 0}
                    onClick={() => setRules(move(rules, i, -1))}
                  />
                  <IconButton
                    icon="arrowDown"
                    label={`Move rule ${i + 1} down`}
                    disabled={i === rules.length - 1}
                    onClick={() => setRules(move(rules, i, 1))}
                  />
                  <IconButton
                    icon="close"
                    label={`Remove rule ${i + 1}`}
                    disabled={rules.length === 1}
                    onClick={() => setRules(rules.filter((_, j) => j !== i))}
                  />
                </div>
                <p className="text-xs text-muted">Its own exit, when any of these is picked:</p>
                {content.options.map((option) => (
                  <label key={option.id} className="flex min-h-11 items-center gap-3 text-sm">
                    <input
                      type="checkbox"
                      checked={rule.when.includes(option.id)}
                      onChange={(e) => {
                        const when = e.target.checked
                          ? content.options
                              .map((o) => o.id)
                              .filter((id) => id === option.id || rule.when.includes(id))
                          : rule.when.filter((id) => id !== option.id);
                        setRules(rules.map((r, j) => (j === i ? { ...r, when } : r)));
                      }}
                      className="size-5 shrink-0 accent-ink"
                    />
                    {option.label}
                  </label>
                ))}
                {draft.errorsIn(`content.route.rules.${i}`).length > 0 && (
                  <p className="text-sm font-medium text-danger">
                    {draft.errorAt(`content.route.rules.${i}.when`)
                      ? "Pick at least one option"
                      : draft.errorsIn(`content.route.rules.${i}`)[0]}
                  </p>
                )}
              </fieldset>
            ))}
            <button
              type="button"
              className="btn btn-sm min-h-11 w-fit btn-secondary"
              disabled={rules.length >= 20}
              onClick={addRule}
            >
              Add rule
            </button>
          </div>
        )}
      </FormSection>
    </>
  );
}

/** Most questions one loader asks (LoaderContentSchema). */
const LOADER_QUESTIONS_MAX = 5;

function LoaderQuestions({ node, draft, definition }: ScreenProps<"loader_with_questions">) {
  const { questions } = node.content;
  const setQuestions = (next: typeof questions) =>
    draft.update(withContent(node, { questions: next }));
  const add = () => {
    const keys = new Set(funnelQuestions(definition).map((info) => info.question.key));
    setQuestions([
      ...questions,
      { atPct: 50, heading: "One more question?", question: { key: uniqueId(keys, "question") } },
    ]);
  };
  return (
    <FormSection title="Questions while it loads">
      <p className="text-xs text-muted">
        The loader pauses at each point and asks a yes or no question.
      </p>
      {questions.map((q, i) => {
        const path = `content.questions.${i}`;
        const set = (patch: Partial<(typeof questions)[number]>) =>
          setQuestions(questions.map((item, j) => (j === i ? { ...item, ...patch } : item)));
        return (
          <fieldset key={i} className="flex flex-col gap-4 rounded-2xl border border-line p-3">
            <legend className="sr-only">Question {i + 1}</legend>
            <div className="flex items-center gap-1">
              <p aria-hidden className="flex-1 text-sm font-bold">
                Question {i + 1}
              </p>
              <IconButton
                icon="close"
                label={`Remove question ${i + 1}`}
                onClick={() => setQuestions(questions.filter((_, j) => j !== i))}
              />
            </div>
            <TextField
              label="Asks"
              value={q.heading}
              onChange={(heading) => set({ heading })}
              error={draft.errorAt(`${path}.heading`)}
            />
            <NumberField
              label="Asks at (% loaded)"
              value={q.atPct}
              min={1}
              max={99}
              onChange={(atPct) => set({ atPct })}
              error={draft.errorAt(`${path}.atPct`)}
            />
            <QuestionFields
              question={q.question}
              kind="single"
              options={FUNNEL_OPTIONS.yesNo}
              path={`${path}.question`}
              draft={draft}
              set={(question) => set({ question })}
            />
          </fieldset>
        );
      })}
      <button
        type="button"
        className="btn btn-sm min-h-11 w-fit btn-secondary"
        disabled={questions.length >= LOADER_QUESTIONS_MAX}
        onClick={add}
      >
        Add question
      </button>
    </FormSection>
  );
}

/**
 * One question's key and where its answer goes. `options` are what the visitor can answer (their
 * `value` is what's stored); the table says what each is saved as in the app field, if anything.
 */
function QuestionFields({
  question,
  kind,
  options,
  path,
  draft,
  set,
}: {
  question: FunnelQuestionDef;
  kind: Kind;
  options: readonly FunnelOption[];
  path: string;
  draft: NodeDraft;
  set: (question: FunnelQuestionDef) => void;
}) {
  const tableId = useId();
  const savesTo = question.savesTo;
  const fields = FunnelAnswerKeySchema.options.filter((field) => kindOfField(field) === kind);
  const values = options.map((option) => option.value);

  /** What each option is saved as now: the map's word, else the value itself if the field has it. */
  const savedAs = (field: FunnelAnswerKey, map: Record<string, string> | undefined) =>
    Object.fromEntries(
      values.flatMap((value): [string, string][] => {
        const to = map ? map[value] : isAllowedAnswerValue(field, value) ? value : undefined;
        return to === undefined ? [] : [[value, to]];
      }),
    );
  /** No map when every option is saved as itself: the schema reads that as the identity. */
  const withMap = (field: FunnelAnswerKey, saved: Record<string, string>): FunnelQuestionDef => {
    const identity = values.every((value) => saved[value] === value);
    return {
      ...question,
      savesTo: identity || kind === "number" ? { field } : { field, map: saved },
    };
  };

  const pickField = (field: FunnelAnswerKey | "") => {
    if (field === "") {
      const { savesTo: _dropped, ...rest } = question;
      void _dropped;
      set(rest);
    } else {
      set(withMap(field, savedAs(field, undefined)));
    }
  };

  return (
    <FormSection title="Question">
      <TextField
        label="Question key"
        hint="Names this answer in the funnel: lowercase letters, digits and -."
        value={question.key}
        onChange={(key) => set({ ...question, key })}
        error={draft.errorAt(`${path}.key`)}
      />
      <SelectField
        label="Saves to"
        value={savesTo?.field ?? ""}
        options={[
          { value: "" as const, label: "Nothing (funnel only)" },
          ...fields.map((field) => ({ value: field, label: FIELD_NAMES[field] })),
        ]}
        onChange={pickField}
        error={draft.errorAt(`${path}.savesTo.field`) ?? draft.errorAt(`${path}.savesTo`)}
      />
      {savesTo && kind !== "number" && (
        <table className="w-full text-sm">
          <caption id={tableId} className="mb-2 text-left text-sm font-bold">
            Saved as
          </caption>
          <thead className="sr-only">
            <tr>
              <th scope="col">Option</th>
              <th scope="col">Saved as</th>
            </tr>
          </thead>
          <tbody>
            {options.map((option) => {
              const saved = savedAs(savesTo.field, savesTo.map);
              const error = draft.errorAt(`${path}.savesTo.map.${option.value}`);
              const selectId = `${tableId}-${option.value}`;
              return (
                <tr key={option.value} className="align-top">
                  <th scope="row" className="py-1.5 pr-3 text-left font-medium break-words">
                    {option.label}
                  </th>
                  <td className="py-1.5">
                    <select
                      id={selectId}
                      aria-label={`“${option.label}” saves`}
                      aria-invalid={error ? true : undefined}
                      aria-describedby={error ? `${selectId}-error` : undefined}
                      value={saved[option.value] ?? ""}
                      onChange={(e) => {
                        const next = { ...saved };
                        if (e.target.value === "") delete next[option.value];
                        else next[option.value] = e.target.value;
                        set(withMap(savesTo.field, next));
                      }}
                      className={INPUT}
                    >
                      <option value="">Not saved</option>
                      {FIELD_VALUES[savesTo.field].map((value) => (
                        <option key={value.value} value={value.value}>
                          {value.label}
                        </option>
                      ))}
                    </select>
                    <FieldError id={selectId} error={error} />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
    </FormSection>
  );
}
