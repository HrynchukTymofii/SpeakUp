/**
 * Unmuted v2's option emojis: on these screens v2 shows an emoji where v1 shows a picture (an object from
 * /img/objects, or the extrovert / introvert / ambivert art) (owner's call, after the RiseGuide and VocalImage
 * funnels). Native emoji, so each platform draws its own set. Screens not listed keep v1's look in v2 too: yes / no
 * answers keep their check / cross / dash icons and the agree scale only swaps its thumbs for emojis
 * (V2_ANSWER_EMOJI) (owner's calls); chips, age photos and the minutes dials have no option art.
 */
import { isV2Family } from "./keys.ts";
import { boundFunnel } from "./state.ts";
import type { ScreenId } from "./types.ts";

/** Screen → option value → emoji. Each listed screen covers all of its options (situation: dating too). */
export const V2_EMOJI: Partial<Record<ScreenId, Record<string, string>>> = {
  situation: {
    work: "💼",
    presentation: "📊",
    interview: "🤝",
    new_people: "👋",
    casual: "☕",
    english: "🗣️",
    dating: "💘",
    other: "💬",
  },
  /** In place of the kind pictures "for now" (owner, 2026-12-02); faces as on the RiseGuide board. */
  personality: { extrovert: "😊", introvert: "😌", both: "🤔" },
  difficulties: {
    words: "🧩",
    fast: "⏩",
    train: "🌀",
    pronunciation: "👄",
    clearly: "💡",
    nervous: "😰",
    quick: "⚡",
    fluent: "🌊",
  },
  group: { talk: "😄", listen: "👂", depends: "🤷" },
  talked_over: { stop: "😶", give: "😔", louder: "😤", calm: "😌", rare: "😎" },
  quiet: { never: "😄", "1-3": "😐", "4-10": "😕", lots: "😩" },
  great_speaker: {
    confidence: "💪",
    clarity: "💬",
    storytelling: "📖",
    persuasion: "🎯",
    inspire: "✨",
  },
};

/** By answer, on any screen: the agree scale's middle answers (its "strongly" ends keep the cross / check icons). */
export const V2_ANSWER_EMOJI: Record<string, string> = {
  somewhat_disagree: "👎",
  somewhat_agree: "👍",
};

/** The emoji v2 shows for this option, or undefined (v1, or an option that keeps its picture or icon). */
export function optionEmoji(screen: ScreenId, value: string): string | undefined {
  if (!isV2Family(boundFunnel())) return undefined;
  return V2_EMOJI[screen]?.[value] ?? V2_ANSWER_EMOJI[value];
}
