"use client";

import type { FunnelImage, FunnelMascotMood, FunnelVideo } from "@speakup/shared";
import { useEffect, useRef } from "react";
import { Mascot, type MascotMood } from "@/components/mascot";
import { funnelAssetUrl, useFunnelAssetMeta, usePrefersReducedMotion } from "../assets";
import { useIsFunnelStill } from "../preview";

/**
 * The definition's moods as the Mascot's own. A mood the shared schema allows but the Mascot
 * doesn't draw fails to compile here, so a stored definition can't name a face that isn't there.
 */
const MOODS: Record<FunnelMascotMood, MascotMood> = {
  idle: "idle",
  listening: "listening",
  happy: "happy",
  thinking: "thinking",
};

const MEDIA = "h-auto w-full rounded-3xl";

/**
 * A screen's optional look slots, above its heading: the mascot in a mood (sized like the other
 * funnel moments), and an image (a site path, or an uploaded asset) or an uploaded video. A video
 * is shown instead of the image when both are set. None: nothing.
 */
export function ScreenArt({
  mascot,
  image,
  video,
  mascotSize = 88,
}: {
  mascot?: FunnelMascotMood | undefined;
  image?: FunnelImage | undefined;
  video?: FunnelVideo | undefined;
  mascotSize?: number;
}) {
  return (
    <>
      {mascot && <Mascot mood={MOODS[mascot]} size={mascotSize} className="-ml-2" />}
      {video ? <ScreenVideo video={video} /> : image && <ScreenImage image={image} />}
    </>
  );
}

/** width/height attributes give the element its aspect ratio before the file loads. */
function sized(meta: { width: number | null; height: number | null } | undefined) {
  return meta?.width && meta.height ? { width: meta.width, height: meta.height } : {};
}

export function ScreenImage({ image, className }: { image: FunnelImage; className?: string }) {
  const meta = useFunnelAssetMeta(image.asset);
  if (image.asset === undefined) {
    // A plain <img>: the paths are files in public/, already sized for the funnel column.
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={image.src} alt={image.alt} className={className ?? "w-full rounded-3xl"} />;
  }
  return (
    // An uploaded file served by the API (a redirect to S3), not something next/image can
    // optimize. The measured size reserves its space, so the column doesn't jump when it loads.
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={funnelAssetUrl(image.asset)}
      alt={image.alt}
      {...sized(meta)}
      decoding="async"
      className={className ?? MEDIA}
    />
  );
}

/**
 * A short uploaded video: muted, inline and looping, like a moving picture. Under reduced motion
 * it doesn't start by itself and shows its controls instead; on the editor's board (still) it
 * shows only its poster and loads nothing.
 */
function ScreenVideo({ video }: { video: FunnelVideo }) {
  const meta = useFunnelAssetMeta(video.asset);
  const reduced = usePrefersReducedMotion();
  const still = useIsFunnelStill();
  const ref = useRef<HTMLVideoElement>(null);
  const controls = reduced && !still;

  // React sets `muted` as a property only; iOS Safari also wants `defaultMuted` before it lets a
  // video play inline by itself.
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.defaultMuted = true;
    el.muted = true;
  }, []);

  const label = video.alt === "" ? undefined : video.alt;
  return (
    <video
      ref={ref}
      src={funnelAssetUrl(video.asset)}
      {...(video.poster && { poster: funnelAssetUrl(video.poster) })}
      {...sized(meta)}
      muted
      playsInline
      loop
      autoPlay={!reduced && !still}
      controls={controls}
      preload={still ? "none" : "metadata"}
      aria-label={label}
      // Without a description and nothing to operate, it's decoration.
      aria-hidden={label === undefined && !controls ? true : undefined}
      className={`${MEDIA} bg-card-2`}
    />
  );
}
