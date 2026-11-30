/** Quiz domain types. Pure TypeScript: no React, no DOM, relative imports only (checked by scripts/check-logic.mts). */

export type ProfileKey = "QE" | "RU" | "SO" | "OP" | "L2";
export type Stage = 1 | 2 | 3 | 4;
export type Gender = "man" | "woman";
export type Goal =
  "work" | "interview" | "presentation" | "english" | "friends" | "dates" | "confidence";
export type Ctx = "work" | "interview" | "presentation" | "english";
export type EventKind =
  "interview" | "presentation" | "review" | "conversation" | "date" | "speech";

export type ScreenId =
  | "Q1"
  | "Q2"
  | "Q3"
  | "Q4"
  | "I1"
  | "Q5"
  | "I2"
  | "Q6"
  | "Q6a"
  | "I3"
  | "Q7"
  | "Q8"
  | "Q9"
  | "I4"
  | "Q10"
  | "Q11"
  | "Q12"
  | "I5"
  | "Q13"
  | "I6"
  | "Q14"
  | "Q15"
  | "Q16"
  | "I7"
  | "Q17"
  | "Q18"
  | "I8"
  | "Q19"
  | "I9"
  | "Q20"
  | "Q20a"
  | "I10"
  | "Q21"
  | "Q22"
  | "LOAD"
  | "EMAIL"
  | "CONSENT"
  | "RESULT"
  | "PLAN"
  | "I11";

export type ScreenType =
  | "tiles"
  | "age"
  | "single"
  | "multi"
  | "chips"
  | "statement"
  | "info"
  | "stat"
  | "lang"
  | "date"
  | "time"
  | "loader"
  | "email"
  | "consent"
  | "result"
  | "plan"
  | "sequence";

export interface Option {
  v: string;
  t: string;
  /** Profile points. L2 only counts for non-native speakers. */
  p?: Partial<Record<ProfileKey, number>>;
  /** Counts as one Sound Gap signal. */
  s?: 1;
  /** Exclusive ("No one says anything"). */
  x?: boolean;
  /** Object illustration name in /img/objects (no extension). */
  img?: string;
  /** Opens a bottom sheet before advancing. */
  sheet?: {
    title: string;
    body: string;
    em?: string;
    scene: string;
    alt: string;
    backdrop: "warm" | "cool";
  };
}

/** Everything the user answered. Single = string, multi = string[]. Q6a / Q20a are free values. */
export interface Answers {
  Q1?: Gender;
  Q2?: string;
  Q3?: Goal;
  Q4?: string[];
  Q5?: string;
  Q6?: string;
  Q6a?: string;
  Q7?: string;
  Q8?: string;
  Q9?: string;
  Q10?: string;
  Q11?: string;
  Q12?: string;
  Q13?: string[];
  Q14?: string;
  Q15?: string[];
  Q16?: string[];
  /** Design-only row on Q16: "I stutter or stammer". Recorded, not scored. */
  Q16_stutter?: boolean;
  Q17?: string;
  Q18?: string;
  Q19?: string;
  Q20?: string;
  /** ISO date yyyy-mm-dd */
  Q20a?: string;
  Q21?: string[];
  Q22?: string;
  L_replay?: "Often" | "Sometimes" | "Rarely";
  L_warm?: "Yes" | "No";
}

export interface ScreenDef {
  id: ScreenId;
  stage: Stage;
  type: ScreenType;
  title?: string;
  sub?: string;
  /** Static options, or options that depend on earlier answers (Q4 by goal, Q13 adds a chip for non-native speakers). */
  opts?: Option[] | ((a: Answers) => Option[]);
  /** Max picks for chips. */
  max?: number;
  /** Hidden when false. */
  show?: (a: Answers) => boolean;
}
