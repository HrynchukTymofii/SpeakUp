import { z } from "zod";

/**
 * The screens of the ported Unmuted quiz (#106, apps/web/funnel/quiz), in the quiz's own order,
 * from the opener to the dated goals (I11). The paywall isn't one: it comes later (#105).
 * apps/web checks this list against the quiz's `ORDER`.
 */
export const QUIZ_SCREEN_IDS = [
  "Q1",
  "Q2",
  "Q3",
  "Q4",
  "I1",
  "Q5",
  "I2",
  "Q6",
  "Q6a",
  "I3",
  "Q7",
  "Q8",
  "Q9",
  "I4",
  "Q10",
  "Q11",
  "Q12",
  "I5",
  "Q13",
  "I6",
  "Q14",
  "Q15",
  "Q16",
  "I7",
  "Q17",
  "Q18",
  "I8",
  "Q19",
  "I9",
  "Q20",
  "Q20a",
  "I10",
  "Q21",
  "Q22",
  "LOAD",
  "EMAIL",
  "CONSENT",
  "RESULT",
  "PLAN",
  "I11",
] as const;

export const QuizScreenIdSchema = z.enum(QUIZ_SCREEN_IDS);
export type QuizScreenId = z.infer<typeof QuizScreenIdSchema>;
