"use client";

import {
  CreateAssetBodySchema,
  FUNNEL_ASSET_MAX_BYTES,
  type AdminAsset,
  type AdminAssetsResponse,
  type FunnelAssetKind,
  type FunnelAssetsMeta,
  type FunnelImage,
  type FunnelVideo,
} from "@speakup/shared";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useId, useMemo, useState, type ReactNode } from "react";
import { Icon } from "@/components/icons";
import { FunnelAssetsProvider, funnelAssetUrl } from "@/funnel/assets";
import { ApiClientError } from "@/lib/api";
import { uploadToS3WithProgress } from "@/lib/upload";
import { useApi } from "@/lib/use-api";
import { measureMedia } from "./measure-media";
import { IconButton, TextField, type NodeDraft } from "./node-form";

/**
 * Uploaded funnel media in the editor (issue #72, brief §3.8): the image and video slots' Upload
 * and "Choose from uploaded", and the sizes the previews reserve. A screen stores only the asset's
 * id; the API checks on publish that every asset it uses is uploaded and of the slot's kind.
 */

export const MEDIA_KEY = ["admin", "assets"] as const;

/** Every ready upload, newest first (one list for both kinds: the API sends at most 200). */
export function useFunnelMedia() {
  const api = useApi();
  return useQuery({
    queryKey: MEDIA_KEY,
    queryFn: () => api.getAdminAssets(),
    retry: (count, err) => !(err instanceof ApiClientError && err.status < 500) && count < 1,
  });
}

/** The uploads' sizes, as a funnel page gets them for its own (FunnelResponse `assets`). */
export function useFunnelMediaSizes(): FunnelAssetsMeta {
  const media = useFunnelMedia();
  return useMemo(
    () =>
      Object.fromEntries(
        (media.data?.assets ?? []).map(({ id, kind, width, height }) => [
          id,
          { kind, width, height },
        ]),
      ),
    [media.data],
  );
}

/** Gives the editor's previews the uploads' sizes, so they look like the funnel will. */
export function EditorAssetSizes({ children }: { children: ReactNode }) {
  return <FunnelAssetsProvider assets={useFunnelMediaSizes()}>{children}</FunnelAssetsProvider>;
}

const ACCEPT: Record<FunnelAssetKind, string> = {
  image: "image/png,image/jpeg,image/webp",
  video: "video/mp4,video/webm",
};
const TYPE_HINT: Record<FunnelAssetKind, string> = {
  image: `PNG, JPEG or WebP, up to ${FUNNEL_ASSET_MAX_BYTES.image / (1024 * 1024)} MB`,
  video: `MP4 or WebM, up to ${FUNNEL_ASSET_MAX_BYTES.video / (1024 * 1024)} MB`,
};

/** Why this file (once measured: `size`) can't be uploaded into a slot of `kind`, or null if it can. */
function fileProblem(
  file: File,
  kind: FunnelAssetKind,
  size: { width?: number; height?: number } = {},
): string | null {
  if (!ACCEPT[kind].split(",").includes(file.type)) return `Pick a ${TYPE_HINT[kind]} file.`;
  const parsed = CreateAssetBodySchema.safeParse({
    name: file.name,
    contentType: file.type,
    sizeBytes: file.size,
    ...size,
  });
  return parsed.success ? null : (parsed.error.issues[0]?.message ?? "This file can't be used.");
}

type UploadState =
  | { phase: "idle" }
  | { phase: "uploading"; fraction: number }
  | { phase: "error"; message: string };

/** Create (pending + pre-signed POST) → upload straight to S3 → complete, with progress. */
function useUpload(kind: FunnelAssetKind, onUploaded: (asset: AdminAsset) => void) {
  const api = useApi();
  const queryClient = useQueryClient();
  const [state, setState] = useState<UploadState>({ phase: "idle" });

  async function start(file: File) {
    const problem = fileProblem(file, kind);
    if (problem) return setState({ phase: "error", message: problem });
    setState({ phase: "uploading", fraction: 0 });
    try {
      const size = await measureMedia(file);
      // Measured: refused here, with the reason, rather than by the API (too many pixels).
      const measured = fileProblem(file, kind, size);
      if (measured) return setState({ phase: "error", message: measured });
      const { asset, upload } = await api.createAsset({
        name: file.name,
        contentType: file.type as AdminAsset["contentType"],
        sizeBytes: file.size,
        ...size,
      });
      await uploadToS3WithProgress(upload, file, (fraction) =>
        setState({ phase: "uploading", fraction }),
      );
      const { asset: ready } = await api.completeAsset(asset.id);
      // In the picker at once, without asking the API for the whole list again (unless it
      // hasn't loaded: then it's asked for, upload included).
      if (queryClient.getQueryData(MEDIA_KEY)) {
        queryClient.setQueryData<AdminAssetsResponse>(MEDIA_KEY, (list) =>
          list ? { assets: [ready, ...list.assets] } : list,
        );
      } else {
        void queryClient.invalidateQueries({ queryKey: MEDIA_KEY });
      }
      setState({ phase: "idle" });
      onUploaded(ready);
    } catch (err) {
      setState({
        phase: "error",
        message:
          err instanceof ApiClientError
            ? err.message
            : "The upload didn’t go through. Check the connection and try again.",
      });
    }
  }
  return { state, start };
}

/**
 * Upload a file, or pick one uploaded before, for one asset of `kind`. The picker is a grid of the
 * uploads of that kind (newest first); the one in use is marked.
 */
function AssetChooser({
  kind,
  what,
  current,
  onPick,
}: {
  kind: FunnelAssetKind;
  /** "image", "video", "poster image": the buttons read "Upload <what>". */
  what: string;
  current: string | undefined;
  onPick: (asset: AdminAsset) => void;
}) {
  const id = useId();
  const [open, setOpen] = useState(false);
  useFunnelMedia(); // loads the uploads now, so the picker opens at once
  const { state, start } = useUpload(kind, (asset) => {
    setOpen(false);
    onPick(asset);
  });
  const busy = state.phase === "uploading";
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2">
        {/* A real file input inside the label: keyboard and screen readers reach it directly. */}
        <label
          className={`btn btn-sm min-h-11 btn-secondary has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-3 has-[:focus-visible]:outline-brand ${busy ? "pointer-events-none opacity-50" : "cursor-pointer"}`}
        >
          <Icon name="upload" className="size-4" />
          Upload {what}
          <input
            type="file"
            accept={ACCEPT[kind]}
            className="sr-only"
            disabled={busy}
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = ""; // the same file can be picked again after an error
              if (file) void start(file);
            }}
          />
        </label>
        <button
          type="button"
          className="btn btn-sm min-h-11 btn-secondary"
          aria-expanded={open}
          aria-controls={`${id}-picker`}
          disabled={busy}
          onClick={() => setOpen((o) => !o)}
        >
          Choose from uploaded
        </button>
      </div>
      <p className="text-xs text-muted">{TYPE_HINT[kind]}.</p>
      {busy && (
        <div className="flex items-center gap-2">
          <div
            role="progressbar"
            aria-label={`Uploading the ${what}`}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(state.fraction * 100)}
            className="h-2 flex-1 overflow-hidden rounded-full bg-card-2"
          >
            <div className="h-full bg-brand" style={{ width: `${state.fraction * 100}%` }} />
          </div>
          <span className="text-xs font-semibold text-muted">
            {Math.round(state.fraction * 100)}%
          </span>
        </div>
      )}
      {state.phase === "error" && (
        <p role="alert" className="text-sm font-medium text-danger">
          {state.message}
        </p>
      )}
      {open && (
        <div id={`${id}-picker`}>
          <UploadedGrid kind={kind} what={what} current={current} onPick={onPick} />
        </div>
      )}
    </div>
  );
}

function UploadedGrid({
  kind,
  what,
  current,
  onPick,
}: {
  kind: FunnelAssetKind;
  what: string;
  current: string | undefined;
  onPick: (asset: AdminAsset) => void;
}) {
  const media = useFunnelMedia();
  if (media.isPending) return <p className="text-sm text-muted">Loading uploads…</p>;
  if (media.isError) {
    return (
      <p role="alert" className="text-sm font-medium text-danger">
        Couldn’t load the uploads.{" "}
        <button type="button" className="link font-bold" onClick={() => void media.refetch()}>
          Try again
        </button>
      </p>
    );
  }
  const assets = media.data.assets.filter((asset) => asset.kind === kind);
  if (assets.length === 0) {
    return <p className="text-sm text-muted">Nothing uploaded yet: upload a {what} above.</p>;
  }
  return (
    <ul aria-label={`Uploaded ${kind}s`} className="grid grid-cols-3 gap-2">
      {assets.map((asset) => (
        <li key={asset.id}>
          <button
            type="button"
            aria-label={`Use ${asset.name}`}
            aria-pressed={asset.id === current}
            onClick={() => onPick(asset)}
            className="flex w-full flex-col gap-1 rounded-xl border border-line-2 bg-card p-1.5 text-left hover:bg-card-2 aria-pressed:border-brand"
          >
            <AssetThumb asset={asset} />
            <span className="truncate text-xs font-semibold">{asset.name}</span>
          </button>
        </li>
      ))}
    </ul>
  );
}

/** A small picture of an upload: the image itself, or a play mark for a video. */
function AssetThumb({ asset }: { asset: Pick<AdminAsset, "id" | "kind"> }) {
  if (asset.kind === "video") {
    return (
      <span className="flex aspect-square w-full items-center justify-center rounded-lg bg-card-2">
        <Icon name="play" className="size-6 text-muted" />
      </span>
    );
  }
  return (
    // eslint-disable-next-line @next/next/no-img-element -- an upload served by the API
    <img
      src={funnelAssetUrl(asset.id)}
      alt=""
      loading="lazy"
      className="aspect-square w-full rounded-lg bg-card-2 object-cover"
    />
  );
}

/** The upload a slot uses, with a way to take it out. */
function InUse({
  id,
  kind,
  what,
  onRemove,
}: {
  id: string;
  kind: FunnelAssetKind;
  what: string;
  onRemove: () => void;
}) {
  const media = useFunnelMedia();
  const name = media.data?.assets.find((asset) => asset.id === id)?.name ?? `An uploaded ${what}`;
  return (
    <div className="flex items-center gap-2">
      <span className="w-14 shrink-0">
        <AssetThumb asset={{ id, kind }} />
      </span>
      <span className="min-w-0 flex-1 truncate text-sm font-semibold">{name}</span>
      <IconButton icon="close" label={`Remove the ${what}`} onClick={onRemove} />
    </div>
  );
}

const ALT_HINT = "What it shows, for screen readers. Leave it empty if it's only decoration.";

/** The image slot: an upload, or (as before uploads) a path to an image on this site. */
export function ImageField({
  value,
  set,
  draft,
  path,
}: {
  value: unknown;
  set: (value: unknown) => void;
  draft: NodeDraft;
  path: string;
}) {
  const id = useId();
  const current = value as Partial<FunnelImage> | undefined;
  const alt = current?.alt ?? "";
  return (
    <section aria-labelledby={id} className="flex flex-col gap-3">
      <h3 id={id} className="text-sm font-bold">
        Image (optional)
      </h3>
      {current?.asset !== undefined && (
        <InUse id={current.asset} kind="image" what="image" onRemove={() => set(undefined)} />
      )}
      <AssetChooser
        kind="image"
        what="image"
        current={current?.asset}
        onPick={(asset) => set({ asset: asset.id, alt })}
      />
      {current?.asset === undefined && (
        <TextField
          label="Or an image on this site"
          hint="A path, like /funnel/coach.png."
          value={current?.src ?? ""}
          onChange={(next) => set(next === "" ? undefined : { src: next, alt })}
          error={draft.errorAt(`${path}.src`)}
        />
      )}
      {current !== undefined && (
        <TextField
          label="Alt text"
          hint={ALT_HINT}
          value={alt}
          onChange={(next) => set({ ...current, alt: next })}
          error={draft.errorAt(`${path}.alt`)}
        />
      )}
      <SlotError error={draft.errorAt(`${path}.asset`) ?? draft.errorAt(path)} />
    </section>
  );
}

/** A statement's video slot: an uploaded video, an optional uploaded poster, and alt text. */
export function VideoField({
  value,
  set,
  draft,
  path,
}: {
  value: unknown;
  set: (value: unknown) => void;
  draft: NodeDraft;
  path: string;
}) {
  const id = useId();
  const current = value as FunnelVideo | undefined;
  return (
    <section aria-labelledby={id} className="flex flex-col gap-3">
      <h3 id={id} className="text-sm font-bold">
        Video (optional)
      </h3>
      <p className="text-xs text-muted">
        Plays muted and on a loop, in place of the image. Visitors who ask for less motion get a
        play button instead.
      </p>
      {current && (
        <InUse id={current.asset} kind="video" what="video" onRemove={() => set(undefined)} />
      )}
      <AssetChooser
        kind="video"
        what="video"
        current={current?.asset}
        onPick={(asset) => set({ ...current, asset: asset.id, alt: current?.alt ?? "" })}
      />
      {current && (
        <>
          <h4 className="text-sm font-bold">Poster (optional)</h4>
          <p className="text-xs text-muted">Shown before the video plays.</p>
          {current.poster !== undefined && (
            <InUse
              id={current.poster}
              kind="image"
              what="poster image"
              onRemove={() => set({ asset: current.asset, alt: current.alt })}
            />
          )}
          <AssetChooser
            kind="image"
            what="poster image"
            current={current.poster}
            onPick={(asset) => set({ ...current, poster: asset.id })}
          />
          <TextField
            label="Alt text"
            hint={ALT_HINT}
            value={current.alt}
            onChange={(alt) => set({ ...current, alt })}
            error={draft.errorAt(`${path}.alt`)}
          />
        </>
      )}
      <SlotError
        error={
          draft.errorAt(`${path}.asset`) ?? draft.errorAt(`${path}.poster`) ?? draft.errorAt(path)
        }
      />
    </section>
  );
}

function SlotError({ error }: { error: string | undefined }) {
  if (!error) return null;
  return (
    <p role="alert" className="text-sm font-medium text-danger">
      {error}
    </p>
  );
}
