import type { BlockIconSchema } from "@speakup/shared";
import type { z } from "zod";

/**
 * The line icons blocks may show (BLOCK_ICONS), plus the few the player draws itself. 24px grid,
 * stroked in the current colour, from apps/funnel's Icon.tsx (copied: the renderer never imports
 * an app). Always decorative: the text next to an icon carries its meaning.
 */

export type BlockIcon = z.infer<typeof BlockIconSchema>;

const PATHS: Record<BlockIcon | "back", string> = {
  lock: "M7 10.5h10a2 2 0 0 1 2 2v6a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2v-6a2 2 0 0 1 2-2zM8 10.5V7a4 4 0 0 1 8 0v3.5",
  gift: "M4.5 11h15v9h-15zM3.5 7.5h17V11h-17zM12 7.5V20M12 7.5C10.5 4.5 7 4 7 6.3 7 7.5 9 7.5 12 7.5zM12 7.5c1.5-3 5-3.5 5-1.2 0 1.2-2 1.2-5 1.2z",
  clock: "M12 3.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17zM12 7.5V12l3 2",
  check: "M5 12.5l4.5 4.5L19 7.5",
  close: "M6 6l12 12M18 6L6 18",
  minus: "M6 12h12",
  "arrow-right": "M5 12h14M13 6l6 6-6 6",
  star: "M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8-5.2-2.7-5.2 2.7 1-5.8-4.3-4.1 5.9-.9z",
  mic: "M12 3a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3zM5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21",
  sparkle:
    "M12 3.5c.8 4.3 2.2 5.7 6.5 6.5-4.3.8-5.7 2.2-6.5 6.5-.8-4.3-2.2-5.7-6.5-6.5 4.3-.8 5.7-2.2 6.5-6.5zM18.5 15.5v4M16.5 17.5h4",
  back: "M15 5l-7 7 7 7",
};

export function LineIcon({
  name,
  size = 20,
  className,
}: {
  name: BlockIcon | "back";
  size?: number;
  className?: string;
}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      className={className}
    >
      <path d={PATHS[name]} />
    </svg>
  );
}
