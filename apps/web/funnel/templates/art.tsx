"use client";

import type { FunnelImage, FunnelMascotMood } from "@speakup/shared";
import { Mascot, type MascotMood } from "@/components/mascot";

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

/**
 * A screen's optional look slots, above its heading: the mascot in a mood (sized like the other
 * funnel moments) and a site image (an approved path, so always our own origin). Neither: nothing.
 */
export function ScreenArt({
  mascot,
  image,
  mascotSize = 88,
}: {
  mascot?: FunnelMascotMood | undefined;
  image?: FunnelImage | undefined;
  mascotSize?: number;
}) {
  return (
    <>
      {mascot && <Mascot mood={MOODS[mascot]} size={mascotSize} className="-ml-2" />}
      {image && (
        // A plain <img>: the paths are files in public/, already sized for the funnel column.
        // eslint-disable-next-line @next/next/no-img-element
        <img src={image.src} alt={image.alt} className="w-full rounded-3xl" />
      )}
    </>
  );
}
