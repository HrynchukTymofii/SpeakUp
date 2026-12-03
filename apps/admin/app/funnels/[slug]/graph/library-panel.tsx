"use client";

import {
  FUNNEL_MAX_NODES,
  type AdminScreen,
  type FunnelDefinitionV2,
  type FunnelScreenNodeDef,
} from "@speakup/shared";
import { useState, type DragEvent, type ReactNode } from "react";
import { Icon } from "@/components/icons";
import { LazyMount, LibraryThumb, StarButton, useScreenLibrary } from "../../screen-library";
import type { GraphEditorProps } from "./editor-props";
import { LIBRARY_DRAG_TYPE, copyScreen, filterScreens, screenKey, screenName } from "./library";
import { ScreenThumb } from "./screen-thumb";
import { BLANK_BLOCK_SCREEN, blankBlockScreen, insertAfter } from "./templates-blank";
import { TEMPLATE_INFO } from "./templates";
import { THUMB_HEIGHT, THUMB_WIDTH } from "./thumb-size";

/** What's dragged: the blank block screen, or a library screen by its key (`slug/nodeId`). */
type DragPayload = { blank: "blocks" } | { screen: string };

/** How wide a screen is drawn in the panel. */
const ENTRY_WIDTH = 72;
const ENTRY_HEIGHT = Math.round((ENTRY_WIDTH * THUMB_HEIGHT) / THUMB_WIDTH);

/**
 * The screen a drop on the board adds to `def`: a blank block screen, or a copy of the dragged
 * library screen. Null for anything else (another app's drag, a screen no longer listed, a blank
 * template screen, which the library no longer offers).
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
  if ("blank" in payload) return payload.blank === "blocks" ? blankBlockScreen() : null;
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

type Tab = "new" | "screens";

/** The blank block screen, as the library draws it. */
const BLANK_SAMPLE = blankBlockScreen();

/**
 * The screen library, Canva-style, on the left of the board (brief §3.6a): a search bar and two
 * tabs, New (a blank block screen) and Screens (every funnel's screens, starred first, template
 * screens included: they may still be copied, never started blank). Each entry is its real screen
 * drawn small. Click one to add it after the selected screen (in its place in a chain), or drag it
 * onto the board. A library screen is added as a copy, so editing it here changes nothing
 * elsewhere.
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
  const { definition, onChange, selectedId, onSelect } = graph;
  const [tab, setTab] = useState<Tab>("new");
  const [query, setQuery] = useState("");
  const [starredOnly, setStarredOnly] = useState(false);
  const library = useScreenLibrary(tab === "screens");
  const full = Object.keys(definition.nodes).length >= FUNNEL_MAX_NODES;

  const add = (node: FunnelScreenNodeDef) => {
    const added = insertAfter(definition, node, selectedId);
    onChange(added.def);
    onSelect(added.id);
  };

  const needle = query.trim().toLowerCase();
  const blankShown =
    needle === "" ||
    BLANK_BLOCK_SCREEN.name.toLowerCase().includes(needle) ||
    BLANK_BLOCK_SCREEN.purpose.toLowerCase().includes(needle);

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
        {(["new", "screens"] as const).map((t) => (
          <button
            key={t}
            type="button"
            aria-pressed={tab === t}
            onClick={() => setTab(t)}
            className={`btn btn-sm min-h-11 flex-1 ${tab === t ? "btn-primary" : "btn-secondary"}`}
          >
            {t === "new" ? "New" : "Screens"}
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
        {tab === "new" ? (
          blankShown ? (
            <ul aria-label="New screens" className="flex flex-col gap-2">
              <li>
                <EntryButton
                  label={`Add “${BLANK_BLOCK_SCREEN.name}”`}
                  disabled={full}
                  onClick={() => add(blankBlockScreen())}
                  onDragStart={dragWith({ blank: "blocks" })}
                  thumb={
                    <LazyMount width={ENTRY_WIDTH} height={ENTRY_HEIGHT}>
                      <ScreenThumb
                        slug={slug}
                        id="blank-block-screen"
                        node={BLANK_SAMPLE}
                        // Drawn in this funnel's colours, as it will be once added.
                        theme={definition.theme}
                        width={ENTRY_WIDTH}
                      />
                    </LazyMount>
                  }
                  title={BLANK_BLOCK_SCREEN.name}
                  detail={BLANK_BLOCK_SCREEN.purpose}
                />
              </li>
            </ul>
          ) : (
            <p className="text-sm text-muted">Nothing new matches.</p>
          )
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
                      label={`Add a copy of “${screenName(screen)}” from ${screen.funnel.name}`}
                      disabled={full}
                      onClick={() => add(copyScreen(definition, screen.node))}
                      onDragStart={dragWith({ screen: screenKey(screen) })}
                      thumb={<LibraryThumb screen={screen} width={ENTRY_WIDTH} />}
                      title={screenName(screen)}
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

/**
 * One library entry: the screen drawn small, its name and a line about it. Click or drag. The
 * thumb draws the screen's real buttons, and a button can't hold another, so the entry is a box
 * with its button laid over it (empty, named by `label`), not a button around it.
 */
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
    <div className="relative flex w-full min-w-0 items-center gap-3 rounded-2xl bg-card p-2 text-left has-disabled:opacity-50">
      {thumb}
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="line-clamp-2 text-sm font-bold break-words">{title}</span>
        <span className="text-xs text-muted">{detail}</span>
      </span>
      <button
        type="button"
        aria-label={label}
        disabled={disabled}
        draggable={!disabled}
        onDragStart={(event) => {
          onDragStart(event);
          // The button is empty: drag the whole entry's picture, as before.
          const entry = event.currentTarget.parentElement;
          if (entry)
            event.dataTransfer.setDragImage(
              entry,
              event.nativeEvent.offsetX,
              event.nativeEvent.offsetY,
            );
        }}
        onClick={onClick}
        className="absolute inset-0 rounded-2xl border border-line hover:border-brand focus-visible:outline-2"
      />
    </div>
  );
}
