import type { FunnelDefinitionV2 } from "@speakup/shared";

/**
 * A small funnel for the editor's form tests: one screen of each kind they edit.
 * `goal` asks one answer and saves it to the app's goal; `where` asks several and routes by the
 * pick; `intro` is a statement with a variant for visitors whose goal is pitching; `plan` is a
 * loader that asks a yes/no question on the way.
 */
export function testFunnel(): FunnelDefinitionV2 {
  return {
    version: 2,
    start: "goal",
    nodes: {
      goal: {
        template: "single_choice",
        content: {
          heading: "What's your goal?",
          question: { key: "goal", savesTo: { field: "goal" } },
          options: [
            { id: "pitching", value: "pitching", label: "Pitching" },
            { id: "meetings", value: "meetings", label: "Meetings" },
          ],
        },
      },
      where: {
        template: "multi_choice",
        content: {
          heading: "Where is it hard?",
          question: { key: "where" },
          options: [
            { id: "calls", value: "calls", label: "Calls" },
            { id: "talks", value: "talks", label: "Talks" },
            { id: "chats", value: "chats", label: "Chats" },
          ],
          route: { rules: [{ exit: "route", when: ["calls", "talks"] }] },
        },
      },
      intro: {
        template: "statement",
        content: { heading: "Let's start", body: "A short check first." },
        variants: [
          {
            id: "pitch",
            when: { answer: "goal", op: "equals", value: "pitching" },
            content: { heading: "Pitch time" },
          },
        ],
      },
      lesson: {
        template: "video",
        content: { heading: "Slow down", takeaways: ["Breathe"], unlockAfterSec: 20 },
      },
      plan: {
        template: "loader_with_questions",
        content: {
          heading: "Building your plan",
          checklist: [],
          durationMs: 6000,
          questions: [{ atPct: 40, heading: "Practise now?", question: { key: "now" } }],
        },
      },
      paywall: { template: "paywall", content: {} },
    },
    edges: [
      { from: "goal", exit: "next", to: "where" },
      { from: "where", exit: "route", to: "intro" },
      { from: "where", exit: "else", to: "intro" },
      { from: "intro", exit: "next", to: "lesson" },
      { from: "lesson", exit: "next", to: "plan" },
      { from: "plan", exit: "next", to: "paywall" },
    ],
  };
}
