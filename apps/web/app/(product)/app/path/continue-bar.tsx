import Link from "next/link";
import type { PathNodeView } from "@speakup/shared";
import { Icon } from "@/components/icons";

/**
 * The one main action of the Path, fixed just above the tab bar: continue with the node whose
 * turn it is, unlock it when the plan doesn't include it, or practise freely once the Path is
 * finished (`current` is null).
 *
 * The button sits `4.75rem + max(10px, safe area)` from the bottom: the tab bar (`AppTabBar`) is
 * about 4.3rem tall plus the same `max(10px, env(safe-area-inset-bottom))` padding, so the button
 * clears it by a few pixels in a browser tab and in the installed app alike. The page-coloured
 * backing runs on down behind the tab bar's rounded corners, so no node shows through between
 * the two. The spacer keeps the end of the page from hiding under the button.
 */
export function ContinueBar({ current }: { current: PathNodeView | null }) {
  return (
    <>
      <div aria-hidden className="h-20" />
      {/* The fade lets nodes scroll away under the button; only the button takes taps. */}
      <div className="pointer-events-none fixed inset-x-0 bottom-[calc(2.75rem+max(10px,env(safe-area-inset-bottom)))] z-20 mx-auto max-w-xl bg-linear-to-t from-page from-70% to-transparent px-4 pt-6 pb-8">
        <Action current={current} />
      </div>
    </>
  );
}

function Action({ current }: { current: PathNodeView | null }) {
  // Long lesson titles wrap to a second line instead of being cut off.
  const button = "btn pointer-events-auto w-full py-2 text-center leading-tight text-balance";

  if (!current) {
    return (
      <Link href="/app/practice" className={`${button} btn-primary`}>
        <Icon name="mic" className="size-5" />
        Practice a topic
      </Link>
    );
  }

  if (current.state === "pro") {
    return (
      <Link href="/pricing" className={`${button} btn-peach`}>
        <Icon name="lock" className="size-5" />
        Unlock Unit {current.unit} with Pro
      </Link>
    );
  }

  // Reads as one phrase: "Continue: Find your pace, 4 min".
  return (
    <Link href={`/app/lessons/${current.slug}`} className={`${button} btn-primary`}>
      <span>
        Continue: {current.title}
        <span className="font-semibold opacity-80 tabular-nums">, {current.minutes} min</span>
      </span>
    </Link>
  );
}
