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
  /** A picture for the answer (an object from public/img/objects, by name); used by the `cards` look. */
  pic?: string;
}

/** A picture on a screen. Every kind is drawn by screens/Visuals.tsx. */
export type Art =
  /** An illustration from public/img/scenes, by name. */
  | { kind: "scene"; name: string }
  /** An object from public/img/objects, by name. */
  | { kind: "object"; name: string }
  /** A silent looping clip (a /public path). */
  | { kind: "video"; src: string }
  /** A year as twelve columns of dots: `perMonth` dots in each. */
  | { kind: "year"; perMonth: number }
  /** The practice loop as the app shows it: a take, its waveform, what you get back. */
  | { kind: "demo" }
  /** Two waveforms: the voice in your head and the one in the room. */
  | { kind: "voices"; labels: [string, string] };

/** The colour of a reflection: the page's own (light) or one of the three full-colour tones. */
export type Tone = "light" | "navy" | "cobalt" | "stage";

interface Base {
  id: string;
  /** Story act (1-based): the header names it and the progress rail is split by it. */
  act: number;
  /** Hidden when this returns false; may only read answers asked earlier (engine.test checks it). */
  showIf?: (a: Answers) => boolean;
}

/**
 * One pick, moves on at once. `hero` renders it as the funnel's opener; `segments` as a row of big cells; `cards`
 * as a grid of picture cards (each option's `pic`).
 */
export interface SingleStep extends Base {
  kind: "single";
  key: string;
  title: Text;
  sub?: Text;
  opts: Opt[] | ((a: Answers) => Opt[]);
  look?: "hero" | "segments" | "cards";
  /** Hero only: the question under the headline. */
  ask?: string;
  /** Hero only: the picture between the headline and the question. */
  art?: Art;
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

/** A line of the visitor's moment read back; `mark` highlights it. `label` names it on a timeline. */
export interface ScriptLine {
  text: string;
  mark?: boolean;
  label?: string;
}

/** A reflection between questions. */
export interface InfoStep extends Base {
  kind: "info";
  tone: Tone;
  /** A peak of the story: the visitor's own answers read back. Two peaks never sit next to each other. */
  peak?: boolean;
  title: Text;
  body?: Text;
  /** The picture at the top. */
  art?: (c: Ctx) => Art | null;
  /** Lines that land one by one above the title (the visitor's own answers). */
  lines?: (c: Ctx) => ScriptLine[];
  /** How the lines are set: captions under a picture (default) or a labelled timeline. */
  linesAs?: "captions" | "timeline";
  /** A big figure above the title ("48"). */
  figure?: (c: Ctx) => string | null;
  /** A numbered sequence under the body (a real order of steps only), a few words each. */
  sequence?: string[];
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
