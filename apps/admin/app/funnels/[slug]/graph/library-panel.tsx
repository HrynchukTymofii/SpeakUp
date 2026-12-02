"use client";

import {
  FUNNEL_MAX_NODES,
  FUNNEL_TEMPLATE_IDS,
  type AdminScreen,
  type FunnelDefinitionV2,
  type FunnelScreenNodeDef,
  type FunnelTemplateId,
} from "@speakup/shared";
import { useId, useMemo, useState, type DragEvent, type ReactNode } from "react";
import { Icon } from "@/components/icons";
import { LazyMount, LibraryThumb, StarButton, useScreenLibrary } from "../../screen-library";
import type { GraphEditorProps } from "./editor-props";
import { LIBRARY_DRAG_TYPE, copyScreen, filterScreens, screenKey } from "./library";
import { ScreenThumb } from "./screen-thumb";
import { TEMPLATE_GROUPS, TEMPLATE_PURPOSE, blankNode, insertAfter } from "./templates-blank";
import { TEMPLATE_INFO, nodeTitle } from "./templates";
import { THUMB_HEIGHT, THUMB_WIDTH } from "./thumb-size";

/** What's dragged: a blank template, or a library screen by its key (`slug/nodeId`). */
type DragPayload = { template: FunnelTemplateId } | { screen: string };

/** How wide a screen is drawn in the panel. */
const ENTRY_WIDTH = 72;
const ENTRY_HEIGHT = Math.round((ENTRY_WIDTH * THUMB_HEIGHT) / THUMB_WIDTH);

/**
 * The screen a drop on the board adds to `def`: a blank one of the dragged template, or a copy of
 * the dragged library screen. Null for anything else (another app's drag, a screen no longer
 * listed).
 */
export function droppedScreen(
  def: FunnelDefinitionV2,
  data: string,
  screens: readonly AdminScreen[] | undefined,
): FunnelScreenNodeDef | null {
  let payload: unknown;
  try {
    payload = JSON.parse(data);
  } catch {
    return null;
  }
  if (typeof payload !== "object" || payload === null) return null;
  if ("template" in payload && typeof payload.template === "string") {
    const template = FUNNEL_TEMPLATE_IDS.find((id) => id === payload.template);
    return template === undefined ? null : (blankNode(def, template) as FunnelScreenNodeDef);
  }
  if ("screen" in payload && typeof payload.screen === "string") {
    const found = screens?.find((s) => screenKey(s) === payload.screen);
    return found ? copyScreen(def, found.node) : null;
  }
  return null;
}

const dragWith = (payload: DragPayload) => (event: DragEvent) => {
  event.dataTransfer.setData(LIBRARY_DRAG_TYPE, JSON.stringify(payload));
  event.dataTransfer.effectAllowed = "copy";
};

type Tab = "templates" | "screens";

/**
 * The screen library, Canva-style, on the left of the board (brief §3.6a): a search bar and two
 * tabs, Templates (a blank screen of each template) and Screens (every funnel's screens, starred
 * first). Each entry is its real screen drawn small. Click one to add it after the selected screen
 * (in its place in a chain), or drag it onto the board. A library screen is added as a copy, so
 * editing it here changes nothing elsewhere.
 */
export function LibraryPanel({
  slug,
  graph,
  onClose,
}: {
  slug: string;
  graph: GraphEditorProps;
  onClose: () => void;
}) {
  const ids = useId();
  const { definition, onChange, selectedId, onSelect } = graph;
  const [tab, setTab] = useState<Tab>("templates");
  const [query, setQuery] = useState("");
  const [starredOnly, setStarredOnly] = useState(false);
  const library = useScreenLibrary(tab === "screens");
  const full = Object.keys(definition.nodes).length >= FUNNEL_MAX_NODES;

  const add = (node: FunnelScreenNodeDef) => {
    const added = insertAfter(definition, node, selectedId);
    onChange(added.def);
    onSelect(added.id);
  };

  // A sample of each template, drawn as visitors would see it.
  const samples = useMemo(() => {
    const empty: FunnelDefinitionV2 = { version: 2, start: "", nodes: {}, edges: [] };
    return Object.fromEntries(
      TEMPLATE_GROUPS.flatMap((g) => g.templates).map((t) => [t, blankNode(empty, t)]),
    ) as Record<FunnelTemplateId, FunnelScreenNodeDef>;
  }, []);

  const needle = query.trim().toLowerCase();
  const groups = TEMPLATE_GROUPS.map((group) => ({
    ...group,
    templates: group.templates.filter(
      (t) =>
        needle === "" ||
        TEMPLATE_INFO[t].name.toLowerCase().includes(needle) ||
        TEMPLATE_PURPOSE[t].toLowerCase().includes(needle),
    ),
  })).filter((group) => group.templates.length > 0);

  const screens = filterScreens(library.query.data?.screens ?? [], {
    query,
    template: "",
    starred: starredOnly,
  });

  const selected = selectedId !== null && Object.hasOwn(definition.nodes, selectedId);

  return (
    <aside
      aria-label="Screen library"
      className="flex w-80 shrink-0 flex-col gap-3 border-r border-line bg-page p-3"
    >
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-base font-bold">Add screens</h2>
        <button
          type="button"
          aria-label="Close the screen library"
          className="btn btn-sm min-h-11 min-w-11 btn-secondary px-2"
          onClick={onClose}
        >
          <Icon name="close" className="size-4" />
        </button>
      </div>
      <label className="flex items-center gap-2 rounded-2xl border border-line bg-card px-3">
        <Icon name="search" className="size-4 shrink-0 text-muted" />
        <span className="sr-only">Search screens</span>
        <input
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Search"
          className="min-h-11 w-full bg-transparent text-sm outline-none"
        />
      </label>
      <div role="group" aria-label="Library" className="flex gap-1.5">
        {(["templates", "screens"] as const).map((t) => (
          <button
            key={t}
            type="button"
            aria-pressed={tab === t}
            onClick={() => setTab(t)}
            className={`btn btn-sm min-h-11 flex-1 ${tab === t ? "btn-primary" : "btn-secondary"}`}
          >
            {t === "templates" ? "Templates" : "Screens"}
          </button>
        ))}
      </div>
      <p className="text-xs text-muted">
        {selected
          ? "Click to add after the selected screen, or drag onto the board."
          : "Click to add, or drag onto the board. Select a screen to add after it."}
      </p>
      {full && (
        <p className="text-sm font-medium text-danger">
          A funnel has at most {FUNNEL_MAX_NODES} screens.
        </p>
      )}

      <div className="-mx-3 min-h-0 flex-1 overflow-y-auto px-3 pb-3">
        {tab === "templates" ? (
          <div className="flex flex-col gap-4">
            {groups.length === 0 && <p className="text-sm text-muted">No template matches.</p>}
            {groups.map((group) => (
              <section
                key={group.title}
                aria-labelledby={`${ids}-${group.title}`}
                className="flex flex-col gap-2"
              >
                <h3 id={`${ids}-${group.title}`} className="text-sm font-bold">
                  {group.title}
                </h3>
                <ul className="flex flex-col gap-2">
                  {group.templates.map((template) => (
                    <li key={template}>
                      <EntryButton
                        label={`Add “${TEMPLATE_INFO[template].name}”`}
                        disabled={full}
                        onClick={() => add(blankNode(definition, template) as FunnelScreenNodeDef)}
                        onDragStart={dragWith({ template })}
                        thumb={
                          <LazyMount width={ENTRY_WIDTH} height={ENTRY_HEIGHT}>
                            <ScreenThumb
                              slug={slug}
                              id={template.replaceAll("_", "-")}
                              node={samples[template]}
                              width={ENTRY_WIDTH}
                            />
                          </LazyMount>
                        }
                        title={TEMPLATE_INFO[template].name}
                        detail={TEMPLATE_PURPOSE[template]}
                      />
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </div>
        ) : (
          <div className="flex flex-col gap-3">
            <button
              type="button"
              aria-pressed={starredOnly}
              onClick={() => setStarredOnly((on) => !on)}
              className={`btn btn-sm min-h-11 w-fit ${starredOnly ? "btn-primary" : "btn-secondary"}`}
            >
              <Icon name="star" className="size-4" /> Starred
            </button>
            {library.query.isPending ? (
              <p className="text-sm text-muted">Loading screens…</p>
            ) : library.query.isError ? (
              <div className="flex flex-col items-start gap-2">
                <p role="alert" className="text-sm font-medium text-danger">
                  Couldn’t load the screens.
                </p>
                <button
                  type="button"
                  className="btn btn-sm min-h-11 btn-secondary"
                  onClick={() => void library.query.refetch()}
                >
                  Try again
                </button>
              </div>
            ) : screens.length === 0 ? (
              <p className="text-sm text-muted">
                {starredOnly ? "No starred screen matches." : "No screen matches."}
              </p>
            ) : (
              <ul aria-label="Screens" className="flex flex-col gap-2">
                {screens.map((screen) => (
                  <li key={screenKey(screen)} className="flex items-start gap-1.5">
                    <EntryButton
                      label={`Add a copy of “${nodeTitle(screen.node)}” from ${screen.funnel.name}`}
                      disabled={full}
                      onClick={() => add(copyScreen(definition, screen.node))}
                      onDragStart={dragWith({ screen: screenKey(screen) })}
                      thumb={<LibraryThumb screen={screen} width={ENTRY_WIDTH} />}
                      title={nodeTitle(screen.node)}
                      detail={`${TEMPLATE_INFO[screen.node.template].name} · ${screen.funnel.name}`}
                    />
                    <StarButton screen={screen} onToggle={library.setStar} />
                  </li>
                ))}
              </ul>
            )}
            {library.starFailed && (
              <p role="alert" className="text-xs font-medium text-danger">
                Couldn’t change the star. Please try again.
              </p>
            )}
          </div>
        )}
      </div>
    </aside>
  );
}

/** One library entry: the screen drawn small, its name and a line about it. Click or drag. */
function EntryButton({
  label,
  disabled,
  onClick,
  onDragStart,
  thumb,
  title,
  detail,
}: {
  label: string;
  disabled: boolean;
  onClick: () => void;
  onDragStart: (event: DragEvent) => void;
  thumb: ReactNode;
  title: string;
  detail: string;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      disabled={disabled}
      draggable={!disabled}
      onDragStart={onDragStart}
      onClick={onClick}
      className="flex w-full min-w-0 items-center gap-3 rounded-2xl border border-line bg-card p-2 text-left hover:border-brand focus-visible:outline-2 disabled:opacity-50"
    >
      {thumb}
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="line-clamp-2 text-sm font-bold break-words">{title}</span>
        <span className="text-xs text-muted">{detail}</span>
      </span>
    </button>
  );
}
