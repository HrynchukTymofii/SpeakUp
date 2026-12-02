import { BlockFunnelDefinitionSchema, type BlockFunnelDefinition } from "../core/graph";

/** Small block funnels the renderer's component tests play through. */

export const heading = (id: string, text: string) => ({ type: "heading", id, text });
export const continueButton = {
  type: "button",
  id: "go",
  label: "Continue",
  action: { type: "next" },
};

/** A screen with a heading and Continue. */
export const plain = (text: string, extra: object = {}) => ({
  template: "blocks",
  content: { blocks: [heading("title", text), continueButton] },
  ...extra,
});

/**
 * kind (single, routes by answer, leaves on the pick) ─ intro → topics ─→ done
 *                                                      └ extro → loud ─┘
 * topics: a multi choice (at most 2) with Continue.
 */
export const smallFunnel: BlockFunnelDefinition = BlockFunnelDefinitionSchema.parse({
  version: 2,
  start: "kind",
  nodes: {
    kind: {
      template: "blocks",
      content: {
        blocks: [
          heading("title", "Which one are you?"),
          {
            type: "options",
            id: "kind-pick",
            mode: "single",
            autoAdvance: true,
            routeByAnswer: true,
            question: { key: "kind" },
            options: [
              { id: "intro", value: "introvert", label: "Introvert" },
              { id: "extro", value: "extravert", label: "Extravert" },
            ],
          },
        ],
      },
    },
    topics: {
      template: "blocks",
      content: {
        blocks: [
          heading("title", "What do you want to work on?"),
          {
            type: "options",
            id: "topics-pick",
            mode: "multi",
            max: 2,
            question: { key: "topics" },
            options: [
              { id: "pace", value: "pace", label: "Pace" },
              { id: "fillers", value: "fillers", label: "Fillers" },
              { id: "volume", value: "volume", label: "Volume" },
            ],
          },
          { ...continueButton, margin: { top: "auto" } },
        ],
      },
    },
    loud: plain("Loud and proud"),
    done: {
      template: "blocks",
      content: { blocks: [heading("title", "All done, {{q:kind}}")] },
    },
  },
  edges: [
    { from: "kind", exit: "intro", to: "topics" },
    { from: "kind", exit: "extro", to: "loud" },
    { from: "topics", exit: "next", to: "done" },
    { from: "loud", exit: "next", to: "done" },
  ],
});
