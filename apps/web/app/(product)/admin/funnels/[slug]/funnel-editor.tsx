"use client";

import {
  EditableFunnelDefinitionSchema,
  FUNNEL_SCREEN_LIBRARY,
  type AdminFunnelDetailResponse,
  type FunnelStepDef,
  type StoredFunnelDraft,
} from "@speakup/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import {
  useEffect,
  useId,
  useRef,
  useState,
  type KeyboardEvent,
  type MouseEvent,
  type PointerEvent,
} from "react";
import { createPortal } from "react-dom";
import { BackLink } from "@/components/back-link";
import { Icon, type IconName } from "@/components/icons";
import { Mascot } from "@/components/mascot";
import { ApiClientError } from "@/lib/api";
import { useApi } from "@/lib/use-api";
import { ScreenGallery } from "./screen-gallery";
import { DeviceSwitch } from "./device-switch";
import { useFunnelPreviewDevice } from "./preview-device";
import { usePreviewWidth } from "./preview-width";
import { useEditorFits, useFunnelPresence } from "./presence";
import { MissingScreens, usePublishGate } from "./publish-check";
import { ScreenPreview } from "./screen-preview";
import { SCREEN_KINDS, screenName } from "./screens";

/** 44 px tap targets for every control here (design-system.md). */
const SMALL_BUTTON = "btn btn-sm min-h-11";

const detailKey = (slug: string) => ["admin-funnel", slug];

function errorText(error: unknown): string {
  if (error instanceof ApiClientError && error.status < 500) return error.message;
  return "Something went wrong. Please try again.";
}

/**
 * The screens of a v1 list. This editor only edits lists: a v2 graph has no list to show, so it
 * reads as empty here until the graph editor replaces this one (funnel builder phase 4).
 */
const listSteps = (def: StoredFunnelDraft | null): FunnelStepDef[] =>
  def?.version === 1 ? def.steps : [];

/** The paywall [Add paywall] puts at the end of the funnel. */
const LIBRARY_PAYWALL = FUNNEL_SCREEN_LIBRARY.find((s) => s.type === "paywall");

/**
 * Problems with this order of screens, which block Save: per screen (by index), and for the whole
 * funnel (-1). An empty funnel or a missing screen isn't one: work in progress always saves, and
 * only publishing needs a sign-up screen (MissingScreens, usePublishGate).
 */
export function problemsOf(steps: FunnelStepDef[]): Map<number, string[]> {
  const problems = new Map<number, string[]>();
  const result = EditableFunnelDefinitionSchema.safeParse({ version: 1, steps });
  for (const issue of result.error?.issues ?? []) {
    const [field, index] = issue.path;
    const at = field === "steps" && typeof index === "number" ? index : -1;
    problems.set(at, [...(problems.get(at) ?? []), issue.message]);
  }
  return problems;
}

/**
 * Funnel editor (funnel builder part 4): the funnel's screens in order. Admins move, remove and
 * add screens; the screens themselves are code (FUNNEL_SCREEN_LIBRARY). Changes are saved as a
 * draft that visitors don't see until it's published.
 */
export function FunnelEditor({ slug }: { slug: string }) {
  const api = useApi();
  const detail = useQuery({
    queryKey: detailKey(slug),
    queryFn: () => api.getAdminFunnel(slug),
    // A refetch with another admin's save would reset the list under unsaved edits; writes
    // already refuse a stale view (409), and the admin reloads to see the latest.
    refetchOnWindowFocus: false,
    // 403 / 404 won't change by asking again: show the right screen at once.
    retry: (count, err) => !(err instanceof ApiClientError && err.status < 500) && count < 1,
  });
  // Here, not in Editor: Editor re-mounts after every save, which would send a leave each time.
  // Nothing is sent where the editor can't be used (below lg) or the funnel didn't load.
  const editorFits = useEditorFits();
  useFunnelPresence(slug, detail.isSuccess && editorFits);
  // Kept here so they survive the Editor re-mounting after a save.
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [announcement, setAnnouncement] = useState("");
  // Save / publish / discard re-mount the Editor: where focus goes in the new one.
  const [focusAfterRemount, setFocusAfterRemount] = useState<string | null>(null);

  return (
    <>
      <ComputerOnly />
      {/*
       * Below `lg` only the screen above shows, whether the funnel is loading, failed to load or
       * loaded. CSS decides, so the server render is already right (no flash on hydration), and
       * `display: none` keeps the hidden editor out of the tab order.
       */}
      <div data-editor className="hidden flex-col gap-5 lg:flex">
        {detail.isPending ? (
          <p className="text-muted">Loading…</p>
        ) : detail.isError ? (
          <LoadError error={detail.error} retry={() => void detail.refetch()} />
        ) : (
          <Editor
            // Re-mounts with the server's state after every save, publish or discard.
            key={`${detail.data.funnel.version}-${detail.data.funnel.updatedAt}`}
            slug={slug}
            detail={detail.data}
            selectedId={selectedId}
            onSelect={setSelectedId}
            announce={setAnnouncement}
            initialFocus={focusAfterRemount}
            focusAfterRemount={setFocusAfterRemount}
          />
        )}
      </div>
      <p aria-live="polite" className="sr-only">
        {announcement}
      </p>
    </>
  );
}

function LoadError({ error, retry }: { error: Error; retry: () => void }) {
  const status = error instanceof ApiClientError ? error.status : 0;
  const title =
    status === 403
      ? "This page is for admins"
      : status === 404
        ? "There’s no funnel at this link"
        : "Couldn’t load the funnel";
  return (
    <div className="flex flex-col items-center gap-5 pt-10 text-center">
      <Mascot mood="thinking" size={96} />
      <h1 className="text-[28px] leading-tight font-bold tracking-[-0.02em]">{title}</h1>
      {(status === 0 || status >= 500) && (
        <button type="button" className={`${SMALL_BUTTON} btn-secondary`} onClick={retry}>
          Try again
        </button>
      )}
      {status === 403 ? (
        <BackLink href="/app">Back to the app</BackLink>
      ) : (
        <BackLink href="/admin/funnels">All funnels</BackLink>
      )}
    </div>
  );
}

type Control = "select" | "up" | "down";
/** Focus keys for the actions below the list. */
const PUBLISH = "action:publish";
const STATUS = "action:status";
const CONFIRM_DISCARD = "action:confirm-discard";
const DISCARD = "action:discard";

function Editor({
  slug,
  detail,
  selectedId,
  onSelect,
  announce: setAnnouncement,
  initialFocus,
  focusAfterRemount,
}: {
  slug: string;
  detail: AdminFunnelDetailResponse;
  selectedId: string | null;
  onSelect: (id: string) => void;
  /** Read out by screen readers: what a move, save or publish just did. */
  announce: (message: string) => void;
  initialFocus: string | null;
  focusAfterRemount: (key: string) => void;
}) {
  const api = useApi();
  const queryClient = useQueryClient();
  const ids = useId();
  const { funnel } = detail;
  const saved = listSteps(detail.draft ?? detail.definition);
  const [steps, setSteps] = useState<FunnelStepDef[]>(saved);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  // The gallery renders every library screen live: only while it's open. An empty funnel has
  // nothing else to do yet, so it opens there.
  const [galleryOpen, setGalleryOpen] = useState(saved.length === 0);
  // The row of list, splitter and preview panel: the panel's width limits come from its width.
  // Held in state, not a ref: the panel measures it in a layout effect, which runs before this
  // parent's refs are attached.
  const [row, setRow] = useState<HTMLDivElement | null>(null);

  const dirty = JSON.stringify(steps) !== JSON.stringify(saved);
  const problems = problemsOf(steps);
  const selected = steps.find((s) => s.id === selectedId) ?? steps[0];

  // Moving rows, and every action that hides its own button, would drop keyboard focus to
  // <body>: put it on the control that comes next. Keys are `<screen id>:<control>` or `action:…`.
  // A plain Map held in state (never replaced), so ref callbacks can fill it during commit.
  const [controls] = useState(() => new Map<string, HTMLElement>());
  const focusTarget = useRef<string | null>(initialFocus);
  // Runs after every render: the first one after a re-mount, or the one after the change.
  useEffect(() => {
    const key = focusTarget.current;
    if (!key) return;
    focusTarget.current = null;
    controls.get(key)?.focus();
  });
  const focusNext = (key: string) => {
    focusTarget.current = key;
  };
  const setFocusTarget = ({ id, control }: { id: string; control: Control }) =>
    focusNext(`${id}:${control}`);
  const registerKey = (key: string) => (el: HTMLElement | null) => {
    if (el) controls.set(key, el);
    else controls.delete(key);
  };
  const register = (id: string, control: Control) => registerKey(`${id}:${control}`);

  // Leaving inside the app skips the browser's beforeunload check: ask here instead.
  const confirmLeave = (event: MouseEvent) => {
    if (dirty && !window.confirm("Leave without saving your changes?")) event.preventDefault();
  };

  // Unsaved changes are only in this tab: ask before the page is closed or reloaded.
  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  const onServerState = (data: AdminFunnelDetailResponse) => {
    queryClient.setQueryData(detailKey(slug), data);
    void queryClient.invalidateQueries({ queryKey: ["admin-funnels"] });
  };
  const save = useMutation({
    mutationFn: () => api.saveFunnelDraft(slug, { version: 1, steps }, funnel.updatedAt),
    onSuccess: (data) => {
      focusAfterRemount(PUBLISH);
      onServerState(data);
      setAnnouncement("Changes saved. Visitors don’t see them until you publish.");
    },
  });
  const publish = useMutation({
    mutationFn: () => api.publishFunnel(slug, funnel.updatedAt),
    onSuccess: (data) => {
      focusAfterRemount(STATUS);
      onServerState(data);
      setAnnouncement(`Published. Visitors now see version ${data.funnel.version}.`);
    },
  });
  const discard = useMutation({
    mutationFn: () => api.discardFunnelDraft(slug, funnel.updatedAt),
    onSuccess: (data) => {
      focusAfterRemount(STATUS);
      onServerState(data);
      setAnnouncement("Changes discarded.");
    },
  });
  const failed = save.error ?? publish.error ?? discard.error;
  const busy = save.isPending || publish.isPending || discard.isPending;

  function move(index: number, by: -1 | 1, control: Control) {
    const step = steps[index];
    const other = steps[index + by];
    if (!step || !other) return;
    const next = [...steps];
    next[index] = other;
    next[index + by] = step;
    setSteps(next);
    const position = index + by + 1;
    // At the top or bottom that button is now disabled: keep focus on the row.
    const atEdge = position === 1 || position === next.length;
    setFocusTarget({ id: step.id, control: atEdge ? "select" : control });
    setAnnouncement(`Moved “${screenName(step)}” to position ${position} of ${next.length}.`);
  }

  function remove(index: number) {
    const step = steps[index];
    if (!step) return;
    const next = steps.filter((_, i) => i !== index);
    setSteps(next);
    const neighbour = next[index] ?? next[index - 1];
    if (neighbour) setFocusTarget({ id: neighbour.id, control: "select" });
    setAnnouncement(`Removed “${screenName(step)}”. You can add it back below.`);
  }

  const inFunnel = new Set(steps.map((s) => s.id));
  function add(screen: FunnelStepDef, announcement?: string) {
    if (inFunnel.has(screen.id)) return;
    // New screens go before a closing paywall, the one place a paywall may be.
    const last = steps.at(-1);
    const at = last?.type === "paywall" ? steps.length - 1 : steps.length;
    setSteps([...steps.slice(0, at), screen, ...steps.slice(at)]);
    onSelect(screen.id);
    setFocusTarget({ id: screen.id, control: "select" });
    setAnnouncement(announcement ?? `Added “${screenName(screen)}” at position ${at + 1}.`);
  }

  // Publish checks the saved draft, which is what goes live: sign-up is required, a paywall is
  // offered. [Add paywall] only edits the list; the admin saves and publishes as usual.
  const { requestPublish, dialog } = usePublishGate({
    steps: listSteps(detail.draft),
    onPublish: () => publish.mutate(),
    onAddPaywall: () => {
      const paywall = steps.find((s) => s.type === "paywall");
      if (paywall) {
        onSelect(paywall.id);
        setFocusTarget({ id: paywall.id, control: "select" });
        setAnnouncement("Save, then publish.");
      } else if (LIBRARY_PAYWALL) {
        add(LIBRARY_PAYWALL, "Added the paywall. Save, then publish.");
      }
    },
  });

  // FunnelEditor's wrapper hides it below `lg`. Two columns from the top of the page: the title,
  // actions and list on the left, the pinned preview on the right, so the preview never moves.
  return (
    <div ref={setRow} className="flex items-start">
      <div className="flex min-w-0 flex-1 flex-col gap-5">
        <Link
          href="/admin/funnels"
          // Leaving inside the app skips the browser's beforeunload check: ask here instead.
          onClick={confirmLeave}
          className="link -my-3 inline-flex min-h-11 w-fit items-center gap-1.5 text-sm font-bold"
        >
          <Icon name="arrowLeft" className="size-4" />
          All funnels
        </Link>
        <div>
          <h1 className="font-display text-[40px] leading-none font-semibold tracking-tight break-words">
            {funnel.name}
          </h1>
          <p className="mt-2 text-muted">
            /f/{funnel.slug} · {funnel.status === "live" ? "Live" : "Draft"} · visitors see version{" "}
            {funnel.version}
          </p>
          <div className="mt-3 flex flex-wrap items-center gap-3">
            <Link
              href={`/admin/funnels/${funnel.slug}/try`}
              onClick={confirmLeave}
              className={`${SMALL_BUTTON} btn-secondary`}
            >
              Try it
            </Link>
            <p className="text-sm text-muted">
              {dirty
                ? "Save first: the test run uses the saved screens."
                : "Go through the real funnel: record, sign up, see results."}
            </p>
          </div>
        </div>

        <section aria-labelledby={`${ids}-screens`} className="flex flex-col gap-4">
          <h2 id={`${ids}-screens`} className="text-xl font-bold tracking-[-0.01em]">
            Screens, in order
          </h2>
          {problems.get(-1)?.map((message) => (
            <p key={message} className="text-sm font-medium text-danger">
              {message}
            </p>
          ))}
          <MissingScreens steps={steps} />
          {steps.length === 0 ? (
            <p className="text-muted">No screens yet. Add screens to start.</p>
          ) : (
            <ol className="flex flex-col gap-2">
              {steps.map((step, i) => {
                const name = screenName(step);
                const isSelected = step.id === selected?.id;
                const rowProblems = problems.get(i);
                return (
                  <li
                    key={step.id}
                    className={`card flex flex-col gap-2 p-3 ${isSelected ? "ring-2 ring-ink" : ""}`}
                  >
                    <div className="flex items-center gap-2">
                      <button
                        ref={register(step.id, "select")}
                        type="button"
                        aria-pressed={isSelected}
                        aria-describedby={rowProblems ? `${ids}-problems-${step.id}` : undefined}
                        onClick={() => onSelect(step.id)}
                        className="flex min-h-11 min-w-0 flex-1 items-center gap-3 rounded-xl text-left"
                      >
                        <span className="w-6 shrink-0 text-center text-sm font-bold text-muted tabular-nums">
                          {i + 1}
                        </span>
                        <span className="flex min-w-0 flex-col">
                          <span className="font-bold break-words">{name}</span>
                          <span className="text-sm text-muted">{SCREEN_KINDS[step.type]}</span>
                        </span>
                      </button>
                      <IconButton
                        ref={register(step.id, "up")}
                        icon="arrowUp"
                        label={`Move “${name}” up`}
                        disabled={i === 0}
                        onClick={() => move(i, -1, "up")}
                      />
                      <IconButton
                        ref={register(step.id, "down")}
                        icon="arrowDown"
                        label={`Move “${name}” down`}
                        disabled={i === steps.length - 1}
                        onClick={() => move(i, 1, "down")}
                      />
                      <IconButton
                        icon="close"
                        label={`Remove “${name}”`}
                        onClick={() => remove(i)}
                      />
                    </div>
                    {rowProblems && (
                      <ul
                        id={`${ids}-problems-${step.id}`}
                        className="ml-9 flex flex-col gap-1 text-sm font-medium text-danger"
                      >
                        {rowProblems.map((message) => (
                          <li key={message}>{message}</li>
                        ))}
                      </ul>
                    )}
                  </li>
                );
              })}
            </ol>
          )}

          <div className="flex flex-col gap-3">
            <button
              type="button"
              className={`${SMALL_BUTTON} btn-secondary w-fit`}
              aria-expanded={galleryOpen}
              aria-controls={`${ids}-gallery`}
              onClick={() => setGalleryOpen((open) => !open)}
            >
              <Icon name="plus" className="size-4" />
              {galleryOpen ? "Hide the screens" : "Add screens"}
            </button>
            {galleryOpen && (
              <div id={`${ids}-gallery`}>
                <ScreenGallery slug={funnel.slug} inFunnel={inFunnel} onAdd={add} />
              </div>
            )}
          </div>

          <div className="flex flex-col gap-3 border-t border-line pt-4">
            <p ref={registerKey(STATUS)} tabIndex={-1} className="text-sm text-muted">
              {dirty
                ? "You have unsaved changes."
                : detail.draft
                  ? `Changes saved but not published. Visitors still see version ${funnel.version}.`
                  : detail.draftInvalid
                    ? "Saved changes no longer pass today’s checks, so they can’t be shown or published. Discard them, or save a new order."
                    : "No unpublished changes."}
            </p>
            <div className="flex flex-wrap gap-3">
              {dirty && (
                <button
                  type="button"
                  className={`${SMALL_BUTTON} btn-primary`}
                  disabled={busy || problems.size > 0}
                  onClick={() => save.mutate()}
                >
                  Save changes
                </button>
              )}
              {!dirty && detail.draft && (
                <button
                  ref={registerKey(PUBLISH)}
                  type="button"
                  className={`${SMALL_BUTTON} btn-primary`}
                  disabled={busy || problems.size > 0}
                  onClick={requestPublish}
                >
                  Publish to visitors
                </button>
              )}
              {dirty && (
                <button
                  type="button"
                  className={`${SMALL_BUTTON} btn-secondary`}
                  disabled={busy}
                  onClick={() => {
                    setSteps(saved);
                    focusNext(STATUS);
                    setAnnouncement("Unsaved changes undone.");
                  }}
                >
                  Undo unsaved changes
                </button>
              )}
              {!dirty && funnel.hasDraft && !confirmDiscard && (
                <button
                  ref={registerKey(DISCARD)}
                  type="button"
                  className={`${SMALL_BUTTON} btn-secondary`}
                  disabled={busy}
                  onClick={() => {
                    setConfirmDiscard(true);
                    focusNext(CONFIRM_DISCARD);
                  }}
                >
                  Discard changes
                </button>
              )}
            </div>
            {confirmDiscard && (
              <div className="flex flex-wrap items-center gap-3" role="group" aria-label="Discard">
                <p className="text-sm font-medium">
                  Throw away the saved changes and go back to version {funnel.version}?
                </p>
                <button
                  ref={registerKey(CONFIRM_DISCARD)}
                  type="button"
                  className={`${SMALL_BUTTON} btn-primary`}
                  disabled={busy}
                  onClick={() => discard.mutate()}
                >
                  Discard
                </button>
                <button
                  type="button"
                  className={`${SMALL_BUTTON} btn-secondary`}
                  onClick={() => {
                    setConfirmDiscard(false);
                    focusNext(DISCARD);
                  }}
                >
                  Keep them
                </button>
              </div>
            )}
            {problems.size > 0 && (
              <p className="text-sm font-medium text-danger">
                Fix the problems marked above to save.
              </p>
            )}
            {failed && (
              <p role="alert" className="text-sm font-medium text-danger">
                {errorText(failed)}
              </p>
            )}
          </div>
        </section>
        {/*
         * Painted from <body>, outside FunnelEditor's `hidden lg:flex` wrapper: if the window
         * shrank below lg while it's open, a modal inside it would vanish and leave the page inert.
         * The state stays here; `dialog` is null until Publish asks, so the server never renders it.
         */}
        {dialog && createPortal(dialog, document.body)}
      </div>

      {/* Shown even with nothing to preview, so the list keeps its width as screens come and go. */}
      <PreviewPanel row={row} slug={funnel.slug} steps={steps} step={selected} />
    </div>
  );
}

/** Shown instead of the editor below `lg`: a list and a preview side by side need the room. */
function ComputerOnly() {
  return (
    <div className="flex flex-col items-center gap-5 pt-10 text-center lg:hidden">
      <Mascot mood="thinking" size={96} />
      <h1 className="text-[28px] leading-tight font-bold tracking-[-0.02em]">
        The funnel editor works on a computer
      </h1>
      <p className="text-muted">
        Open this page on a screen at least 1024 px wide to build and preview funnels.
      </p>
      <Link href="/admin/funnels" className="btn btn-primary">
        Back to the funnel list
      </Link>
    </div>
  );
}

/*
 * Pinned at exactly where the panel starts on page load, so it never moves: below the admin
 * header (SiteHeader is h-14 plus a 1 px border = 57 px, the same number the test run fits its
 * frame under, try/try-funnel.tsx) and the page's top padding. The 2rem here MUST match `pt-8` on
 * the page's <main> (page.tsx), and the 1rem of air below it (the height takes 3rem off) MUST
 * match its `lg:pb-4`: change them together. A sticky element can't leave its row, so with more
 * padding below, the page would scroll past the row's end and carry the preview up.
 */
const BELOW_HEADER =
  "sticky top-[calc(57px+env(safe-area-inset-top)+2rem)] h-[calc(100dvh-57px-env(safe-area-inset-top)-3rem)]";
/** Arrow keys move the splitter this far; with Shift, `BIG_STEP`. */
const STEP = 16;
const BIG_STEP = 64;

/**
 * The splitter and the preview panel right of the screen list. The panel's width is set by
 * dragging the splitter (or with its arrow keys) and remembered; the panel stays put while the
 * list scrolls and fits the window's height, so the preview never needs the page to scroll.
 */
function PreviewPanel({
  row,
  slug,
  steps,
  step,
}: {
  row: HTMLElement | null;
  slug: string;
  steps: FunnelStepDef[];
  /** The screen to preview; none while the funnel is empty. */
  step: FunnelStepDef | undefined;
}) {
  const ids = useId();
  const [device, setDevice] = useFunnelPreviewDevice();
  const { width: savedWidth, min, max, clamp, setWidth } = usePreviewWidth(row);
  // The drag under way; `width` is its latest width, read when it ends (a render may not have
  // happened since the last pointermove, so the state below can lag).
  const drag = useRef<{
    pointerId: number;
    startX: number;
    startWidth: number;
    width: number;
  } | null>(null);
  // The width while a drag is under way (null otherwise), shown live and written to storage once
  // the drag ends: a write per pointermove would also wake every listener on each one.
  const [dragWidth, setDragWidth] = useState<number | null>(null);
  const dragging = dragWidth !== null;
  // Clamped again on each render: the row can narrow mid-drag (a scrollbar appears) with no move.
  const width = dragWidth === null ? savedWidth : clamp(dragWidth);

  // While dragging, the whole page shows the resize cursor and selects no text, even where the
  // pointer runs ahead of the splitter.
  const setDragStyles = (on: boolean) => {
    const style = document.body.style;
    style.cursor = on ? "col-resize" : "";
    style.userSelect = on ? "none" : "";
    style.setProperty("-webkit-user-select", on ? "none" : "");
  };
  // Leaving the page mid-drag must not leave the page stuck in that state.
  useEffect(
    () => () => {
      if (drag.current) setDragStyles(false);
    },
    [],
  );
  // pointerup, pointercancel and lostpointercapture all end it: only the first one does anything.
  const endDrag = () => {
    const ended = drag.current;
    if (!ended) return;
    drag.current = null;
    if (ended.width !== ended.startWidth) setWidth(ended.width);
    setDragWidth(null);
    setDragStyles(false);
  };

  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startWidth: width,
      width,
    };
    setDragWidth(width);
    setDragStyles(true);
  };
  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const start = drag.current;
    if (!start || start.pointerId !== event.pointerId) return;
    // The panel is on the right: moving the splitter left makes it wider.
    start.width = clamp(start.startWidth + start.startX - event.clientX);
    setDragWidth(start.width);
  };
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const by = event.shiftKey ? BIG_STEP : STEP;
    const next =
      event.key === "ArrowLeft"
        ? width + by
        : event.key === "ArrowRight"
          ? width - by
          : event.key === "Home"
            ? min
            : event.key === "End"
              ? max
              : null;
    if (next === null) return;
    event.preventDefault();
    setWidth(next);
  };

  return (
    <>
      <div
        role="separator"
        aria-orientation="vertical"
        aria-label="Resize preview"
        aria-controls={`${ids}-panel`}
        aria-valuenow={width}
        aria-valuemin={min}
        aria-valuemax={max}
        tabIndex={0}
        onKeyDown={onKeyDown}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        onLostPointerCapture={endDrag}
        // A 24 px hit area around a 1 px line; touch-none so a touch drag resizes, not scrolls.
        className={`${BELOW_HEADER} group mx-2 flex w-6 shrink-0 cursor-col-resize touch-none justify-center rounded-full`}
      >
        <div
          className={`h-full w-px group-hover:bg-ink group-focus-visible:bg-ink ${dragging ? "bg-ink" : "bg-line-2"}`}
        />
      </div>
      <section
        id={`${ids}-panel`}
        aria-labelledby={`${ids}-heading`}
        style={{ width }}
        className={`${BELOW_HEADER} flex shrink-0 flex-col gap-3`}
      >
        <div className="flex flex-col gap-1">
          <div className="flex items-center justify-between gap-3">
            <h2 id={`${ids}-heading`} className="text-xl font-bold tracking-[-0.01em]">
              Preview
            </h2>
            <DeviceSwitch device={device} onChange={setDevice} className="flex gap-1" />
          </div>
          <p className="text-sm text-muted">Sample answers. Nothing is saved or sent.</p>
        </div>
        <div className="min-h-0 flex-1">
          {step ? (
            <ScreenPreview slug={slug} steps={steps} step={step} device={device} fitHeight />
          ) : (
            <div className="flex h-full items-center justify-center rounded-2xl border border-dashed border-line-2 p-6 text-center">
              <p className="text-sm text-muted">Add a screen to preview it here.</p>
            </div>
          )}
        </div>
      </section>
    </>
  );
}

function IconButton({
  ref,
  icon,
  label,
  disabled,
  onClick,
}: {
  ref?: (el: HTMLButtonElement | null) => void;
  icon: IconName;
  label: string;
  disabled?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      ref={ref}
      type="button"
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
      className="flex size-11 shrink-0 items-center justify-center rounded-full border border-line bg-card text-ink transition-colors hover:bg-card-2 disabled:opacity-40"
    >
      <Icon name={icon} className="size-5" />
    </button>
  );
}
