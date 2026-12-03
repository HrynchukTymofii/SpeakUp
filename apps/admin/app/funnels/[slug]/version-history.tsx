"use client";

import type { AdminFunnelDetailResponse, AdminFunnelVersion } from "@speakup/shared";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useId, useState } from "react";
import { createPortal } from "react-dom";
import { Dialog } from "@/components/dialog";
import { ApiClientError } from "@/lib/api";
import { useApi } from "@/lib/use-admin-api";

/** 44 px tap targets (design-system.md). */
const SMALL_BUTTON = "btn btn-sm min-h-11";

export const versionsKey = (slug: string) => ["admin-funnel-versions", slug];

const DATE = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short" });

function errorText(error: unknown): string {
  if (error instanceof ApiClientError && error.status < 500) return error.message;
  return "Something went wrong. Please try again.";
}

/**
 * The funnel's published versions (newest first, the one visitors get marked "Current"), each
 * older one with **Roll back**: after a confirmation it publishes that version again, as a new
 * version (the API never rewrites history, and keeps the draft). The write names the funnel's
 * `updatedAt` as the editor loaded it, so a change made elsewhere meanwhile is refused (409).
 * Rolling back re-mounts the editor with the server's state, so it waits until unsaved changes
 * are saved or undone.
 */
export function VersionHistory({
  slug,
  expectedUpdatedAt,
  dirty,
  onRolledBack,
}: {
  slug: string;
  expectedUpdatedAt: string;
  /** The editor has unsaved changes. */
  dirty: boolean;
  onRolledBack: (data: AdminFunnelDetailResponse) => void;
}) {
  const api = useApi();
  const ids = useId();
  const versions = useQuery({
    queryKey: versionsKey(slug),
    queryFn: () => api.getFunnelVersions(slug),
  });
  const [asking, setAsking] = useState<AdminFunnelVersion | null>(null);
  const rollback = useMutation({
    mutationFn: (version: number) => api.rollbackFunnel(slug, version, expectedUpdatedAt),
    onSuccess: (data) => onRolledBack(data),
  });

  if (versions.isPending) return <p className="text-sm text-muted">Loading…</p>;
  if (versions.isError) {
    return (
      <div className="flex flex-col items-start gap-3">
        <p className="text-sm text-muted">Couldn’t load the versions.</p>
        <button
          type="button"
          className={`${SMALL_BUTTON} btn-secondary`}
          onClick={() => void versions.refetch()}
        >
          Try again
        </button>
      </div>
    );
  }
  const list = versions.data.versions;
  if (list.length === 0) return <p className="text-sm text-muted">Nothing published yet.</p>;

  return (
    <div className="flex flex-col gap-3">
      {dirty && (
        <p id={`${ids}-dirty`} className="text-sm text-muted">
          Save or undo your changes to roll back.
        </p>
      )}
      <ul aria-label="Published versions" className="flex flex-col gap-2">
        {list.map((v) => (
          <li
            key={v.version}
            className="flex items-center gap-3 rounded-2xl border border-line bg-card p-3"
          >
            <span className="flex min-w-0 flex-1 flex-col">
              <span className="flex items-center gap-2 text-sm font-bold">
                Version {v.version}
                {v.current && <span className="pill bg-sage text-on-pastel">Current</span>}
              </span>
              <span className="text-xs text-muted">
                {DATE.format(new Date(v.createdAt))} · {v.screens}{" "}
                {v.screens === 1 ? "screen" : "screens"}
              </span>
            </span>
            {!v.current && (
              <button
                type="button"
                aria-label={`Roll back to version ${v.version}`}
                aria-describedby={dirty ? `${ids}-dirty` : undefined}
                disabled={dirty || rollback.isPending}
                onClick={() => setAsking(v)}
                className={`${SMALL_BUTTON} shrink-0 btn-secondary`}
              >
                Roll back
              </button>
            )}
          </li>
        ))}
      </ul>
      {rollback.error && (
        <p role="alert" className="text-sm font-medium text-danger">
          {errorText(rollback.error)}
        </p>
      )}
      {/*
       * Painted from <body>: the panel is inside the editor's `hidden lg:flex` wrapper, and a modal
       * there would vanish below lg and leave the page inert (as with the publish pop-ups).
       */}
      {asking &&
        createPortal(
          <Dialog
            open
            onClose={() => setAsking(null)}
            title={`Publish version ${asking.version} again?`}
            description={`Visitors will see version ${asking.version}’s screens, published as a new version. Your saved draft is kept.`}
            mascot="thinking"
          >
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => {
                const { version } = asking;
                setAsking(null);
                rollback.mutate(version);
              }}
            >
              Publish version {asking.version}
            </button>
            <button type="button" className="btn btn-secondary" onClick={() => setAsking(null)}>
              Cancel
            </button>
          </Dialog>,
          document.body,
        )}
    </div>
  );
}
