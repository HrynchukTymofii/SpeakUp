import {
  FUNNEL_OPTIONS,
  blockScreenTitle,
  isBlockScreen,
  type FunnelAnswerKey,
  type FunnelNodeDef,
  type FunnelOption,
} from "@speakup/shared";
import type { IconName } from "@/components/icons";

/**
 * What the graph editor calls each template (and the nodes without UI), and the line icon its canvas
 * card shows. A Record, so a new template in packages/shared can't be left without a name here.
 */
export const TEMPLATE_INFO: Record<FunnelNodeDef["template"], { name: string; icon: IconName }> = {
  single_choice: { name: "Question, one answer", icon: "question" },
  multi_choice: { name: "Question, several answers", icon: "listCheck" },
  single_choice_bottom: { name: "Question, one answer, at the bottom", icon: "question" },
  multi_choice_bottom: { name: "Question, several answers, at the bottom", icon: "listCheck" },
  slider: { name: "Slider", icon: "sliders" },
  statement: { name: "Statement", icon: "chat" },
  reflection: { name: "Reflection", icon: "sparkle" },
  video: { name: "Mini-lesson video", icon: "play" },
  loader_with_questions: { name: "Plan loader", icon: "timer" },
  loader_ring: { name: "Plan loader, ring", icon: "timer" },
  mic_permission: { name: "Microphone", icon: "mic" },
  recording: { name: "Speaking check", icon: "waves" },
  auth_gate: { name: "Sign-up", icon: "user" },
  results: { name: "Results", icon: "sparkle" },
  plan_summary: { name: "Plan summary", icon: "clipboard" },
  paywall: { name: "Paywall", icon: "card" },
  email_gate: { name: "Email gate", icon: "user" },
  profile: { name: "Profile reveal", icon: "sparkle" },
  plan_ready: { name: "Plan ready", icon: "clipboard" },
  quiz_screen: { name: "Unmuted quiz screen", icon: "phone" },
  blocks: { name: "Block screen", icon: "phone" },
  union: { name: "Union", icon: "plus" },
  router: { name: "Router", icon: "route" },
  split: { name: "A/B split", icon: "percent" },
};

/** Screens whose copy is built in: what they're called without a heading of their own. */
const FIXED_TITLES: Partial<Record<FunnelNodeDef["template"], string>> = {
  mic_permission: "Allow the microphone",
  recording: "Record the speaking check",
  auth_gate: "Create an account",
  results: "Speaking check results",
  plan_summary: "Your 4-week plan",
  paywall: "Paywall",
};

const PERSONALIZER_TITLES = {
  goalReflection: "Reflection on the goal",
  symptomReflection: "Reflection on nerves",
} as const;

/**
 * A screen's name on the canvas and in the library: its own name, its heading (a block screen's
 * first heading block), else what it does.
 */
export function nodeTitle(node: FunnelNodeDef): string {
  if (node.name) return node.name;
  if (isBlockScreen(node)) return blockScreenTitle(node.content) ?? TEMPLATE_INFO.blocks.name;
  const { content } = node;
  if ("heading" in content && typeof content.heading === "string" && content.heading.trim()) {
    return content.heading;
  }
  if ("personalizer" in content && content.personalizer) {
    return PERSONALIZER_TITLES[content.personalizer];
  }
  return FIXED_TITLES[node.template] ?? TEMPLATE_INFO[node.template].name;
}

/** The app fields (FunnelAnswers) in the editor's words. */
export const FIELD_NAMES: Record<FunnelAnswerKey, string> = {
  goal: "Goal",
  situations: "Situations",
  language: "Language",
  symptoms: "Symptoms",
  "self-rating": "Self-rating",
  time: "Daily time",
  deadline: "Deadline",
  focus: "Focus",
  "practice-now": "Practice now",
  reminders: "Reminders",
};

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

/** The app fields a screen's questions fill (`savesTo`), in order. */
export function savedFields(node: FunnelNodeDef): FunnelAnswerKey[] {
  switch (node.template) {
    case "single_choice":
    case "multi_choice":
    case "single_choice_bottom":
    case "multi_choice_bottom":
    case "slider":
      return node.content.question.savesTo ? [node.content.question.savesTo.field] : [];
    case "loader_with_questions":
    case "loader_ring":
      return node.content.questions.flatMap((q) =>
        q.question.savesTo ? [q.question.savesTo.field] : [],
      );
    default:
      return [];
  }
}
