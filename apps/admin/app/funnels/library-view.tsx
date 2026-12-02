"use client";

import { BLOCKS_TEMPLATE, FUNNEL_TEMPLATE_IDS } from "@speakup/shared";
import Link from "next/link";
import { useId, useState } from "react";
import { Icon } from "@/components/icons";
import { filterScreens, screenKey, screenName } from "./[slug]/graph/library";
import { TEMPLATE_INFO } from "./[slug]/graph/templates";
import { LibraryThumb, StarButton, useScreenLibrary } from "./screen-library";

/** How wide a screen is drawn in the grid: two cards side by side at 375 px. */
const CARD_THUMB_WIDTH = 132;

/**
 * The funnels page's Library tab (brief §3.6a): every funnel's screens as a grid of small phones,
 * with search, a template filter and the team's stars (starred first). Each card says which
 * funnel the screen is in, linking to its editor. Screens are added to a funnel from the editor's
 * library panel, as copies.
 */
export function LibraryView() {
  const ids = useId();
  const library = useScreenLibrary();
  const [query, setQuery] = useState("");
  const [template, setTemplate] = useState("");
  const [starred, setStarred] = useState(false);

  const all = library.query.data?.screens ?? [];
  const screens = filterScreens(all, { query, template, starred });

  return (
    <section aria-label="Screen library" className="flex flex-col gap-4">
      <p className="text-muted">
        Every screen of every funnel. Star the good ones for the team; add any of them to a funnel
        from its editor (“Add screen”), as a copy.
      </p>
      <div className="flex flex-wrap items-end gap-3">
        <label className="flex min-w-0 flex-1 basis-48 items-center gap-2 rounded-2xl border border-line bg-card px-3">
          <Icon name="search" className="size-4 shrink-0 text-muted" />
          <span className="sr-only">Search screens</span>
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search by name or funnel"
            className="min-h-11 w-full bg-transparent text-sm outline-none"
          />
        </label>
        <div className="flex flex-col gap-1">
          <label htmlFor={`${ids}-template`} className="text-xs font-bold">
            Template
          </label>
          <select
            id={`${ids}-template`}
            value={template}
            onChange={(event) => setTemplate(event.target.value)}
            className="min-h-11 rounded-2xl border border-line bg-card px-3 text-sm"
          >
            <option value="">All templates</option>
            {([BLOCKS_TEMPLATE, ...FUNNEL_TEMPLATE_IDS] as const).map((id) => (
              <option key={id} value={id}>
                {TEMPLATE_INFO[id].name}
              </option>
            ))}
          </select>
        </div>
        <button
          type="button"
          aria-pressed={starred}
          onClick={() => setStarred((on) => !on)}
          className={`btn btn-sm min-h-11 ${starred ? "btn-primary" : "btn-secondary"}`}
        >
          <Icon name="star" className="size-4" /> Starred
        </button>
      </div>

      {library.query.isPending ? (
        <p className="text-muted">Loading screens…</p>
      ) : library.query.isError ? (
        <div className="flex flex-col items-start gap-3">
          <p role="alert" className="font-medium text-danger">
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
        <p className="text-muted">
          {all.length === 0 ? "No screens yet: build a funnel first." : "No screen matches."}
        </p>
      ) : (
        <ul
          aria-label="Screens"
          className="grid grid-cols-[repeat(auto-fill,minmax(150px,1fr))] gap-3"
        >
          {screens.map((screen) => (
            <li
              key={screenKey(screen)}
              className="flex flex-col gap-2 rounded-2xl border border-line bg-card p-2"
            >
              <div className="flex justify-center">
                <LibraryThumb screen={screen} width={CARD_THUMB_WIDTH} />
              </div>
              <div className="flex items-start gap-1">
                <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <p className="line-clamp-2 text-sm font-bold break-words">{screenName(screen)}</p>
                  <p className="text-xs text-muted">{TEMPLATE_INFO[screen.node.template].name}</p>
                  <Link
                    href={`/funnels/${screen.funnel.slug}`}
                    className="link inline-flex min-h-11 items-center text-xs break-words"
                  >
                    In {screen.funnel.name}
                  </Link>
                </div>
                <StarButton screen={screen} onToggle={library.setStar} />
              </div>
            </li>
          ))}
        </ul>
      )}
      {library.starFailed && (
        <p role="alert" className="text-sm font-medium text-danger">
          Couldn’t change the star. Please try again.
        </p>
      )}
    </section>
  );
}
