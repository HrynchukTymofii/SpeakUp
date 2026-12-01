import { describe, expect, it } from "vitest";
import { createVideoPreloader } from "./preload";

const okFetch = (log: string[]) => async (url: string) => {
  log.push(url);
  return { ok: true, blob: async () => new Blob([url]) } as Response;
};
let n = 0;
const toUrl = () => `blob:test/${++n}`;

describe("video preloader", () => {
  it("plays from the original path until a clip has downloaded", () => {
    const p = createVideoPreloader({ fetch: okFetch([]), toUrl });
    expect(p.src("/video/a.mp4")).toBe("/video/a.mp4");
  });

  it("downloads the clips one after another, in order, then serves them from memory", async () => {
    const log: string[] = [];
    const p = createVideoPreloader({ fetch: okFetch(log), toUrl });
    await p.preload(["/video/a.mp4", "/video/b.mp4"]);
    expect(log).toEqual(["/video/a.mp4", "/video/b.mp4"]);
    expect(p.src("/video/a.mp4")).toMatch(/^blob:/);
    expect(p.src("/video/b.mp4")).toMatch(/^blob:/);
  });

  it("downloads each clip once, even if asked again", async () => {
    const log: string[] = [];
    const p = createVideoPreloader({ fetch: okFetch(log), toUrl });
    await p.preload(["/video/a.mp4"]);
    await p.preload(["/video/a.mp4"]);
    expect(log).toEqual(["/video/a.mp4"]);
  });

  it("skips everything when the visitor asked to save data", async () => {
    const log: string[] = [];
    const p = createVideoPreloader({ fetch: okFetch(log), toUrl, saveData: true });
    await p.preload(["/video/a.mp4"]);
    expect(log).toEqual([]);
  });

  it("falls back to the normal path when a download fails, and keeps going", async () => {
    const log: string[] = [];
    const fetch = async (url: string) => {
      log.push(url);
      if (url.includes("a")) throw new Error("offline");
      return { ok: true, blob: async () => new Blob([url]) } as Response;
    };
    const p = createVideoPreloader({ fetch, toUrl });
    await p.preload(["/video/a.mp4", "/video/b.mp4"]);
    expect(p.src("/video/a.mp4")).toBe("/video/a.mp4");
    expect(p.src("/video/b.mp4")).toMatch(/^blob:/);
  });
});
