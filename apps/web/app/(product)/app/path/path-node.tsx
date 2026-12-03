import Link from "next/link";
import type { ReactNode } from "react";
import type { PathNodeState, PathNodeView } from "@speakup/shared";
import { Icon } from "@/components/icons";
import { PathNodeBig } from "@/components/illustrations/path-node-big";
import { PathNodeCurrent } from "@/components/illustrations/path-node-current";
import { PathNodeDone } from "@/components/illustrations/path-node-done";
import { PathNodeLocked } from "@/components/illustrations/path-node-locked";
import { Mascot } from "@/components/mascot";

/** The id of the one node whose turn it is; the Path screen scrolls to it when it opens. */
export const PATH_CURRENT_ID = "path-current";

const STATE_LABEL: Record<PathNodeState, string> = {
  done: "done",
  current: "up next",
  locked: "locked",
  pro: "locked, Pro",
};

/** Face width in px: the node to do next is the biggest thing on the path. */
function faceSize(big: boolean, turn: boolean): number {
  if (big) return turn ? 96 : 84;
  return turn ? 80 : 64;
}

/** "3. Find your pace (up next)"; a visible Start label leads the name it belongs to. */
export function pathNodeName(node: PathNodeView): string {
  const what =
    node.kind === "big" ? `Big exercise: ${node.title}` : `${node.position}. ${node.title}`;
  const name = `${what} (${STATE_LABEL[node.state]})`;
  return node.state === "current" ? `Start, ${name}` : name;
}

/**
 * One stop on the Path: a round button face (a hexagon for the unit's big exercise) with the
 * lesson's title under it.
 *
 * - `done` opens the lesson again.
 * - `current` is bigger, carries a "Start" label and has the mascot next to it.
 * - `pro` is the user's turn on a lesson their plan doesn't include: it leads to the plans.
 * - `locked` is not a link at all, so it can't be focused or tapped by mistake.
 *
 * `mascotSide` is the side with free room: the caller knows which way the path leans here.
 */
export function PathNode({
  node,
  mascotSide = "right",
}: {
  node: PathNodeView;
  mascotSide?: "left" | "right";
}) {
  const big = node.kind === "big";
  const turn = node.state === "current" || node.state === "pro";
  const name = pathNodeName(node);

  const content = (
    <>
      {node.state === "current" && <TurnLabel>Start</TurnLabel>}
      {node.state === "pro" && (
        <TurnLabel pro>
          <Icon name="lock" className="size-3.5" strokeWidth={2.4} />
          Pro
        </TurnLabel>
      )}

      <span className="relative grid place-items-center">
        {node.state === "current" && (
          <span aria-hidden className="path-ring absolute inset-[3%] rounded-full" />
        )}
        <Face node={node} size={faceSize(big, turn)} />
        {node.state === "current" && (
          <Mascot
            mood="happy"
            size={56}
            className={`absolute top-1/2 -translate-y-1/2 ${
              mascotSide === "left" ? "right-full mr-2" : "left-full ml-2"
            }`}
          />
        )}
      </span>

      {/* The accessible name already says all of this, in one phrase. */}
      <span aria-hidden className="flex flex-col items-center gap-0.5 text-center">
        {big && <span className="eyebrow">Big exercise</span>}
        <span
          className={`text-[13px] leading-tight font-bold text-balance ${
            node.state === "locked" ? "text-muted" : "text-ink"
          }`}
        >
          {node.title}
        </span>
        {turn && (
          <span className="text-xs font-semibold text-muted tabular-nums">{node.minutes} min</span>
        )}
      </span>
    </>
  );

  // 144 px wide: room for a two-line title, and it stays on a 320 px screen at the widest offset.
  const box = "flex w-36 flex-col items-center gap-1.5 rounded-3xl";

  if (node.state === "locked") {
    return (
      <div aria-disabled="true" className={box}>
        <span className="sr-only">{name}</span>
        {content}
      </div>
    );
  }

  return (
    <Link
      id={turn ? PATH_CURRENT_ID : undefined}
      href={node.state === "pro" ? "/pricing" : `/app/lessons/${node.slug}`}
      aria-label={name}
      // Room above and below when the screen scrolls here: the top bar and the Continue bar.
      className={`${box} scroll-my-28 transition-transform duration-100 active:translate-y-0.5 motion-reduce:transition-none motion-reduce:active:translate-y-0`}
    >
      {content}
    </Link>
  );
}

/**
 * The button face. The pictures are whole buttons with their own ledge, so nothing is drawn
 * around them. A big exercise keeps its hexagon in every state and says the state with a badge.
 */
function Face({ node, size }: { node: PathNodeView; size: number }) {
  if (node.kind !== "big") {
    if (node.state === "done") return <PathNodeDone size={size} />;
    if (node.state === "current") return <PathNodeCurrent size={size} />;
    return <PathNodeLocked size={size} />;
  }

  const closed = node.state === "locked" || node.state === "pro";
  return (
    <>
      <PathNodeBig size={size} className={closed ? "opacity-55 grayscale" : ""} />
      {node.state !== "current" && (
        <span
          className={`absolute -right-1 bottom-0 grid size-7 place-items-center rounded-full ring-2 ring-page ${
            closed ? "bg-card-2 text-muted" : "bg-sage text-on-pastel"
          }`}
        >
          <Icon name={closed ? "lock" : "check"} className="size-4" strokeWidth={2.4} />
        </span>
      )}
    </>
  );
}

/** The small label floating over the node whose turn it is, with a pointer down to it. */
function TurnLabel({ pro = false, children }: { pro?: boolean; children: ReactNode }) {
  const surface = pro ? "bg-brand text-card" : "bg-card text-brand";
  return (
    <span className={`relative mb-1.5 ${pro ? "" : "path-float"}`}>
      <span
        className={`relative z-10 flex min-h-8 items-center gap-1 rounded-xl px-3.5 text-sm font-extrabold tracking-wide uppercase shadow-soft-sm ${surface}`}
      >
        {children}
      </span>
      <span
        aria-hidden
        className={`absolute -bottom-1 left-1/2 size-3 -translate-x-1/2 rotate-45 rounded-[3px] ${
          pro ? "bg-brand" : "bg-card"
        }`}
      />
    </span>
  );
}
