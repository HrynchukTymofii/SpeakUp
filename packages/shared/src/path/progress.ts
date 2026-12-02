/**
 * Path progress rules: the big-exercise pass rule, the unit gate and the state of every node.
 *
 * Pure functions over data the caller already has (the catalog, the seeded lessons, the user's
 * completed exercises and passed units), so the API and the web app apply the same rules. Lesson
 * order and the unit gate are a guide drawn by the UI; only the plan is enforced by the API.
 */
import type { Skill } from "../analysis.js";
import {
  PATH_UNITS,
  type BigExerciseRule,
  type PathBigLesson,
  type PathLesson,
  type PathLessonKind,
  type PathUnit,
} from "./catalog.js";

export interface SkillScore {
  skill: Skill;
  score: number;
}

/** What a finished analysis offers the pass rule; older analyses carry no subscores. */
export interface BigExerciseScores {
  overallScore: number;
  subscores?: readonly SkillScore[] | null;
}

export interface BigExerciseResult {
  passed: boolean;
  /** The number compared with the bar (0-100). */
  score: number;
  bar: number;
  /** The skill to work on before the next try; null when no skill was measured. */
  weakest: SkillScore | null;
}

function lowest(scores: readonly SkillScore[]): SkillScore | null {
  let weakest: SkillScore | null = null;
  for (const entry of scores) {
    // Strictly lower, so a tie keeps the earlier skill and the answer is stable.
    if (!weakest || entry.score < weakest.score) weakest = entry;
  }
  return weakest ? { skill: weakest.skill, score: weakest.score } : null;
}

/**
 * Did this attempt pass the unit's big exercise?
 *
 * The score is the rounded mean of the rule's skills that were measured. A skill can be missing
 * (voice on a noisy recording, every skill on an old analysis); when none of the rule's skills
 * was measured the overall score stands in, so a user is never blocked by a missing number.
 */
export function evaluateBigExercise(
  rule: BigExerciseRule,
  scores: BigExerciseScores,
): BigExerciseResult {
  const measured = scores.subscores ?? [];
  // In the rule's order, so a tie for weakest names the skill the unit lists first.
  const ruleScores = rule.skills.flatMap((skill) => {
    const found = measured.find((entry) => entry.skill === skill);
    return found ? [found] : [];
  });

  if (ruleScores.length === 0) {
    const score = scores.overallScore;
    return { passed: score >= rule.bar, score, bar: rule.bar, weakest: lowest(measured) };
  }

  const total = ruleScores.reduce((sum, entry) => sum + entry.score, 0);
  const score = Math.round(total / ruleScores.length);
  return { passed: score >= rule.bar, score, bar: rule.bar, weakest: lowest(ruleScores) };
}

/** What the Path needs to know about a seeded lesson (a big lesson is a lesson too). */
export interface PathLessonInfo {
  title: string;
  /** True when the user's plan does not include the lesson. */
  locked: boolean;
  exerciseSlugs: readonly string[];
}

/**
 * `done`: finished. `current`: the one node to do next. `locked`: not reachable yet (order or
 * unit gate). `pro`: it is the user's turn for this node, but their plan does not include it.
 */
export type PathNodeState = "done" | "current" | "locked" | "pro";

export interface PathNodeView {
  /** The lesson slug to open (for the big node, the big lesson's slug). */
  slug: string;
  title: string;
  kind: PathLessonKind | "big";
  minutes: number;
  state: PathNodeState;
  /** The unit's number, 1..8. */
  unit: number;
  /** 1-based position in the unit: 1..5 for lessons, 6 for the big node. */
  position: number;
}

export interface PathUnitView {
  /** 1..8 */
  number: number;
  name: string;
  /** "Unit n · name" */
  title: string;
  /** Unit 1, or a unit whose previous unit's big exercise is passed. */
  open: boolean;
  /** This unit's big exercise is passed. */
  passed: boolean;
  /** How many of the unit's nodes are done. */
  doneCount: number;
  /** How many nodes the unit has (five lessons and the big node). */
  total: number;
  nodes: PathNodeView[];
}

export interface PathView {
  units: PathUnitView[];
  /** The node to continue with (state `current` or `pro`); null when the Path is finished. */
  current: PathNodeView | null;
  /** False when a catalog lesson is missing from `lessons` (the seed is not deployed yet). */
  contentReady: boolean;
}

export interface PathProgressInput {
  /** Seeded lessons by slug; must hold every catalog lesson and big lesson to be `contentReady`. */
  lessons: Readonly<Record<string, PathLessonInfo>>;
  /** Slugs of the exercises the user has a completed attempt on. */
  completed: ReadonlySet<string>;
  /** Numbers of the units whose big exercise the user has passed. */
  passedUnits: ReadonlySet<number>;
}

function lessonInfo(
  lessons: Readonly<Record<string, PathLessonInfo>>,
  slug: string,
): PathLessonInfo | undefined {
  // Own keys only: a slug must never resolve to something inherited from Object.prototype.
  return Object.hasOwn(lessons, slug) ? lessons[slug] : undefined;
}

/** A node before its state is known. */
interface NodeDraft {
  node: PathLesson | PathBigLesson;
  kind: PathNodeView["kind"];
  info: PathLessonInfo | undefined;
  done: boolean;
}

function draftNodes(unit: PathUnit, input: PathProgressInput): NodeDraft[] {
  const lessonDrafts = unit.lessons.map((lesson): NodeDraft => {
    const info = lessonInfo(input.lessons, lesson.slug);
    // A lesson with no exercises has nothing to complete, so it is never done by accident.
    const done =
      info !== undefined &&
      info.exerciseSlugs.length > 0 &&
      info.exerciseSlugs.every((slug) => input.completed.has(slug));
    return { node: lesson, kind: lesson.kind, info, done };
  });
  // Recording the big exercise is not enough: it is done only once an attempt passed.
  const big: NodeDraft = {
    node: unit.big,
    kind: "big",
    info: lessonInfo(input.lessons, unit.big.slug),
    done: input.passedUnits.has(unit.number),
  };
  return [...lessonDrafts, big];
}

/**
 * The whole Path for one user: every unit, every node and its state, and the node to continue.
 *
 * Exactly one node is `current` (or `pro`): the first not-done node of the first open unit that
 * still has one. Every other not-done node is `locked`. A lesson finished out of order (a reused
 * Library lesson, say) still shows as `done`, because the work was really done.
 */
export function buildPathView(input: PathProgressInput): PathView {
  let contentReady = true;
  let current: PathNodeView | null = null;

  const units = PATH_UNITS.map((unit): PathUnitView => {
    const open = unit.number === 1 || input.passedUnits.has(unit.number - 1);
    const drafts = draftNodes(unit, input);
    if (drafts.some((draft) => draft.info === undefined)) contentReady = false;

    // Only the first unfinished open unit gets the current node.
    const currentIndex = open && !current ? drafts.findIndex((draft) => !draft.done) : -1;

    const nodes = drafts.map((draft, index): PathNodeView => {
      let state: PathNodeState = "locked";
      if (draft.done) state = "done";
      else if (index === currentIndex) state = draft.info?.locked ? "pro" : "current";
      return {
        slug: draft.node.slug,
        // Without content the screen falls back to the Library; the slug keeps the view whole.
        title: draft.info?.title ?? draft.node.slug,
        kind: draft.kind,
        minutes: draft.node.minutes,
        state,
        unit: unit.number,
        position: index + 1,
      };
    });

    current ??= nodes[currentIndex] ?? null;

    return {
      number: unit.number,
      name: unit.name,
      title: unit.title,
      open,
      passed: input.passedUnits.has(unit.number),
      doneCount: nodes.filter((node) => node.state === "done").length,
      total: nodes.length,
      nodes,
    };
  });

  return { units, current, contentReady };
}
