/**
 * v3 funnels: a funnel is a list of steps (data), rendered by one app (V3App). Two funnels ship on it:
 * "The Moment" (moment/flow.ts) and "The Gap" (gap/flow.ts). Pure TypeScript: no React, no DOM.
 *
 * Copy is either a string or a function of the answers so far, so a later screen can say back what the
 * visitor told us earlier.
 */

export const V3_FUNNELS = ["v3-moment", "v3-gap"] as const;
export type V3Funnel = (typeof V3_FUNNELS)[number];

export type Answer = string | string[] | number;
export type Answers = Record<string, Answer | undefined>;

/** What a step can read: the answers and the first name (empty when skipped). */
export interface Ctx {
  a: Answers;
  name: string;
}
export type Text = string | ((c: Ctx) => string);

export interface Opt {
  v: string;
  t: string;
  /** Small line under the label (segments: "min"). */
  d?: string;
  /** A short sheet that reacts to this answer before moving on. */
  react?: { title: string; body: string };
}

interface Base {
  id: string;
  /** Story act (1-based): the header names it and the progress rail is split by it. */
  act: number;
  /** Hidden when this returns false; may only read answers asked earlier (engine.test checks it). */
  showIf?: (a: Answers) => boolean;
}

/** One pick, moves on at once. `hero` renders it as the funnel's opener; `segments` as a row of big cells. */
export interface SingleStep extends Base {
  kind: "single";
  key: string;
  title: Text;
  sub?: Text;
  opts: Opt[] | ((a: Answers) => Opt[]);
  look?: "hero" | "segments";
  /** Hero only: the question under the headline. */
  ask?: string;
}

/** Several picks and a Continue. `none` is the value of the option that clears the others. */
export interface MultiStep extends Base {
  kind: "multi" | "chips";
  key: string;
  title: Text;
  sub?: Text;
  opts: Opt[];
  max?: number;
  none?: string;
}

/** A sentence in the visitor's own voice, answered "that's me / sometimes / not really". */
export interface StatementStep extends Base {
  kind: "statement";
  key: string;
  quote: string;
  opts: Opt[];
}

export interface SliderStep extends Base {
  kind: "slider";
  key: string;
  title: Text;
  sub?: Text;
  min: number;
  max: number;
  start: number;
  /** The big value over the track ("12", "20+", "35%"). */
  read: (n: number) => string;
  /** One line under the value that reacts as the thumb moves. */
  note?: (n: number) => string;
  ends: [string, string];
}

/** Several yes / no cards answered one after another on the same screen. */
export interface RapidStep extends Base {
  kind: "rapid";
  title: string;
  sub?: string;
  items: { key: string; text: string }[];
}

/** Press and hold to commit to a sentence. */
export interface HoldStep extends Base {
  kind: "hold";
  title: Text;
  line: Text;
  hint: string;
  done: string;
}

/** A line of the visitor's moment read back; `mark` highlights it. */
export interface ScriptLine {
  text: string;
  mark?: boolean;
}

/** A reflection between questions. */
export interface InfoStep extends Base {
  kind: "info";
  /** dark = a full-colour beat (the peaks); light = a calm one. */
  tone: "light" | "dark";
  title: Text;
  body?: Text;
  /** Lines that land one by one above the title (the visitor's own answers). */
  lines?: (c: Ctx) => ScriptLine[];
  /** A big figure above the title ("48"). */
  figure?: (c: Ctx) => string | null;
  /** A numbered sequence under the body (a real order of steps only). */
  sequence?: [string, string][];
  /** Two of the four readings, shown as a first look (The Gap). */
  readings?: boolean;
  source?: string;
  cta?: string;
}

export interface NameStep extends Base {
  kind: "name";
  title: string;
  sub: string;
}

export interface LoaderStep extends Base {
  kind: "loader";
  title: Text;
  steps: (c: Ctx) => string[];
}

export interface EmailStep extends Base {
  kind: "email";
  title: Text;
  sub: string;
  cta: string;
}

export interface ResultStep extends Base {
  kind: "result";
}

export interface PaywallStep extends Base {
  kind: "paywall";
}

export type Step =
  | SingleStep
  | MultiStep
  | StatementStep
  | SliderStep
  | RapidStep
  | HoldStep
  | InfoStep
  | NameStep
  | LoaderStep
  | EmailStep
  | ResultStep
  | PaywallStep;

export interface FunnelDef {
  id: V3Funnel;
  /** Act names, in order (act 1 first). */
  acts: string[];
  steps: Step[];
}
