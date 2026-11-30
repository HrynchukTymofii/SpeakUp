import { ORDER } from "@/funnel/quiz/content/quiz";
import { addDays, iso, today } from "./quiz/logic";
import type { Answers, ScreenId } from "./quiz/types";
import { getState, update } from "./store";

/** The answers behind the design screenshots: woman, interview in 17 days, Quiet Expert. Used by the debug panel and tests. */
export function sampleAnswers(now = new Date()): Answers {
  return {
    Q1: "woman",
    Q2: "35",
    Q3: "interview",
    Q4: ["m0", "m1"],
    Q5: "job",
    Q6: "yes",
    Q7: "listen",
    Q8: "me",
    Q9: "wait",
    Q10: "me",
    Q11: "more",
    Q12: "stop",
    Q13: ["quiet", "soft"],
    Q14: "hated",
    Q15: ["speakup"],
    Q16: ["sorry", "fillers", "rehearse"],
    Q17: "some",
    Q18: "very",
    Q19: "mid",
    Q20: "interview",
    Q20a: iso(addDays(today(now), 17)),
    Q21: ["calm", "clear"],
    Q22: "10",
    L_replay: "Sometimes",
    L_warm: "Yes",
  };
}

/** Path to a screen with these answers (the loader is never kept in history). */
export function pathTo(id: ScreenId, a: Answers): ScreenId[] {
  return ORDER.slice(0, ORDER.indexOf(id)).filter(
    (x) =>
      x !== "LOAD" &&
      ((x !== "Q6a" && x !== "I3") || a.Q6 === "no") &&
      (x !== "Q20a" || (!!a.Q20 && a.Q20 !== "none")),
  );
}

/** Debug panel: open any screen with the sample answers filled in (keeps answers already given). */
export function jumpTo(id: ScreenId) {
  const a = { ...sampleAnswers(), ...getState().answers };
  const past = ORDER.indexOf(id) > ORDER.indexOf("EMAIL");
  update((s) => ({
    ...s,
    answers: a,
    hist: pathTo(id, a),
    cur: id,
    email: s.email ?? (past ? "alex.morgan@gmail.com" : null),
  }));
}
