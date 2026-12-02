"use client";

import {
  FUNNEL_MAX_NODES,
  FUNNEL_INSIGHTS_DAYS,
  FunnelDraftDefinitionV2Schema,
  isRoutingNode,
  missingScreens,
  nodeExits,
  toV2,
  withDefaultVariants,
  type AdminFunnelDetailResponse,
  type AdminScreensResponse,
  type FunnelDefinitionV2,
  type FunnelInsightsDays,
} from "@speakup/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type MouseEvent,
  type PointerEvent,
} from "react";
import { createPortal } from "react-dom";
import { BackLink } from "@/components/back-link";
import { Dialog } from "@/components/dialog";
import { Icon } from "@/components/icons";
import { Mascot } from "@/components/mascot";
import { ApiClientError } from "@/lib/api";
import { useApi } from "@/lib/use-admin-api";
import { DeviceSwitch } from "./device-switch";
import type { GraphEditorProps } from "./graph/editor-props";
import { FunnelCanvas } from "./graph/funnel-canvas";
import { JsonDialog } from "./graph/json-dialog";
import { LibraryPanel, droppedScreen } from "./graph/library-panel";
import { addNode, arrangeIfOverlapping, autoLayout, screenShownFrom } from "./graph/model";
import { RoutingDialog } from "./graph/routing-dialog";
import { ScreenDialog } from "./graph/screen-dialog";
import { blankNode, insertAfter } from "./graph/templates-blank";
import { ThemeEditor } from "./graph/theme-editor";
import { screensKey } from "../screen-library";
import { useFunnelPreviewDevice } from "./preview-device";
import { usePreviewShown } from "./preview-shown";
import { usePreviewWidth } from "./preview-width";
import { useEditorFits, useFunnelPresence } from "./presence";
import { MissingScreens, usePublishGate } from "./publish-check";
import { ScreenPreview } from "./screen-preview";
import { VersionHistory, versionsKey } from "./version-history";

/** 44 px tap targets for every control here (design-system.md). */
const SMALL_BUTTON = "btn btn-sm min-h-11";
/**
 * The actions floating over the board: small, so the board keeps the room (the editor is for a
 * computer with a pointer, from 1024 px).
 */
const HUD_BUTTON = "btn btn-sm min-h-9 px-3 text-xs";

const detailKey = (slug: string) => ["admin-funnel", slug];

function errorText(error: unknown): string {
  if (error instanceof ApiClientError && error.status < 500) return error.message;
  return "Something went wrong. Please try again.";
}

/** The pop-ups over the board other than a screen's: the version history, or the funnel as JSON. */
type Modal = "versions" | "json";

/**
 * From `lg` up the editor is the whole window, over the admin header: the board and the preview,
 * with no header bar. The page itself never scrolls; the board pans and the preview scrolls
 * inside itself.
 */
const EDITOR_WINDOW = "lg:fixed lg:inset-0 lg:z-40 lg:flex";

/**
 * Funnel editor (funnel builder phase 4, brief §3.6): the funnel as a graph. The board edits the
 * screens and where each option leads; selecting a screen previews it, opening it (Enter or a
 * click on the selected screen, a double-click) edits it in a pop-up (content, questions and
 * routing, variations). Changes are saved as a v2 draft that visitors don't see until it's
 * published.
 */
export function FunnelEditor({ slug }: { slug: string }) {
  const api = useApi();
  const detail = useQuery({
    queryKey: detailKey(slug),
    queryFn: () => api.getAdminFunnel(slug),
    // A refetch with another admin's save would reset the graph under unsaved edits; writes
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
      <div data-editor className={`hidden flex-col bg-page ${EDITOR_WINDOW}`}>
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
      <BackLink href="/funnels">All funnels</BackLink>
    </div>
  );
}

/** Focus keys for the actions in the header. */
const PUBLISH = "action:publish";
const STATUS = "action:status";
const CONFIRM_DISCARD = "action:confirm-discard";
const DISCARD = "action:discard";
const ADD_SCREEN = "action:add-screen";
const THEME = "action:theme";

/**
 * The first screen, going from the start, where the funnel stops: one with an exit that leads
 * nowhere yet. Where a missing paywall goes when the funnel has none at all.
 */
export function firstOpenEnd(def: FunnelDefinitionV2): string | null {
  const seen = new Set<string>();
  const queue = Object.hasOwn(def.nodes, def.start) ? [def.start] : [];
  for (let id = queue.shift(); id !== undefined; id = queue.shift()) {
    if (seen.has(id)) continue;
    seen.add(id);
    const node = def.nodes[id];
    if (!node) continue;
    const edges = def.edges.filter((edge) => edge.from === id);
    if (nodeExits(node).some((exit) => !edges.some((edge) => edge.exit === exit))) return id;
    queue.push(...edges.map((edge) => edge.to));
  }
  return null;
}

function Editor({
  slug,
  detail,
  selectedId,
  onSelect: select,
  announce: setAnnouncement,
  initialFocus,
  focusAfterRemount,
}: {
  slug: string;
  detail: AdminFunnelDetailResponse;
  selectedId: string | null;
  onSelect: (id: string | null) => void;
  /** Read out by screen readers: what a save, publish or addition just did. */
  announce: (message: string) => void;
  initialFocus: string | null;
  focusAfterRemount: (key: string) => void;
}) {
  const api = useApi();
  const queryClient = useQueryClient();
  const ids = useId();
  const { funnel } = detail;
  // What's saved: the draft if there is one, else what visitors see. Either may be a v1 list
  // stored before graphs; the editor only works on graphs (and saves them). Variations saved by
  // phase 3 (rules, no default) get a default that changes nothing: wires pick variations now.
  // A draft laid out by the old card editor (rows 200 px apart) would draw phones on top of each
  // other: it's laid out again. Neither is an unsaved change until the admin edits something.
  const saved = useMemo(
    () => arrangeIfOverlapping(withDefaultVariants(toV2(detail.draft ?? detail.definition))),
    [detail],
  );
  const [definition, setDefinition] = useState<FunnelDefinitionV2>(saved);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  // The definition a Save was refused for: the message goes once the funnel changes.
  const [refusedSave, setRefusedSave] = useState<FunnelDefinitionV2 | null>(null);
  // The screen open in the pop-up, and the other pop-up open, if any.
  const [editing, setEditing] = useState<string | null>(null);
  const [modal, setModal] = useState<Modal | null>(null);
  // The screen library, on the left of the board (closed until "Add screen").
  const [libraryOpen, setLibraryOpen] = useState(false);
  // The theme panel, beside the library: open while the board redraws in each change.
  const [themeOpen, setThemeOpen] = useState(false);
  // The Insights overlay: off, or on over the last 7, 30 or 90 days.
  const [insightsOn, setInsightsOn] = useState(false);
  const [insightsDays, setInsightsDays] = useState<FunnelInsightsDays>(30);
  const insights = useQuery({
    queryKey: ["funnel-insights", slug, insightsDays],
    queryFn: () => api.getFunnelInsights(slug, insightsDays),
    enabled: insightsOn,
    // Counts move slowly; a minute old is fresh enough while the admin looks at the board.
    staleTime: 60_000,
  });
  // The row of canvas, splitter and preview: the preview's width limits come from its
  // width. Held in state, not a ref: the panel measures it in a layout effect, which runs before
  // this parent's refs are attached.
  const [row, setRow] = useState<HTMLDivElement | null>(null);

  const dirty = JSON.stringify(definition) !== JSON.stringify(saved);
  const has = (id: string | null): id is string =>
    id !== null && Object.hasOwn(definition.nodes, id);
  const selected = has(selectedId) ? selectedId : null;
  // The preview shows the selected screen, else the first one; for a router or a split (no
  // UI), the screen it leads to first.
  const picked = selected ?? (has(definition.start) ? definition.start : null);
  const shown = picked === null ? null : (screenShownFrom(definition, picked) ?? null);
  // The node open in a pop-up: a router or split has its own.
  const editingNode = editing !== null && has(editing) ? definition.nodes[editing] : undefined;

  // Every action that hides its own button would drop keyboard focus to <body>: put it on the
  // control that comes next. A plain Map held in state (never replaced), so ref callbacks can fill
  // it during commit.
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
  const registerKey = (key: string) => (el: HTMLElement | null) => {
    if (el) controls.set(key, el);
    else controls.delete(key);
  };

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
    // The screen library lists saved screens: a save can add, rename or remove some.
    void queryClient.invalidateQueries({ queryKey: screensKey });
  };
  const save = useMutation({
    // Sent with the state it was loaded at, so a save made elsewhere meanwhile is refused (409).
    mutationFn: () => api.saveFunnelDraft(slug, definition, funnel.updatedAt),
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

  // Save is always offered, and a half-built funnel saves: no sign-up yet, a screen nothing leads
  // to yet, an exit not connected yet (publishing refuses those, "Fix to publish"). Only a draft
  // whose structure the API would refuse ("Fix to save") isn't sent.
  const requestSave = () => {
    if (FunnelDraftDefinitionV2Schema.safeParse(definition).success) {
      setRefusedSave(null);
      save.mutate();
    } else {
      setRefusedSave(definition);
    }
  };

  // Publish checks the saved draft, which is what goes live: sign-up on every path is required, a
  // paywall is offered. [Add paywall] only edits the graph; the admin saves and publishes as usual.
  // With the default variation added, as the editor shows it and the API publishes it.
  const savedDraft = useMemo(
    () => (detail.draft ? withDefaultVariants(toV2(detail.draft)) : null),
    [detail.draft],
  );
  const { requestPublish, dialog } = usePublishGate({
    slug,
    definition: savedDraft ?? saved,
    onPublish: () => publish.mutate(),
    onAddPaywall: () => {
      const paywall = Object.keys(definition.nodes).find(
        (id) => definition.nodes[id]?.template === "paywall",
      );
      if (paywall !== undefined) {
        select(paywall);
        setAnnouncement("Save, then publish.");
        return;
      }
      // At the end of the first path without one, so that path gets it.
      const end =
        missingScreens(definition)
          .find(({ type }) => type === "paywall")
          ?.paths[0]?.at(-1) ?? firstOpenEnd(definition);
      const added = insertAfter(definition, blankNode(definition, "paywall"), end ?? selected);
      setDefinition(added.def);
      select(added.id);
      setAnnouncement("Added the paywall. Save, then publish.");
    },
  });

  const graphProps: GraphEditorProps = {
    definition,
    onChange: setDefinition,
    selectedId: selected,
    onSelect: select,
  };

  // FunnelEditor's wrapper hides it below `lg` and makes it the whole window from there: the board,
  // with the funnel's name and actions floating over its top-left corner, and the preview.
  return (
    <div ref={setRow} className="flex min-h-0 w-full flex-1">
      {libraryOpen && (
        <LibraryPanel
          slug={funnel.slug}
          graph={graphProps}
          onClose={() => {
            setLibraryOpen(false);
            focusNext(ADD_SCREEN);
          }}
        />
      )}
      {themeOpen && (
        <ThemeEditor
          definition={definition}
          onChange={setDefinition}
          onClose={() => {
            setThemeOpen(false);
            focusNext(THEME);
          }}
        />
      )}
      <section aria-label="Funnel graph" className="relative min-w-0 flex-1">
        <FunnelCanvas
          {...graphProps}
          slug={funnel.slug}
          onOpen={setEditing}
          insights={insightsOn ? (insights.data ?? null) : null}
          onDropScreen={(data, at) => {
            if (Object.keys(definition.nodes).length >= FUNNEL_MAX_NODES) return;
            const screens = queryClient.getQueryData<AdminScreensResponse>(screensKey)?.screens;
            const node = droppedScreen(definition, data, screens);
            if (!node) return;
            const added = addNode(definition, node, { at });
            setDefinition(added.def);
            select(added.id);
            setAnnouncement("Screen added. Connect it, then save.");
          }}
        />
        <div className="pointer-events-none absolute top-3 left-3 z-10 flex max-w-[calc(100%-24rem)] flex-col items-start gap-1.5">
          <div className="pointer-events-auto flex flex-wrap items-center gap-x-3 gap-y-1.5 rounded-2xl bg-page/85 py-1 pr-1 pl-2 backdrop-blur-sm">
            <Link
              href="/funnels"
              onClick={confirmLeave}
              className="link inline-flex min-h-9 items-center gap-1 text-xs font-bold"
            >
              <Icon name="arrowLeft" className="size-3.5" />
              All funnels
            </Link>
            <div className="flex min-w-0 items-baseline gap-1.5 text-xs text-muted">
              <h1 className="truncate text-sm font-bold text-ink">{funnel.name}</h1>
              <span className="whitespace-nowrap">
                /f/{funnel.slug} · {funnel.status === "live" ? "Live" : "Draft"} · visitors see
                version {funnel.version}
              </span>
            </div>
            <div role="group" aria-label="Funnel actions" className="flex flex-wrap gap-1.5">
              {dirty && (
                <button
                  type="button"
                  aria-label="Save draft"
                  className={`${HUD_BUTTON} btn-primary`}
                  disabled={busy}
                  onClick={requestSave}
                >
                  Save
                </button>
              )}
              {!dirty && detail.draft && (
                <button
                  ref={registerKey(PUBLISH)}
                  type="button"
                  aria-label="Publish to visitors"
                  className={`${HUD_BUTTON} btn-primary`}
                  disabled={busy}
                  onClick={requestPublish}
                >
                  Publish
                </button>
              )}
              <Link
                href={`/funnels/${funnel.slug}/try`}
                onClick={confirmLeave}
                aria-describedby={`${ids}-status`}
                className={`${HUD_BUTTON} btn-secondary`}
              >
                Try it
              </Link>
              <button
                type="button"
                className={`${HUD_BUTTON} btn-secondary`}
                onClick={() => setModal("versions")}
              >
                Versions
              </button>
              <button
                type="button"
                aria-pressed={insightsOn}
                className={`${HUD_BUTTON} ${insightsOn ? "btn-primary" : "btn-secondary"}`}
                onClick={() => setInsightsOn((on) => !on)}
              >
                <Icon name="chart" className="size-3.5" />
                Insights
              </button>
              <button
                type="button"
                className={`${HUD_BUTTON} btn-secondary`}
                onClick={() => setModal("json")}
              >
                JSON
              </button>
              <button
                type="button"
                className={`${HUD_BUTTON} btn-secondary`}
                onClick={() => {
                  // The whole board laid out again: an edit like any other (Save, or undo it).
                  setDefinition(autoLayout(definition));
                  setAnnouncement("Screens arranged. Save to keep it.");
                }}
              >
                Arrange
              </button>
              <button
                ref={registerKey(ADD_SCREEN)}
                type="button"
                aria-expanded={libraryOpen}
                className={`${HUD_BUTTON} ${libraryOpen ? "btn-primary" : "btn-secondary"}`}
                onClick={() => setLibraryOpen((open) => !open)}
              >
                <Icon name="plus" className="size-3.5" />
                Add screen
              </button>
              <button
                ref={registerKey(THEME)}
                type="button"
                aria-expanded={themeOpen}
                className={`${HUD_BUTTON} ${themeOpen ? "btn-primary" : "btn-secondary"}`}
                onClick={() => setThemeOpen((open) => !open)}
              >
                <Icon name="sliders" className="size-3.5" />
                Theme
              </button>
              {dirty && (
                <button
                  type="button"
                  className={`${HUD_BUTTON} btn-secondary`}
                  disabled={busy}
                  onClick={() => {
                    setDefinition(saved);
                    setRefusedSave(null);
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
                  className={`${HUD_BUTTON} btn-secondary`}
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
          </div>
          <p
            ref={registerKey(STATUS)}
            id={`${ids}-status`}
            tabIndex={-1}
            className="pointer-events-auto rounded-lg bg-page/85 px-2 text-xs text-muted"
          >
            {dirty
              ? "You have unsaved changes. Try it uses the saved screens."
              : detail.draft
                ? `Changes saved but not published. Visitors still see version ${funnel.version}.`
                : detail.draftInvalid
                  ? "Saved changes no longer pass today’s checks, so they can’t be shown or published. Discard them, or save new ones."
                  : "No unpublished changes."}
          </p>
          {confirmDiscard && (
            <div
              className="pointer-events-auto flex flex-wrap items-center gap-2 rounded-2xl bg-card p-2 shadow-soft-sm"
              role="group"
              aria-label="Discard"
            >
              <p className="px-1 text-xs font-medium">
                Throw away the saved changes and go back to version {funnel.version}?
              </p>
              <button
                ref={registerKey(CONFIRM_DISCARD)}
                type="button"
                className={`${HUD_BUTTON} btn-primary`}
                disabled={busy}
                onClick={() => discard.mutate()}
              >
                Discard
              </button>
              <button
                type="button"
                className={`${HUD_BUTTON} btn-secondary`}
                onClick={() => {
                  setConfirmDiscard(false);
                  focusNext(DISCARD);
                }}
              >
                Keep them
              </button>
            </div>
          )}
          {refusedSave === definition && (
            <p
              role="alert"
              className="pointer-events-auto rounded-lg bg-card px-2 py-1 text-xs font-medium text-danger shadow-soft-sm"
            >
              Can’t save yet: fix the problems marked “Fix to save” on the board first.
            </p>
          )}
          {failed && (
            <p
              role="alert"
              className="pointer-events-auto rounded-lg bg-card px-2 py-1 text-xs font-medium text-danger shadow-soft-sm"
            >
              {errorText(failed)}
            </p>
          )}
          {insightsOn && (
            <InsightsBar
              days={insightsDays}
              onDays={setInsightsDays}
              state={
                insights.isPending
                  ? "loading"
                  : insights.isError
                    ? errorText(insights.error)
                    : `${insights.data.sessions} ${insights.data.sessions === 1 ? "visitor" : "visitors"} since ${new Date(insights.data.since).toLocaleDateString()}`
              }
            />
          )}
          <div className="pointer-events-auto">
            <MissingScreens definition={definition} />
          </div>
        </div>
      </section>
      {/* Shown even with nothing to preview, so the board keeps its width as screens come and go. */}
      <PreviewPanel row={row} slug={funnel.slug} definition={definition} nodeId={shown} />
      {/*
       * Painted from <body>, outside FunnelEditor's `hidden lg:flex` wrapper: if the window
       * shrank below lg while it's open, a modal inside it would vanish and leave the page inert.
       * The state stays here; `dialog` is null until Publish asks, so the server never renders it.
       */}
      {dialog && createPortal(dialog, document.body)}
      {editing !== null &&
        editingNode &&
        isRoutingNode(editingNode) &&
        createPortal(
          <RoutingDialog
            definition={definition}
            onChange={setDefinition}
            nodeId={editing}
            onClose={() => setEditing(null)}
          />,
          document.body,
        )}
      {editing !== null &&
        editingNode &&
        !isRoutingNode(editingNode) &&
        createPortal(
          <ScreenDialog
            slug={funnel.slug}
            definition={definition}
            onChange={setDefinition}
            nodeId={editing}
            onClose={() => setEditing(null)}
          />,
          document.body,
        )}
      {modal === "json" &&
        createPortal(
          <JsonDialog
            definition={definition}
            onApply={(next) => {
              setDefinition(next);
              setModal(null);
              setAnnouncement("JSON applied. Save to keep it.");
            }}
            onClose={() => setModal(null)}
          />,
          document.body,
        )}
      {modal === "versions" &&
        createPortal(
          <Dialog open onClose={() => setModal(null)} title="Versions">
            <VersionHistory
              slug={funnel.slug}
              expectedUpdatedAt={funnel.updatedAt}
              dirty={dirty}
              onRolledBack={(data) => {
                focusAfterRemount(STATUS);
                onServerState(data);
                void queryClient.invalidateQueries({ queryKey: versionsKey(slug) });
                setAnnouncement(`Rolled back. Visitors now see version ${data.funnel.version}.`);
              }}
            />
            <button type="button" className="btn btn-secondary" onClick={() => setModal(null)}>
              Close
            </button>
          </Dialog>,
          document.body,
        )}
    </div>
  );
}

/**
 * While Insights is on: the range, how many visitors it covers (or that it's loading, or why it
 * failed), and how a visitor is counted.
 */
function InsightsBar({
  days,
  onDays,
  state,
}: {
  days: FunnelInsightsDays;
  onDays: (days: FunnelInsightsDays) => void;
  state: string;
}) {
  const id = useId();
  return (
    <div
      role="group"
      aria-label="Insights"
      className="pointer-events-auto flex max-w-xl flex-col gap-1 rounded-2xl bg-card px-3 py-2 text-xs shadow-soft-sm"
    >
      <div className="flex flex-wrap items-center gap-2">
        <label htmlFor={id} className="font-bold">
          Insights for
        </label>
        <select
          id={id}
          value={days}
          onChange={(e) => {
            const picked = FUNNEL_INSIGHTS_DAYS.find((d) => String(d) === e.target.value);
            if (picked) onDays(picked);
          }}
          className="min-h-9 rounded-lg border border-line-2 bg-card px-2 text-xs text-ink"
        >
          {FUNNEL_INSIGHTS_DAYS.map((d) => (
            <option key={d} value={d}>
              the last {d} days
            </option>
          ))}
        </select>
        <span role="status" className="text-muted">
          {state === "loading" ? "Loading…" : state}
        </span>
      </div>
      <p className="text-muted">
        Counts are visitors, on every screen and wire. A visitor who went back and took another way
        counts once on each screen.
      </p>
    </div>
  );
}

/** Shown instead of the editor below `lg`: a canvas, a panel and a preview need the room. */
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
      <Link href="/funnels" className="btn btn-primary">
        Back to the funnel list
      </Link>
    </div>
  );
}

/** Arrow keys move the splitter this far; with Shift, `BIG_STEP`. */
const STEP = 16;
const BIG_STEP = 64;

/**
 * The splitter and the preview panel right of the canvas. The panel's width is set by dragging
 * the splitter (or with its arrow keys) and remembered; it fills the editor's height, so the
 * preview is always fully visible.
 */
function PreviewPanel({
  row,
  slug,
  definition,
  nodeId,
}: {
  row: HTMLElement | null;
  slug: string;
  definition: FunnelDefinitionV2;
  /** The screen to preview; none while the funnel is empty. */
  nodeId: string | null;
}) {
  const ids = useId();
  const [device, setDevice] = useFunnelPreviewDevice();
  // Hidden with the arrow tab on its edge, and remembered (preview-shown.ts).
  const [open, setOpen] = usePreviewShown();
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
    <div className="relative flex h-full shrink-0 bg-card">
      {/* Over the board's right edge, so it stays reachable while the preview is hidden. */}
      <button
        type="button"
        aria-label={open ? "Hide preview" : "Show preview"}
        title={open ? "Hide preview" : "Show preview"}
        aria-expanded={open}
        aria-controls={open ? `${ids}-panel` : undefined}
        onClick={() => setOpen(!open)}
        className="absolute top-1/2 right-full z-10 flex h-14 w-6 -translate-y-1/2 items-center justify-center rounded-l-xl border border-r-0 border-line bg-card text-ink shadow-soft-sm hover:bg-card-2"
      >
        <Icon name={open ? "chevronRight" : "chevronLeft"} className="size-4" strokeWidth={2.4} />
      </button>
      {open && (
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
            className="group mx-2 flex w-6 shrink-0 cursor-col-resize touch-none justify-center rounded-full"
          >
            <div
              className={`h-full w-px group-hover:bg-ink group-focus-visible:bg-ink ${dragging ? "bg-ink" : "bg-line-2"}`}
            />
          </div>
          <section
            id={`${ids}-panel`}
            aria-labelledby={`${ids}-heading`}
            style={{ width }}
            className="flex h-full shrink-0 flex-col gap-3 py-4 pr-4"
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
              {nodeId !== null ? (
                <ScreenPreview
                  slug={slug}
                  definition={definition}
                  nodeId={nodeId}
                  device={device}
                  fitHeight
                />
              ) : (
                <div className="flex h-full items-center justify-center rounded-2xl border border-dashed border-line-2 p-6 text-center">
                  <p className="text-sm text-muted">Add a screen to preview it here.</p>
                </div>
              )}
            </div>
          </section>
        </>
      )}
    </div>
  );
}
