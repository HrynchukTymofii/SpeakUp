"use client";

import Link from "next/link";
import { useEffect, useRef } from "react";
import { Icon } from "@/components/icons";
import { LIBRARY_HREF } from "@/learn/lesson-nav";
import { usePathData, type PathModel } from "@/learn/use-path-data";
import { LearnView } from "./learn-view";
import { ContinueBar } from "./path/continue-bar";
import { PATH_CURRENT_ID } from "./path/path-node";
import { PathTopBar } from "./path/path-top-bar";
import { UnitSection } from "./path/unit-section";
import { WarmUpCard } from "./warm-up-card";

/**
 * The home tab: the Path. A strip with the streak and today's minutes that stays in view, the
 * shortcuts to the warm-up and the Library, the eight units as one long winding column, and the
 * one main action fixed above the tab bar.
 *
 * The web app deploys ahead of the API, the migration and the seed. Until they catch up the Path
 * is `unavailable`, and this screen shows the Library's content (`LearnView`), so nobody lands on
 * an empty or broken home. That is close to the home tab from before the Path, but not the same:
 * its today, streak and level cards are gone (the streak and the daily goal are the Path's now),
 * and Profile shows "—" for the streak and no daily goal until the API serves the Path.
 */
export function PathView() {
  const path = usePathData();

  if (path.status === "ready") return <Path model={path.model} isFetching={path.isFetching} />;
  if (path.status === "loading") return <PathSkeleton />;
  if (path.status === "unavailable") return <LearnView />;
  return <PathError retrying={path.isFetching} onRetry={path.refetch} />;
}

/**
 * The Path didn't load. Never a dead end: the user can ask again, and the Library (which needs
 * none of the Path's data) still leads to a lesson.
 */
function PathError({ retrying, onRetry }: { retrying: boolean; onRetry: () => void }) {
  return (
    <div className="card flex flex-col gap-4">
      <p role="alert" className="font-medium text-danger">
        Couldn’t load your path. Check your connection and try again.
      </p>
      <div className="flex flex-col gap-2">
        <button type="button" onClick={onRetry} disabled={retrying} className="btn btn-primary">
          {!retrying && <Icon name="retry" className="size-5" />}
          {retrying ? "Trying again…" : "Try again"}
        </button>
        <Link href={LIBRARY_HREF} className="btn btn-secondary">
          Open the Library
        </Link>
      </div>
    </div>
  );
}

function Path({ model, isFetching }: { model: PathModel; isFetching: boolean }) {
  // A new user starts at the top, where the top bar and the shortcuts are.
  const current = model.view.current;
  const atFirstNode = current?.unit === 1 && current.position === 1;
  useScrollToCurrentNode(!atFirstNode, !isFetching);

  return (
    <>
      <h1 className="sr-only">Your path</h1>
      {/*
        Sticks 0.5rem under the site header (3.5rem tall, plus the notch in the installed app).
        The page-coloured strip fills that gap, so nothing scrolls past in it.
      */}
      <PathTopBar
        streakDays={model.streakDays}
        minutes={model.today.minutes}
        goalMinutes={model.dailyGoal.minutes}
        className="sticky top-[calc(4rem+env(safe-area-inset-top))] z-10 before:absolute before:inset-x-0 before:-top-2 before:h-2 before:bg-page"
      />

      <nav aria-label="More practice" className="grid grid-cols-[minmax(0,1fr)_auto] gap-2.5">
        <WarmUpCard />
        <Link
          href="/app/library"
          className="surface flex min-h-11 min-w-24 flex-col items-center justify-center gap-1 rounded-[22px] px-4 py-3 text-sm font-bold shadow-soft transition-transform active:scale-[0.98] motion-reduce:transition-none motion-reduce:active:scale-100"
        >
          <Icon name="book" className="size-6 text-brand" />
          Library
        </Link>
      </nav>

      {model.view.units.map((unit) => (
        <UnitSection key={unit.number} unit={unit} />
      ))}

      <ContinueBar current={model.view.current} />
    </>
  );
}

/**
 * Brings the node whose turn it is to the middle of the screen when the Path opens, so a user in
 * unit 5 doesn't start at unit 1. Once per visit: later refetches must not pull the screen back
 * while the user is looking around.
 *
 * It waits until the Path is `settled` (nothing on its way). Coming back from a lesson, the Path
 * opens on the copy in the cache, made before that lesson, while the fresh one loads: scrolling
 * at once would centre the node just finished, and "Start" would then move on out of view.
 * `enabled` is read at that same moment, from the fresh Path.
 */
function useScrollToCurrentNode(enabled: boolean, settled: boolean) {
  const scrolled = useRef(false);
  useEffect(() => {
    if (scrolled.current || !settled) return;
    scrolled.current = true;
    if (!enabled) return;
    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    document
      .getElementById(PATH_CURRENT_ID)
      ?.scrollIntoView({ block: "center", behavior: reduceMotion ? "auto" : "smooth" });
  }, [enabled, settled]);
}

/**
 * The Path's outline while it loads: the same blocks in the same places, so nothing jumps when
 * the real screen arrives, and no flash of the Library on the way.
 */
function PathSkeleton() {
  const block = "animate-pulse bg-card motion-reduce:animate-none";
  return (
    <div role="status" className="flex flex-col gap-5">
      <span className="sr-only">Loading your path…</span>
      <div aria-hidden className={`${block} h-14 rounded-[22px]`} />
      <div aria-hidden className={`${block} h-[72px] rounded-[22px]`} />
      <div aria-hidden className={`${block} h-[116px] rounded-[28px]`} />
      <div aria-hidden className="flex flex-col items-center gap-10 py-8">
        {[0, 1, 2].map((i) => (
          <span key={i} className={`${block} size-16 rounded-full`} />
        ))}
      </div>
    </div>
  );
}
