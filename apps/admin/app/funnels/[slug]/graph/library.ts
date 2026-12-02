import {
  funnelQuestions,
  type AdminScreen,
  type FunnelDefinitionV2,
  type FunnelQuestionDef,
  type FunnelScreenNodeDef,
} from "@speakup/shared";
import { rekeyBlockQuestions, uniqueId } from "./model";
import { nodeTitle } from "./templates";

/*
 * The screen library (funnel builder phase 5, brief §3.6a): every funnel's screens, listed by the
 * API (`GET /v1/admin/screens`). Searching and filtering happen here, in the browser.
 */

/** The type a library entry is dragged as; the board accepts only this (funnel-canvas.tsx). */
export const LIBRARY_DRAG_TYPE = "application/x-speakup-screen";

/** A library screen's key: its funnel and its id there. */
export const screenKey = (screen: Pick<AdminScreen, "funnel" | "nodeId">) =>
  `${screen.funnel.slug}/${screen.nodeId}`;

/** What the library calls a screen: the API's label for it, else its title on the board. */
export const screenName = (screen: AdminScreen) => screen.label ?? nodeTitle(screen.node);

/** What the panel and the Library tab narrow the list to. */
export type ScreenFilter = { query: string; template: string; starred: boolean };

/**
 * The screens matching `filter`: the query is looked for in the screen's name (or heading) and its
 * funnel's name, ignoring case. Starred screens come first, then by name.
 */
export function filterScreens(
  screens: readonly AdminScreen[],
  filter: ScreenFilter,
): AdminScreen[] {
  const query = filter.query.trim().toLowerCase();
  const named = screens.map((screen) => ({ screen, name: screenName(screen) }));
  return named
    .filter(
      ({ screen, name }) =>
        (!filter.starred || screen.starred) &&
        (filter.template === "" || screen.node.template === filter.template) &&
        (query === "" ||
          name.toLowerCase().includes(query) ||
          screen.funnel.name.toLowerCase().includes(query) ||
          screen.funnel.slug.includes(query)),
    )
    .sort(
      (a, b) => Number(b.screen.starred) - Number(a.screen.starred) || a.name.localeCompare(b.name),
    )
    .map(({ screen }) => screen);
}

/**
 * A library screen as a new screen of `def`: the same content, variations and name, with question
 * keys this funnel doesn't ask yet (a question is asked once per funnel); where its answer is
 * saved (`savesTo`) stays. Where it was drawn, and its group, belonged to its old funnel.
 */
export function copyScreen(
  def: FunnelDefinitionV2,
  source: FunnelScreenNodeDef,
): FunnelScreenNodeDef {
  const node = structuredClone(source);
  delete node.position;
  delete node.group;
  const taken = new Set(funnelQuestions(def).map((info) => info.question.key));
  const rekey = (question: FunnelQuestionDef): FunnelQuestionDef => {
    const key = uniqueId(taken, question.key);
    taken.add(key);
    return { ...question, key };
  };
  switch (node.template) {
    case "single_choice":
    case "single_choice_bottom":
      return { ...node, content: { ...node.content, question: rekey(node.content.question) } };
    case "multi_choice":
    case "multi_choice_bottom":
      return { ...node, content: { ...node.content, question: rekey(node.content.question) } };
    case "slider":
      return { ...node, content: { ...node.content, question: rekey(node.content.question) } };
    case "loader_with_questions":
    case "loader_ring":
      return {
        ...node,
        content: {
          ...node.content,
          questions: node.content.questions.map((q) => ({ ...q, question: rekey(q.question) })),
        },
      };
    case "blocks":
      // The node is already a copy (structuredClone): rekeyed in place.
      rekeyBlockQuestions(node.content, (key) => rekey({ key }).key);
      return node;
    default:
      return node;
  }
}
