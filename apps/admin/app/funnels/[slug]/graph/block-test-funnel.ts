import { DEFAULT_FUNNEL_THEME, type FunnelDefinitionV2, type FunnelTheme } from "@speakup/shared";

/** A theme unlike the default, so tests can tell which one a block screen is drawn in. */
export const TEST_THEME: FunnelTheme = {
  ...DEFAULT_FUNNEL_THEME,
  colors: { ...DEFAULT_FUNNEL_THEME.colors, accent: "#0B6E4F" },
  font: "manrope",
};

/**
 * A small block funnel for the editor's tests, with its own theme: `hello` (a heading, a "Skip"
 * exit button and Continue, with a variation that changes the heading), then `kind`, a single
 * choice that routes by the answer, then `bye`.
 */
export function blockFunnel(): FunnelDefinitionV2 {
  return {
    version: 2,
    start: "hello",
    theme: TEST_THEME,
    nodes: {
      hello: {
        template: "blocks",
        content: {
          blocks: [
            { type: "heading", id: "title", text: "Speak up *today*" },
            {
              type: "button",
              id: "skip",
              label: "Skip it",
              action: { type: "exit", exit: "skip" },
            },
            { type: "button", id: "go", label: "Let's go", action: { type: "next" } },
          ],
        },
        variants: [
          { id: "default", default: true, content: {} },
          { id: "warm", content: { blocks: { title: { text: "Welcome back" } } } },
        ],
      },
      kind: {
        template: "blocks",
        content: {
          blocks: [
            { type: "heading", id: "ask", text: "Which one are you?" },
            {
              type: "options",
              id: "pick",
              mode: "single",
              routeByAnswer: true,
              autoAdvance: true,
              question: { key: "kind" },
              options: [
                { id: "in", value: "introvert", label: "Introvert" },
                { id: "out", value: "extrovert", label: "Extrovert" },
              ],
            },
          ],
        },
      },
      bye: {
        template: "blocks",
        name: "Goodbye",
        content: { blocks: [{ type: "heading", id: "bye", text: "See you" }] },
      },
    },
    edges: [
      { from: "hello", exit: "next", to: "kind" },
      { from: "hello", exit: "skip", to: "bye" },
      { from: "kind", exit: "in", to: "bye" },
      { from: "kind", exit: "out", to: "bye" },
    ],
  };
}
