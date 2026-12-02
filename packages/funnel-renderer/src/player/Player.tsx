import {
  blockScreenQuestions,
  blockVariantContent,
  DEFAULT_FUNNEL_THEME,
  isBlockScreen,
  walkBlocks,
  type FunnelAnswerValue,
  type FunnelSessionAnswers,
  type SessionSplits,
} from "@speakup/shared";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { cx, defaultAssetUrl, prefersReducedMotion } from "../blocks/context";
import { blockAppAnswers, type BlockFunnelDefinition } from "../core/graph";
import type { FunnelPlayerEvent } from "../core/session";
import { fillText, questionLabels } from "../core/text";
import { themeVars } from "../core/theme";
import {
  chapterOf,
  exitOf,
  isLoaderScreen,
  nextScreen,
  pathAt,
  previousScreen,
  progressOf,
  screenOf,
  shownVariant,
  type WalkState,
} from "../core/walk";
import type { CustomBlockComponents, SystemScreens } from "../custom";
import { BlockScreen, type BlockScreenSubmission } from "../screen/BlockScreen";
import s from "./player.module.css";
import { createPlayerStore, type SessionStorage } from "./store";

/**
 * Plays a block funnel: one screen at a time, the visitor's run saved in the browser, one
 * browser-history entry per screen (so the phone's back gesture goes back a screen), and a short
 * leave animation going forward (none with reduced motion). Block screens are drawn here; any
 * other screen (a loader, the paywall) is a system screen the app draws, by template id.
 */

export interface PlayerProps {
  definition: BlockFunnelDefinition;
  /**
   * Where the run is saved (localStorage). The app picks it and starts it with its own prefix
   * (apps/funnel-blocks: `PROGRESS_KEY_PREFIX`, "unmuted-blocks:progress:"), so its "Start over"
   * clears its runs and nothing else. Mount a new Player (a React `key`) to switch keys.
   */
  storageKey: string;
  /** Custom block components (the renderer's own `customBlocks`, or the app's). */
  custom?: Partial<CustomBlockComponents>;
  /** Screens the app draws itself, by template id ("loader_ring", "paywall"). */
  system?: SystemScreens;
  /** Screen views, answers and exits, for the app's tracking. */
  onEvent?: (event: FunnelPlayerEvent) => void;
  /**
   * The email typed on a screen with an email input, when that screen is submitted, and the
   * session it belongs to (so the app's Lead event dedupes per session).
   */
  onLead?: (email: string, sessionId: string) => void;
  /** The visitor left the last screen (no edge goes on from it). */
  onEnd?: () => void;
  /** Split branches forced by the app's demo tools (`?split=`). */
  splitOverrides?: SessionSplits;
  /** A saved run untouched for longer than this (ms) starts over; none: it never expires. */
  maxAgeMs?: number;
  /** Where an uploaded asset loads from; defaults to `/v1/assets/:id` on this origin. */
  assetUrl?: (id: string) => string;
  /** The app's logo, in the header of screens that show one. */
  logo?: ReactNode;
  /** Defaults to localStorage. */
  storage?: SessionStorage;
}

/** How long the current screen fades out before the next one comes in (v1 motion.ts). */
export const LEAVE_MS = 160;

/** The key the player stamps its history entries with (the path length on that screen). */
const STAMP = "__funnelBlocks";

const stamped = (length: number) => ({
  ...(typeof window.history.state === "object" ? window.history.state : {}),
  [STAMP]: length,
});

const noop = () => undefined;

/** How many picks the screen's first multiple choice has (`{{count}}`). */
function pickCount(def: BlockFunnelDefinition, id: string, answers: FunnelSessionAnswers) {
  const node = screenOf(def, id);
  if (!node || !isBlockScreen(node)) return undefined;
  let count: number | undefined;
  walkBlocks(node.content.blocks, (block) => {
    if (count !== undefined || block.type !== "options" || block.mode !== "multi") return;
    const answer = answers[block.question.key];
    count = Array.isArray(answer) ? answer.length : 0;
  });
  return count;
}

export function Player({
  definition: def,
  storageKey,
  custom = {},
  system = {},
  onEvent = noop,
  onLead,
  onEnd,
  splitOverrides,
  maxAgeMs,
  assetUrl = defaultAssetUrl,
  logo,
  storage,
}: PlayerProps) {
  const [store] = useState(() =>
    createPlayerStore(def, storageKey, { storage, splitOverrides, maxAgeMs }),
  );
  const snapshot = useSyncExternalStore(store.subscribe, store.get, store.getServer);
  const { session, splits } = snapshot;
  const current = session.path.at(-1);
  const walk: WalkState = useMemo(
    () => ({ answers: session.answers, path: session.path, splits, pressed: session.pressed }),
    [session, splits],
  );

  // Kept in refs so the history listener and timers read the latest without re-subscribing.
  const events = useRef(onEvent);
  useEffect(() => {
    events.current = onEvent;
  });
  const pushed = useRef(0);
  const [direction, setDirection] = useState<"fwd" | "back" | undefined>();
  const [leaving, setLeaving] = useState<{ exit?: string } | undefined>();

  const setAnswer = useCallback(
    (key: string, value: FunnelAnswerValue | undefined) =>
      store.update((run) => {
        const { [key]: _dropped, ...rest } = run.answers;
        return { ...run, answers: value === undefined ? rest : { ...rest, [key]: value } };
      }),
    [store],
  );

  /** Leaves the current screen: through `exit` (an exit button) or as its answers pick. */
  const commit = useCallback(
    (exit?: string) => {
      const { session: run, splits: drawn } = store.get();
      const id = run.path.at(-1);
      const node = id === undefined ? undefined : screenOf(def, id);
      if (id === undefined || !node) return;
      const { [id]: _before, ...others } = run.pressed;
      const pressed = exit === undefined ? others : { ...others, [id]: exit };
      const state: WalkState = { answers: run.answers, path: run.path, splits: drawn, pressed };
      const arrival = nextScreen(def, id, state);
      const taken = exitOf(node, run.answers, exit);

      if (exit === undefined && isBlockScreen(node)) {
        for (const { question } of blockScreenQuestions(id, node)) {
          const value = run.answers[question.key];
          if (value !== undefined) {
            events.current({ type: "answer", nodeId: id, key: question.key, value });
          }
        }
      }
      if (taken !== undefined) {
        events.current({ type: "exit", nodeId: id, exit: taken, to: arrival?.id });
      }
      if (!arrival) {
        store.update((r) => ({ ...r, pressed }));
        onEnd?.();
        return;
      }
      store.update((r) => ({ ...r, pressed, path: pathAt(r.path, arrival.id) }));
      const length = store.get().session.path.length;
      // A loader is never gone back to: the screen after it takes its history entry.
      if (isLoaderScreen(node)) {
        window.history.replaceState(stamped(length), "");
      } else {
        window.history.pushState(stamped(length), "");
        pushed.current += 1;
      }
      setDirection("fwd");
      window.scrollTo(0, 0);
    },
    [def, store, onEnd],
  );

  const next = useCallback(
    (exit?: string) => {
      if (leaving) return;
      if (prefersReducedMotion()) commit(exit);
      else setLeaving({ exit });
    },
    [leaving, commit],
  );

  // Forward: the leave animation plays, then the next screen comes.
  useEffect(() => {
    if (!leaving) return;
    const timer = setTimeout(() => {
      setLeaving(undefined);
      commit(leaving.exit);
    }, LEAVE_MS);
    return () => clearTimeout(timer);
  }, [leaving, commit]);

  /** Back to the screen whose path is `length` long (skipping loaders). */
  const stepBack = useCallback(
    (length: number) => {
      store.update((run) => {
        const path = run.path.slice(0, Math.max(1, length));
        while (path.length > 1) {
          const last = screenOf(def, path.at(-1) ?? "");
          if (!last || !isLoaderScreen(last)) break;
          path.pop();
        }
        return { ...run, path };
      });
      setLeaving(undefined);
      setDirection("back");
      window.scrollTo(0, 0);
    },
    [def, store],
  );

  // One history entry per screen: the browser's Back (or the phone's gesture) goes back a screen.
  useEffect(() => {
    window.history.replaceState(stamped(store.get().session.path.length), "");
    const onPop = (event: PopStateEvent) => {
      const here = store.get().session.path.length;
      const state: unknown = event.state;
      const stamp =
        typeof state === "object" && state !== null && STAMP in state
          ? (state as Record<string, unknown>)[STAMP]
          : undefined;
      const to = typeof stamp === "number" ? stamp : here - 1;
      if (to > here) {
        // Forward after Back: answers aren't replayed, so the browser's move is undone.
        window.history.back();
        return;
      }
      if (to === here) return;
      pushed.current = Math.max(0, pushed.current - (here - to));
      stepBack(to);
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, [store, stepBack]);

  const previous = current === undefined ? undefined : previousScreen(def, session.path, current);
  const back = useCallback(() => {
    if (pushed.current > 0) {
      window.history.back();
      return;
    }
    // Nothing of ours to go back to in the browser's history (say, after a reload).
    const { path } = store.get().session;
    const id = path.at(-1);
    const to = id === undefined ? undefined : previousScreen(def, path, id);
    if (to === undefined) return;
    stepBack(path.indexOf(to) + 1);
    window.history.replaceState(stamped(store.get().session.path.length), "");
  }, [def, store, stepBack]);

  // One view per screen shown (the drop-off report per screen comes from these). The server
  // snapshot is never reported: the visitor's own run replaces it right away.
  const variantId = useMemo(() => shownVariant(def, walk), [def, walk]);
  const viewed = snapshot !== store.getServer();
  useEffect(() => {
    if (!viewed || current === undefined) return;
    events.current({ type: "screen_viewed", nodeId: current, variantId });
    // A screen is viewed once per arrival: a new answer on it isn't a new view.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [viewed, current, session.path.length]);

  const labels = useMemo(() => questionLabels(def), [def]);
  const appAnswers = useMemo(
    () => blockAppAnswers(def, session.answers, session.path),
    [def, session.answers, session.path],
  );
  const count = current === undefined ? undefined : pickCount(def, current, session.answers);
  const fill = useCallback(
    (text: string) =>
      fillText(text, { answers: session.answers, appAnswers, labels, values: { count } }),
    [session.answers, appAnswers, labels, count],
  );

  const onSubmit = useCallback(
    ({ exit, email }: BlockScreenSubmission) => {
      if (email !== undefined && exit === undefined) {
        onLead?.(email, store.get().session.sessionId);
      }
      next(exit);
    },
    [next, onLead, store],
  );

  const theme = useMemo(() => themeVars(def.theme ?? DEFAULT_FUNNEL_THEME), [def.theme]);
  const node = current === undefined ? undefined : screenOf(def, current);
  // Chapters (screens' `section`) head their screens with a rail; the logo heads the first
  // screen and any outside a chapter. A funnel with chapters shows no bar outside them.
  const chapter = current === undefined ? undefined : chapterOf(def, session.path, current, walk);
  const chaptered = useMemo(
    () => Object.values(def.nodes).some((n) => "section" in n && n.section),
    [def.nodes],
  );
  if (current === undefined || !node) return null;

  let screen: ReactNode = null;
  if (isBlockScreen(node)) {
    screen = (
      <BlockScreen
        nodeId={current}
        content={blockVariantContent(node, variantId)}
        answers={session.answers}
        setAnswer={setAnswer}
        onSubmit={onSubmit}
        fill={fill}
        sessionId={session.sessionId}
        onEvent={onEvent}
        custom={custom}
        assetUrl={assetUrl}
        onBack={previous === undefined ? undefined : back}
        progress={chaptered ? undefined : progressOf(def, session.path, current, walk)}
        chapter={chapter}
        logo={current === def.start || !chapter ? logo : undefined}
      />
    );
  } else {
    const System = system[node.template];
    if (System) {
      screen = (
        <System
          nodeId={current}
          node={node}
          answers={session.answers}
          setAnswer={setAnswer}
          next={next}
          sessionId={session.sessionId}
          onEvent={onEvent}
        />
      );
    }
  }

  return (
    <div className={s.player} style={theme}>
      <div
        key={`${current}:${session.path.length}`}
        className={cx(
          leaving ? s.leaving : direction === "back" ? s.enterBack : direction && s.enterFwd,
        )}
      >
        {screen}
      </div>
    </div>
  );
}
