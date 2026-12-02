/**
 * Which picture goes with which answer. The pictures are the funnel's own library (public/img/scenes and
 * public/img/objects, listed in public/img/manifest.json); art.test.ts checks every name here is a real file.
 *
 * A place has two scenes: how it went (`neg`) and how it can go (`pos`). The replay shows the first, the result
 * and the paywall the second.
 */
import { str } from "./engine.ts";
import type { Answers } from "./types.ts";

export interface ScenePair {
  neg: string;
  pos: string;
}

const MEETING: ScenePair = { neg: "meeting-neg", pos: "meeting-pos" };
const CALL: ScenePair = { neg: "call-man-neg", pos: "call-man-pos" };
const COFFEE: ScenePair = { neg: "coffee-neg", pos: "coffee-pos" };
const PHONE: ScenePair = { neg: "phone-woman-neg", pos: "phone-woman-pos" };

/** The Moment's "where were you?" */
export const WHERE_SCENE: Record<string, ScenePair> = {
  meeting: MEETING,
  presenting: { neg: "meeting-neg", pos: "presenter-man" },
  interview: CALL,
  stranger: COFFEE,
  date: COFFEE,
  friends: { neg: "coffee-neg", pos: "group-man" },
  english: PHONE,
};

/** The Gap's "where does speaking matter most?" */
export const ARENA_SCENE: Record<string, ScenePair> = {
  work: MEETING,
  study: { neg: "meeting-neg", pos: "flipchart-woman" },
  social: { neg: "coffee-neg", pos: "group-man" },
  dating: COFFEE,
  english: PHONE,
};

/** The moment ahead (shared closing question "next"): how it can go. */
export const NEXT_SCENE: Record<string, string> = {
  meeting: "meeting-pos",
  presentation: "presenter-man",
  interview: "call-man-pos",
  hard: "call-man-pos",
  date: "coffee-pos",
  social: "group-man",
};

/** The scene pair for what the visitor told us, whichever funnel asked. */
export function scenes(a: Answers): ScenePair {
  return WHERE_SCENE[str(a, "where")] ?? ARENA_SCENE[str(a, "arena")] ?? MEETING;
}

/** The picture of the moment going well: the one ahead if they named it, else the place they told us about. */
export const sceneAhead = (a: Answers): string => NEXT_SCENE[str(a, "next")] ?? scenes(a).pos;

export const scenePath = (name: string): string => `/img/scenes/${name}.webp`;
