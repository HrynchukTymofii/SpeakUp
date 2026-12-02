/** Unmuted v1 funnel (docs/unmuted-v1-funnel.md) domain types. Pure TypeScript: no React, no DOM. */

export type Section = 1 | 2 | 3 | 4;
export type Gender = "man" | "woman";

export type ScreenId =
  // Section 1 · You
  | "hero"
  | "age"
  | "situation"
  | "difficulties"
  | "science"
  | "personality"
  | "personality_fit"
  // Section 2 · How you sound
  | "q_write"
  | "q_repeat"
  | "q_fillers"
  | "agree_arguments"
  | "agree_career"
  | "agree_achieve"
  | "honest"
  | "group"
  | "talked_over"
  | "quiet"
  | "quiet_cost"
  | "quiet_never"
  // Section 3 · How others hear you
  | "native"
  | "voice_now"
  | "voice_perception"
  // Section 4 · Your plan
  | "voice_goal"
  | "great_speaker"
  | "leader_line"
  | "minutes"
  | "predict"
  | "loader"
  | "email"
  | "plan"
  | "commit"
  | "paywall";

/** How a screen renders. Questions render from their options; the rest have their own component. */
export type Kind = "single" | "multi" | "chips" | "yesno" | "screen";

export interface Option {
  v: string;
  t: string;
  /** Object illustration name in /img/objects (no extension). */
  img?: string;
  /** Larger picture (a /public path) set in the row's bottom-left corner, poking out above it; replaces `img`. */
  art?: string;
  /** Bottom sheet that reacts to this answer before moving on (spec rule 9). */
  drawer?: { title: string; body: string; img: string };
}

/** Every answer, keyed by the spec's data names (they become analytics user properties as they are). */
export interface Answers {
  gender?: Gender;
  age_range?: string;
  /** Screen 3: the last time speaking didn't go well (SITUATIONS). */
  situation?: string;
  /** Screen 4: what was hard then. */
  difficulties?: string[];
  personality?: "extrovert" | "introvert" | "both";
  q_write_vs_talk?: string;
  q_repeat?: string;
  q_fillers?: string;
  /** Screens 12a–c, 4-point agree scale: saved only, nothing downstream reads them yet. */
  agree_arguments?: string;
  agree_career?: string;
  agree_achieve?: string;
  group_style?: string;
  talked_over?: string;
  /** "yes" / "no": saved only, nothing downstream reads it yet. */
  native_speaker?: string;
  voice_now?: string[];
  quiet_count?: string;
  big_moment?: string;
  /** Quick pick on "When is it?" ("week", "2weeks"…, or "date" for the date picker). */
  moment_when?: string;
  /** ISO yyyy-mm-dd. */
  moment_date?: string;
  voice_goal?: string[];
  /** "What makes someone a great speaker?": saved only, nothing downstream reads it yet. */
  great_speaker?: string[];
  minutes_per_day?: string;
  voice_check?: "done" | "skipped";
  /** Loader questions. */
  l_replay?: string;
  l_warmup?: string;
  l_practice?: string;
}

export type AnswerKey = keyof Answers;

export interface ScreenDef {
  id: ScreenId;
  section: Section;
  kind: Kind;
  /** Where a question's answer is stored. */
  key?: AnswerKey;
  title?: string;
  /** Grey lead-in shown before the title, in the same heading and size. */
  lead?: string;
  sub?: string;
  opts?: Option[];
  /** Max picks (chips). */
  max?: number;
  /** yesno only: ask the title as a plain question instead of the "Is this you?" quote card. */
  plain?: boolean;
}

/** Things that are not answers but change the path (A/B variants). */
export interface Flags {
  /** Screen 24, the optional voice check: variant B only. */
  voiceCheck: boolean;
}

export type Archetype = "rusher" | "quiet_expert" | "over_explainer" | "mumbler" | "monotone";
