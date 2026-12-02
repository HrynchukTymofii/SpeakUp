/**
 * Unmuted v2's option emojis: on these screens v2 shows an emoji where v1 shows an object picture (/img/objects)
 * (owner's call, after the RiseGuide and VocalImage funnels). Native emoji, so each platform draws its own set.
 * Screens not listed keep v1's look in v2 too: yes / no and agree answers keep their check / cross / thumb icons,
 * and the personality pictures stay (both owner's calls); chips, age photos and the minutes dials have no option art.
 */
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

/** The emoji v2 shows for this option, or undefined (v1, or a screen that keeps its pictures). */
export function optionEmoji(screen: ScreenId, value: string): string | undefined {
  return boundFunnel() === "v2" ? V2_EMOJI[screen]?.[value] : undefined;
}
