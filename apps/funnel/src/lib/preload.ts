/**
 * Downloads the funnel's clips in the background while the visitor answers the first questions, so a video screen
 * plays at once instead of buffering. Each clip is kept in memory as a blob URL: unlike the HTTP cache, that works
 * the same on every browser (Safari doesn't reliably serve a video's range requests from a cached download).
 */
interface Deps {
  fetch: (url: string) => Promise<Response>;
  toUrl: (blob: Blob) => string;
  /** The visitor's "save data" setting: then nothing downloads ahead of time. */
  saveData?: boolean;
}

export function createVideoPreloader({ fetch, toUrl, saveData }: Deps) {
  const ready = new Map<string, string>();
  const started = new Set<string>();
  return {
    /** The clip's in-memory URL once it has downloaded, else the original path (the video then streams as usual). */
    src: (url: string) => ready.get(url) ?? url,
    /** One clip at a time, in the order given, so the next clip to be seen gets the bandwidth first. */
    async preload(urls: string[]) {
      if (saveData) return;
      for (const url of urls) {
        if (started.has(url)) continue;
        started.add(url);
        try {
          const res = await fetch(url);
          if (res.ok) ready.set(url, toUrl(await res.blob()));
        } catch {
          // Offline or blocked: the screen falls back to the original path.
        }
      }
    },
  };
}

type NetworkInfo = { saveData?: boolean };

export const videos =
  typeof window === "undefined"
    ? createVideoPreloader({ fetch: () => Promise.reject(), toUrl: () => "" })
    : createVideoPreloader({
        fetch: (url) => window.fetch(url, { priority: "low" } as RequestInit),
        toUrl: (blob) => URL.createObjectURL(blob),
        saveData: (navigator as Navigator & { connection?: NetworkInfo }).connection?.saveData,
      });
