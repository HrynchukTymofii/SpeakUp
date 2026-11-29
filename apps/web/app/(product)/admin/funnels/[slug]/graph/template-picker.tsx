"use client";

import {
  FUNNEL_MAX_NODES,
  NEXT_EXIT,
  funnelQuestions,
  nodeExits,
  type FunnelDefinitionV2,
  type FunnelNodeDef,
  type FunnelTemplateId,
} from "@speakup/shared";
import { useId } from "react";
import { Icon } from "@/components/icons";
import type { GraphEditorProps } from "./editor-props";
import { addNode, connect, uniqueId, withLayout } from "./model";
import { TEMPLATE_INFO } from "./templates";

/** The picker's groups, in the order a funnel usually runs. */
const GROUPS: readonly { title: string; templates: readonly FunnelTemplateId[] }[] = [
  { title: "Questions", templates: ["single_choice", "multi_choice", "slider"] },
  { title: "Copy and lesson", templates: ["statement", "video", "loader_with_questions"] },
  { title: "Speaking check", templates: ["mic_permission", "recording", "results"] },
  { title: "Sign-up and paywall", templates: ["auth_gate", "plan_summary", "paywall"] },
];

/** What each template is for, in a line. A Record, so a new template can't be left out. */
const PURPOSE: Record<FunnelTemplateId, string> = {
  single_choice: "Pick one answer; can route by it.",
  multi_choice: "Pick several; can route by the pick.",
  slider: "A 1 to 5 rating.",
  statement: "A calm screen of copy.",
  video: "A short lesson video with takeaways.",
  loader_with_questions: "Builds the plan, asking yes or no on the way.",
  mic_permission: "Asks for the microphone.",
  recording: "The speaking check itself.",
  results: "The speaking check's results.",
  auth_gate: "Creates the account; needed to publish.",
  plan_summary: "The visitor's 4-week plan.",
  paywall: "Choose a plan. Ends the funnel.",
};

/**
 * A blank screen of `template`: placeholder copy that passes the template's schema, so it can be
 * saved at once, and question keys no screen of the funnel uses yet.
 */
export function blankNode(def: FunnelDefinitionV2, template: FunnelTemplateId): FunnelNodeDef {
  const keys = new Set(funnelQuestions(def).map((info) => info.question.key));
  const question = { key: uniqueId(keys, "question") };
  const options = [
    { id: "option", value: "option", label: "Option 1" },
    { id: "option-2", value: "option-2", label: "Option 2" },
  ];
  switch (template) {
    case "single_choice":
      return { template, content: { heading: "New question", question, options } };
    case "multi_choice":
      return { template, content: { heading: "New question", question, options } };
    case "slider":
      return {
        template,
        content: { heading: "New question", lowLabel: "Not at all", highLabel: "Very", question },
      };
    case "statement":
      return { template, content: { heading: "New screen", body: "Write the copy here." } };
    case "video":
      return { template, content: { heading: "New lesson", takeaways: [], unlockAfterSec: 20 } };
    case "loader_with_questions":
      return {
        template,
        content: { heading: "Building your plan", checklist: [], durationMs: 6000, questions: [] },
      };
    default:
      return { template, content: {} } as FunnelNodeDef;
  }
}

/**
 * Adds `node` after `after` (or on its own). In a chain (the screen has one exit, already
 * connected) the new screen goes in between: `after` → new → where `after` led. Otherwise the
 * model's addNode connects `after`'s first open exit, if any.
 */
export function insertAfter(
  def: FunnelDefinitionV2,
  node: FunnelNodeDef,
  after: string | null,
): { def: FunnelDefinitionV2; id: string } {
  // Placing needs positions: lay the funnel out first (the canvas draws it that way anyway).
  const placed = withLayout(def);
  const prev =
    after !== null && Object.hasOwn(placed.nodes, after) ? placed.nodes[after] : undefined;
  if (after === null || !prev) return addNode(placed, node);
  const added = addNode(placed, node, { after });
  const exits = nodeExits(prev);
  const [only] = exits;
  const old = placed.edges.find((edge) => edge.from === after && edge.exit === only);
  if (exits.length !== 1 || only === undefined || !old || !nodeExits(node).includes(NEXT_EXIT)) {
    return added;
  }
  const rewired = connect(connect(added.def, after, only, added.id), added.id, NEXT_EXIT, old.to);
  return { def: rewired, id: added.id };
}

/**
 * "New screen": a blank screen of any template, added after the selected screen and selected.
 * The searchable library of ready-made screens comes later (phase 5).
 */
export function TemplatePicker({ definition, onChange, selectedId, onSelect }: GraphEditorProps) {
  const full = Object.keys(definition.nodes).length >= FUNNEL_MAX_NODES;
  const add = (template: FunnelTemplateId) => {
    const { def, id } = insertAfter(definition, blankNode(definition, template), selectedId);
    onChange(def);
    onSelect(id);
  };
  return (
    <div className="flex flex-col gap-5">
      <p className="text-xs text-muted">
        {selectedId !== null && Object.hasOwn(definition.nodes, selectedId)
          ? "Added after the selected screen."
          : "Select a screen to add the new one after it."}
      </p>
      {full && (
        <p className="text-sm font-medium text-danger">
          A funnel has at most {FUNNEL_MAX_NODES} screens.
        </p>
      )}
      {GROUPS.map((group) => (
        <TemplateGroup key={group.title} group={group} disabled={full} onAdd={add} />
      ))}
    </div>
  );
}

function TemplateGroup({
  group,
  disabled,
  onAdd,
}: {
  group: (typeof GROUPS)[number];
  disabled: boolean;
  onAdd: (template: FunnelTemplateId) => void;
}) {
  const id = useId();
  return (
    <section aria-labelledby={id} className="flex flex-col gap-2">
      <h3 id={id} className="text-base font-bold">
        {group.title}
      </h3>
      <ul className="flex flex-col gap-2">
        {group.templates.map((template) => {
          const info = TEMPLATE_INFO[template];
          return (
            <li
              key={template}
              className="flex items-center gap-3 rounded-2xl border border-line bg-card p-3"
            >
              <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-lav text-on-pastel">
                <Icon name={info.icon} className="size-5" />
              </span>
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="text-sm font-bold">{info.name}</span>
                <span id={`${id}-${template}`} className="text-xs text-muted">
                  {PURPOSE[template]}
                </span>
              </span>
              <button
                type="button"
                aria-label={`Add “${info.name}”`}
                aria-describedby={`${id}-${template}`}
                disabled={disabled}
                onClick={() => onAdd(template)}
                className="btn btn-sm min-h-11 shrink-0 btn-secondary"
              >
                <Icon name="plus" className="size-4" /> Add
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
