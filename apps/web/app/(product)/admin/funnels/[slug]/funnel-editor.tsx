"use client";

import {
  FUNNEL_SCREEN_LIBRARY,
  FunnelDraftDefinitionV2Schema,
  funnelQuestions,
  missingScreens,
  nodeExits,
  stepToNode,
  toV2,
  withDefaultVariants,
  type AdminFunnelDetailResponse,
  type FunnelDefinitionV2,
  type FunnelStepDef,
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
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import { BackLink } from "@/components/back-link";
import { Icon } from "@/components/icons";
import { Mascot } from "@/components/mascot";
import { ApiClientError } from "@/lib/api";
import { useApi } from "@/lib/use-api";
import { DeviceSwitch } from "./device-switch";
import type { GraphEditorProps } from "./graph/editor-props";
import { FunnelCanvas } from "./graph/funnel-canvas";
import { QuestionSettings } from "./graph/question-settings";
import { ScreenInspector } from "./graph/screen-inspector";
import { TemplatePicker, blankNode, insertAfter } from "./graph/template-picker";
import { VariantsEditor } from "./graph/variants-editor";
import { useFunnelPreviewDevice } from "./preview-device";
import { usePreviewWidth } from "./preview-width";
import { useEditorFits, useFunnelPresence } from "./presence";
import { MissingScreens, usePublishGate } from "./publish-check";
import { ScreenGallery } from "./screen-gallery";
import { ScreenPreview } from "./screen-preview";
import { VersionHistory, versionsKey } from "./version-history";

/** 44 px tap targets for every control here (design-system.md). */
const SMALL_BUTTON = "btn btn-sm min-h-11";

const detailKey = (slug: string) => ["admin-funnel", slug];

function errorText(error: unknown): string {
  if (error instanceof ApiClientError && error.status < 500) return error.message;
  return "Something went wrong. Please try again.";
}

/**
 * The side panel beside the canvas: the selected screen's settings, adding screens, or the
 * version history.
 */
export type SidePanel = "screen" | "add" | "versions";

/**
 * The editor fills the window below the admin header: the page's `pt-8` (2rem) above it and
 * `lg:pb-4` (1rem) below it (page.tsx) are the 3rem taken off; change them together. The page
 * itself never scrolls, so the canvas, the side panel and the preview stay put, each scrolling
 * inside itself.
 */
const EDITOR_HEIGHT = "lg:h-[calc(100dvh-57px-env(safe-area-inset-top)-3rem)]";

/**
 * Funnel editor (funnel builder phase 4, brief §3.6): the funnel as a graph. The canvas edits the
 * screens and where each exit leads; the side panel edits the selected screen (content, questions
 * and routing, variants) or adds screens; the preview shows the selected screen as visitors see
 * it. Changes are saved as a v2 draft that visitors don't see until it's published.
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
  const [panel, setPanel] = useState<SidePanel | null>(null);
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
      <div data-editor className={`hidden flex-col gap-4 lg:flex ${EDITOR_HEIGHT}`}>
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
            panel={panel}
            onPanel={setPanel}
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

/** Focus keys for the actions in the header. */
const PUBLISH = "action:publish";
const STATUS = "action:status";
const CONFIRM_DISCARD = "action:confirm-discard";
const DISCARD = "action:discard";

/** The library screens whose questions this funnel already asks (a question is asked once). */
export function askedLibraryScreens(
  def: FunnelDefinitionV2,
  library: readonly FunnelStepDef[],
): Set<string> {
  const asked = new Set(funnelQuestions(def).map((info) => info.question.key));
  const keysOf = (step: FunnelStepDef): string[] => {
    const node = stepToNode(step);
    switch (node.template) {
      case "single_choice":
      case "multi_choice":
      case "slider":
        return [node.content.question.key];
      case "loader_with_questions":
        return node.content.questions.map((q) => q.question.key);
      default:
        return [];
    }
  };
  return new Set(
    library.filter((step) => keysOf(step).some((key) => asked.has(key))).map((s) => s.id),
  );
}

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
  onSelect,
  panel,
  onPanel,
  announce: setAnnouncement,
  initialFocus,
  focusAfterRemount,
}: {
  slug: string;
  detail: AdminFunnelDetailResponse;
  selectedId: string | null;
  onSelect: (id: string | null) => void;
  panel: SidePanel | null;
  onPanel: (panel: SidePanel | null) => void;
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
  const saved = useMemo(
    () => withDefaultVariants(toV2(detail.draft ?? detail.definition)),
    [detail],
  );
  const [definition, setDefinition] = useState<FunnelDefinitionV2>(saved);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  // The definition a Save was refused for: the message goes once the funnel changes.
  const [refusedSave, setRefusedSave] = useState<FunnelDefinitionV2 | null>(null);
  // Which variant the preview shows, for the screen it was picked on.
  const [previewing, setPreviewing] = useState<{ id: string | null; variant: string | null }>({
    id: null,
    variant: null,
  });
  // The row of canvas, side panel, splitter and preview: the preview's width limits come from its
  // width. Held in state, not a ref: the panel measures it in a layout effect, which runs before
  // this parent's refs are attached.
  const [row, setRow] = useState<HTMLDivElement | null>(null);

  const dirty = JSON.stringify(definition) !== JSON.stringify(saved);
  const has = (id: string | null): id is string =>
    id !== null && Object.hasOwn(definition.nodes, id);
  const selected = has(selectedId) ? selectedId : null;
  // The preview shows the selected screen, else the first one.
  const shown = selected ?? (has(definition.start) ? definition.start : null);
  const variant = previewing.id === selected ? previewing.variant : null;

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

  /** Selecting a screen opens its settings, unless the side panel shows something else. */
  const select = (id: string | null) => {
    onSelect(id);
    if (id !== null && panel === null) onPanel("screen");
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
  const savedDraft = useMemo(() => (detail.draft ? toV2(detail.draft) : null), [detail.draft]);
  const { requestPublish, dialog } = usePublishGate({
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

  // FunnelEditor's wrapper hides it below `lg`. The title and actions on top, then the row of
  // canvas, side panel and preview filling the rest of the window.
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-4">
      <div className="flex shrink-0 flex-wrap items-start justify-between gap-x-8 gap-y-3">
        <div className="flex min-w-0 flex-col gap-1">
          <Link
            href="/admin/funnels"
            onClick={confirmLeave}
            className="link -my-3 inline-flex min-h-11 w-fit items-center gap-1.5 text-sm font-bold"
          >
            <Icon name="arrowLeft" className="size-4" />
            All funnels
          </Link>
          <h1 className="text-[28px] leading-tight font-bold tracking-[-0.02em] break-words">
            {funnel.name}
          </h1>
          <p className="text-sm text-muted">
            /f/{funnel.slug} · {funnel.status === "live" ? "Live" : "Draft"} · visitors see version{" "}
            {funnel.version}
          </p>
        </div>
        <div className="flex min-w-0 flex-col items-end gap-2">
          <div className="flex flex-wrap items-center justify-end gap-3">
            <Link
              href={`/admin/funnels/${funnel.slug}/try`}
              onClick={confirmLeave}
              aria-describedby={`${ids}-status`}
              className={`${SMALL_BUTTON} btn-secondary`}
            >
              Try it
            </Link>
            {/* With the side panel open, its own tabs do these. */}
            {panel === null && (
              <>
                <button
                  type="button"
                  className={`${SMALL_BUTTON} btn-secondary`}
                  onClick={() => onPanel("add")}
                >
                  <Icon name="plus" className="size-4" />
                  Add screens
                </button>
                <button
                  type="button"
                  className={`${SMALL_BUTTON} btn-secondary`}
                  onClick={() => onPanel("versions")}
                >
                  Versions
                </button>
              </>
            )}
            {dirty && (
              <button
                type="button"
                className={`${SMALL_BUTTON} btn-secondary`}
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
            {dirty && (
              <button
                type="button"
                className={`${SMALL_BUTTON} btn-primary`}
                disabled={busy}
                onClick={requestSave}
              >
                Save draft
              </button>
            )}
            {!dirty && detail.draft && (
              <button
                ref={registerKey(PUBLISH)}
                type="button"
                className={`${SMALL_BUTTON} btn-primary`}
                disabled={busy}
                onClick={requestPublish}
              >
                Publish to visitors
              </button>
            )}
          </div>
          <p
            ref={registerKey(STATUS)}
            id={`${ids}-status`}
            tabIndex={-1}
            className="text-right text-sm text-muted"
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
              className="flex flex-wrap items-center justify-end gap-3"
              role="group"
              aria-label="Discard"
            >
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
          {refusedSave === definition && (
            <p role="alert" className="text-right text-sm font-medium text-danger">
              Can’t save yet: fix the problems marked “Fix to save” on the canvas first.
            </p>
          )}
          {failed && (
            <p role="alert" className="text-right text-sm font-medium text-danger">
              {errorText(failed)}
            </p>
          )}
        </div>
      </div>
      <MissingScreens definition={definition} />

      <div ref={setRow} className="flex min-h-0 flex-1">
        <div className="flex min-w-0 flex-1 gap-3">
          <section
            aria-label="Funnel graph"
            className="min-w-0 flex-1 overflow-hidden rounded-2xl border border-line"
          >
            <FunnelCanvas {...graphProps} slug={funnel.slug} />
          </section>
          {panel !== null && (
            <SidePanelView
              panel={panel}
              onPanel={onPanel}
              slug={funnel.slug}
              graph={graphProps}
              history={
                <VersionHistory
                  slug={funnel.slug}
                  expectedUpdatedAt={funnel.updatedAt}
                  dirty={dirty}
                  onRolledBack={(data) => {
                    focusAfterRemount(STATUS);
                    onServerState(data);
                    void queryClient.invalidateQueries({ queryKey: versionsKey(slug) });
                    setAnnouncement(
                      `Rolled back. Visitors now see version ${data.funnel.version}.`,
                    );
                  }}
                />
              }
              previewVariant={variant}
              onPreviewVariant={(id) => setPreviewing({ id: selected, variant: id })}
            />
          )}
        </div>
        {/* Shown even with nothing to preview, so the canvas keeps its width as screens come and go. */}
        <PreviewPanel
          row={row}
          slug={funnel.slug}
          definition={definition}
          nodeId={shown}
          variant={variant}
        />
      </div>
      {/*
       * Painted from <body>, outside FunnelEditor's `hidden lg:flex` wrapper: if the window
       * shrank below lg while it's open, a modal inside it would vanish and leave the page inert.
       * The state stays here; `dialog` is null until Publish asks, so the server never renders it.
       */}
      {dialog && createPortal(dialog, document.body)}
    </div>
  );
}

/**
 * The side panel: the selected screen's content, questions and routing, and variants; or the
 * screens that can be added (blank templates, and the default funnel's ready-made screens).
 */
function SidePanelView({
  panel,
  onPanel,
  slug,
  graph,
  history,
  previewVariant,
  onPreviewVariant,
}: {
  panel: SidePanel;
  onPanel: (panel: SidePanel | null) => void;
  slug: string;
  graph: GraphEditorProps;
  /** The version history, shown on the Versions tab. */
  history: ReactNode;
  previewVariant: string | null;
  onPreviewVariant: (id: string | null) => void;
}) {
  const ids = useId();
  const [galleryOpen, setGalleryOpen] = useState(false);
  const { definition, onChange, selectedId, onSelect } = graph;
  const tab = (value: SidePanel, label: string) => (
    <button
      type="button"
      aria-pressed={panel === value}
      onClick={() => onPanel(value)}
      className={`${SMALL_BUTTON} ${panel === value ? "btn-primary" : "btn-secondary"}`}
    >
      {label}
    </button>
  );
  return (
    <aside
      aria-label={PANEL_NAMES[panel]}
      className="flex w-80 shrink-0 flex-col overflow-hidden rounded-2xl border border-line bg-card"
    >
      <div className="flex items-center gap-2 border-b border-line p-2">
        {tab("screen", "Screen")}
        {tab("add", "Add screens")}
        {tab("versions", "Versions")}
        <button
          type="button"
          aria-label="Close the panel"
          onClick={() => onPanel(null)}
          className="ml-auto flex size-11 shrink-0 items-center justify-center rounded-full text-ink hover:bg-card-2"
        >
          <Icon name="close" className="size-5" />
        </button>
      </div>
      <div className="flex min-h-0 flex-1 flex-col gap-6 overflow-y-auto p-4">
        {panel === "versions" ? (
          history
        ) : panel === "screen" ? (
          selectedId === null ? (
            <p className="text-sm text-muted">Select a screen on the canvas to edit it.</p>
          ) : (
            <>
              <ScreenInspector {...graph} />
              <PanelSection title="Question and routing">
                <QuestionSettings {...graph} />
              </PanelSection>
              <PanelSection title="Content variants">
                <VariantsEditor
                  {...graph}
                  previewVariant={previewVariant}
                  onPreviewVariant={onPreviewVariant}
                />
              </PanelSection>
            </>
          )
        ) : (
          <>
            <TemplatePicker {...graph} />
            <PanelSection title="Ready-made screens">
              <p className="text-xs text-muted">
                The default funnel’s screens, with their copy, added like a new screen.
              </p>
              <button
                type="button"
                className={`${SMALL_BUTTON} btn-secondary w-fit`}
                aria-expanded={galleryOpen}
                aria-controls={`${ids}-gallery`}
                onClick={() => setGalleryOpen((open) => !open)}
              >
                {galleryOpen ? "Hide them" : "Show them"}
              </button>
              {/* Every screen is rendered live: only while it's open. */}
              {galleryOpen && (
                <div id={`${ids}-gallery`}>
                  <ScreenGallery
                    slug={slug}
                    inFunnel={askedLibraryScreens(definition, FUNNEL_SCREEN_LIBRARY)}
                    onAdd={(step) => {
                      const added = insertAfter(definition, stepToNode(step), selectedId);
                      onChange(added.def);
                      onSelect(added.id);
                    }}
                  />
                </div>
              )}
            </PanelSection>
          </>
        )}
      </div>
    </aside>
  );
}

const PANEL_NAMES: Record<SidePanel, string> = {
  screen: "Screen settings",
  add: "Add screens",
  versions: "Versions",
};

function PanelSection({ title, children }: { title: string; children: ReactNode }) {
  const id = useId();
  return (
    <section aria-labelledby={id} className="flex flex-col gap-3 border-t border-line pt-5">
      <h2 id={id} className="text-base font-bold">
        {title}
      </h2>
      {children}
    </section>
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
      <Link href="/admin/funnels" className="btn btn-primary">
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
  variant,
}: {
  row: HTMLElement | null;
  slug: string;
  definition: FunnelDefinitionV2;
  /** The screen to preview; none while the funnel is empty. */
  nodeId: string | null;
  variant: string | null;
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

  const node =
    nodeId !== null && Object.hasOwn(definition.nodes, nodeId)
      ? definition.nodes[nodeId]
      : undefined;
  const shownVariant = node?.variants?.some((v) => v.id === variant) ? variant : null;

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
        className="flex shrink-0 flex-col gap-3"
      >
        <div className="flex flex-col gap-1">
          <div className="flex items-center justify-between gap-3">
            <h2 id={`${ids}-heading`} className="text-xl font-bold tracking-[-0.01em]">
              Preview
            </h2>
            <DeviceSwitch device={device} onChange={setDevice} className="flex gap-1" />
          </div>
          <p className="text-sm text-muted">
            {shownVariant
              ? `Variant “${shownVariant}”, with sample answers. Nothing is saved or sent.`
              : "Sample answers. Nothing is saved or sent."}
          </p>
        </div>
        <div className="min-h-0 flex-1">
          {nodeId !== null ? (
            <ScreenPreview
              slug={slug}
              definition={definition}
              nodeId={nodeId}
              variant={shownVariant}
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
  );
}
