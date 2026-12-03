"use client";

import { useEffect, useRef } from "react";
import v from "./v1.module.css";

/** Brightest channel at or below which a pixel is background, and at or above which it's fully the picture. */
const KEY_LOW = 12;
const KEY_HIGH = 40;

/**
 * Makes a black background transparent, in place (RGBA). Only alpha changes, so the picture keeps its own colours
 * on any theme; the band between the two thresholds keeps the edges soft (the clip is compressed, so its black is
 * never exactly 0).
 */
export function keyOutBlack(d: Uint8ClampedArray) {
  const span = KEY_HIGH - KEY_LOW;
  for (let i = 0; i < d.length; i += 4) {
    const m = Math.max(d[i]!, d[i + 1]!, d[i + 2]!);
    if (m >= KEY_HIGH) continue;
    d[i + 3] = m <= KEY_LOW ? 0 : Math.round(((m - KEY_LOW) / span) * 255);
  }
}

/**
 * A clip shot on black, shown without its background. A video has no transparency that works everywhere (iPhone
 * Safari can't play VP9 alpha, and an animated WebP of this clip is 15–30× the size), and blending it onto the page
 * tints her in the theme's colour. So the small MP4 plays hidden and each frame is drawn to a canvas with the black
 * keyed out. If the canvas can't be read, the plain video shows instead.
 */
export function KeyedClip({ src, className }: { src: string; className?: string }) {
  const video = useRef<HTMLVideoElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const vid = video.current;
    const cnv = canvas.current;
    const ctx = cnv?.getContext("2d", { willReadFrequently: true });
    if (!vid || !cnv || !ctx) return;
    let stop = false;
    let raf = 0;

    const draw = () => {
      if (stop || vid.readyState < 2 || !vid.videoWidth) return;
      if (cnv.width !== vid.videoWidth) {
        cnv.width = vid.videoWidth;
        cnv.height = vid.videoHeight;
      }
      try {
        ctx.drawImage(vid, 0, 0);
        const frame = ctx.getImageData(0, 0, cnv.width, cnv.height);
        keyOutBlack(frame.data);
        ctx.putImageData(frame, 0, 0);
        cnv.dataset.keyed = "1";
      } catch {
        // Can't read the frame (e.g. a cross-origin source): fall back to showing the video itself.
        stop = true;
        cnv.dataset.keyed = "fail";
      }
    };

    // Redraw once per new video frame where the browser can say so, else on every animation frame.
    type FrameVideo = HTMLVideoElement & { requestVideoFrameCallback?: (cb: () => void) => number };
    const fv = vid as FrameVideo;
    const loop = () => {
      draw();
      if (stop) return;
      if (fv.requestVideoFrameCallback) fv.requestVideoFrameCallback(loop);
      else raf = requestAnimationFrame(loop);
    };
    vid.addEventListener("loadeddata", draw);
    loop();
    return () => {
      stop = true;
      cancelAnimationFrame(raf);
      vid.removeEventListener("loadeddata", draw);
    };
  }, [src]);

  return (
    <div className={className}>
      <video
        ref={video}
        className={v.keyedSource}
        src={src}
        autoPlay
        muted
        loop
        playsInline
        preload="auto"
        aria-hidden="true"
      />
      <canvas ref={canvas} className={v.keyedCanvas} aria-hidden="true" />
    </div>
  );
}
