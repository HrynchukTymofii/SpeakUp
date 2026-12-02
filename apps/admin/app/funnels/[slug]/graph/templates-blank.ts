import {
  NEXT_EXIT,
  funnelQuestions,
  nodeExits,
  type FunnelDefinitionV2,
  type FunnelNodeDef,
  type FunnelTemplateId,
} from "@speakup/shared";
import { addNode, connect, uniqueId, withLayout } from "./model";

/** The screen library's Templates tab, grouped in the order a funnel usually runs. */
export const TEMPLATE_GROUPS: readonly { title: string; templates: readonly FunnelTemplateId[] }[] =
  [
    {
      title: "Questions",
      templates: [
        "single_choice",
        "multi_choice",
        "single_choice_bottom",
        "multi_choice_bottom",
        "slider",
      ],
    },
    {
      title: "Copy and lesson",
      templates: ["statement", "reflection", "video", "loader_with_questions", "loader_ring"],
    },
    { title: "Speaking check", templates: ["mic_permission", "recording", "results"] },
    {
      title: "Result, sign-up and paywall",
      templates: ["profile", "plan_ready", "email_gate", "auth_gate", "plan_summary", "paywall"],
    },
    { title: "Unmuted quiz", templates: ["quiz_screen"] },
  ];

/** What each template is for, in a line. A Record, so a new template can't be left out. */
export const TEMPLATE_PURPOSE: Record<FunnelTemplateId, string> = {
  single_choice: "Pick one answer; can route by it.",
  multi_choice: "Pick several; can route by the pick.",
  single_choice_bottom: "Pick one; the options sit at the bottom, in thumb reach.",
  multi_choice_bottom: "Pick several; options and Continue at the bottom.",
  slider: "A 1 to 5 rating.",
  statement: "A calm screen of copy.",
  reflection: "A full-colour screen that reacts to the answers.",
  video: "A short lesson video with takeaways.",
  loader_with_questions: "Builds the plan, asking yes or no on the way.",
  loader_ring: "The plan loader with a progress ring and a bar per line.",
  mic_permission: "Asks for the microphone.",
  recording: "The speaking check itself.",
  results: "The speaking check's results.",
  auth_gate: "Creates the account; needed to publish.",
  plan_summary: "The visitor's 4-week plan.",
  paywall: "Choose a plan. Ends the funnel.",
  email_gate: "Asks for the email only; the account comes after payment.",
  profile: "Reveals the speaking profile the answers point to.",
  plan_ready: "Now → Goal chart and the plan's steps.",
  quiz_screen: "A screen of the Unmuted quiz, drawn as designed (pick it in JSON).",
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
    case "single_choice_bottom":
      return { template, content: { heading: "New question", question, options } };
    case "multi_choice":
    case "multi_choice_bottom":
      return { template, content: { heading: "New question", question, options } };
    case "slider":
      return {
        template,
        content: { heading: "New question", lowLabel: "Not at all", highLabel: "Very", question },
      };
    case "statement":
      return { template, content: { heading: "New screen", body: "Write the copy here." } };
    case "reflection":
      return {
        template,
        content: {
          tone: "blue",
          art: "people",
          heading: "New reflection",
          body: "Write the copy here.",
        },
      };
    case "video":
      return { template, content: { heading: "New lesson", takeaways: [], unlockAfterSec: 20 } };
    case "loader_with_questions":
    case "loader_ring":
      return {
        template,
        content: { heading: "Building your plan", checklist: [], durationMs: 6000, questions: [] },
      };
    case "profile":
      return {
        template,
        content: {
          question,
          archetypes: [
            {
              id: "rusher",
              name: "The Rusher",
              tagline: "You have lots to say, but you say it fast.",
              habits: ["A fast voice"],
              signs: [{ answer: "voice-now", values: ["fast"] }],
            },
            {
              id: "quiet-expert",
              name: "The Quiet Expert",
              tagline: "You know your stuff, but people don't hear it.",
              habits: ["A quiet voice"],
              signs: [{ answer: "voice-now", values: ["quiet"] }],
            },
          ],
        },
      };
    case "plan_ready":
      return {
        template,
        content: {
          heading: "Your plan is ready",
          now: "voice-now",
          goal: "voice-goal",
          steps: [{ title: "Slowing down and pausing", days: "Days 1–3" }],
        },
      };
    case "quiz_screen":
      return { template, content: { screen: "Q1" } };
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
