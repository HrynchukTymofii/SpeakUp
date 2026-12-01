import type { FunnelDefinitionV2 } from "./funnel-graph.js";
import { QUIZ_SCREEN_IDS, type QuizScreenId } from "./funnel-quiz-screens.js";

/**
 * The ported Unmuted quiz (#106) as a builder funnel: one `quiz_screen` node per screen, in the
 * quiz's order, so it shows in the funnel list and on the board looking exactly as designed. The
 * quiz's own branching (Q6a and I3 only for non-native speakers, Q20a only with a big moment)
 * lives in its code: a screen that doesn't apply passes straight on. UI only: no paywall yet.
 */
export const UNMUTED_QUIZ_SLUG = "unmuted-quiz";
export const UNMUTED_QUIZ_NAME = "Unmuted quiz";

const NAMES: Record<QuizScreenId, string> = {
  Q1: "Opener: gender",
  Q2: "Age",
  Q3: "Goal",
  Q4: "What matters",
  I1: "Info: start",
  Q5: "What you do",
  I2: "Info: read vs heard",
  Q6: "English first language",
  Q6a: "Which language",
  I3: "Info: same mind",
  Q7: "Group talk",
  Q8: "Statement: ideas",
  Q9: "Silence",
  I4: "Info: reframe",
  Q10: "Statement",
  Q11: "Idea taken",
  Q12: "Talked over",
  I5: "Info: the room",
  Q13: "Friend's words",
  I6: "Info: own voice",
  Q14: "Recording",
  Q15: "What people told you",
  Q16: "Habits",
  I7: "Info: what people hear",
  Q17: "Words don't come",
  Q18: "Speaking feeling",
  I8: "Info: the body",
  Q19: "Times stayed quiet",
  I9: "Info: moments",
  Q20: "Big moment",
  Q20a: "When is it",
  I10: "Info: days to go",
  Q21: "How you want to sound",
  Q22: "Minutes a day",
  LOAD: "Loader",
  EMAIL: "Email",
  CONSENT: "Tips opt-in",
  RESULT: "Result",
  PLAN: "Plan",
  I11: "Dated goals",
};

const nodeId = (screen: QuizScreenId) => screen.toLowerCase();

export const UNMUTED_QUIZ_DEFINITION: FunnelDefinitionV2 = {
  version: 2,
  start: nodeId(QUIZ_SCREEN_IDS[0]),
  nodes: Object.fromEntries(
    QUIZ_SCREEN_IDS.map((screen) => [
      nodeId(screen),
      { template: "quiz_screen", name: `${screen} · ${NAMES[screen]}`, content: { screen } },
    ]),
  ),
  // Each screen leads to the next one in the quiz's order.
  edges: QUIZ_SCREEN_IDS.slice(0, -1).map((screen, i) => ({
    from: nodeId(screen),
    exit: "next",
    to: nodeId(QUIZ_SCREEN_IDS[i + 1] ?? screen),
  })),
};
