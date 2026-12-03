import type { FunnelEditor } from "@speakup/shared";

/** "A", "A and B", "A, B and C". */
function joinNames(items: string[]): string {
  if (items.length <= 1) return items.join("");
  return `${items.slice(0, -1).join(", ")} and ${items.at(-1)}`;
}

/**
 * The presence line on a funnel card. "You" is another of your own tabs (this tab is the list, so
 * it isn't editing). From three other admins on, only the first is named so the line stays short.
 */
export function editingText(editors: FunnelEditor[]): string | null {
  const others = editors.filter((e) => !e.isYou).map((e) => e.name);
  const withYou = editors.some((e) => e.isYou);
  if (others.length === 0) return withYou ? "You're editing this in another tab" : null;

  const named = others.length >= 3 ? [others[0]!, `${others.length - 1} others`] : others;
  if (withYou) return `${joinNames([...named, "you"])} are editing`;
  return `${joinNames(named)} ${others.length === 1 ? "is" : "are"} editing`;
}
