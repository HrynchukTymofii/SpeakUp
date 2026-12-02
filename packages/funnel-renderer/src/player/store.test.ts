import { afterEach, describe, expect, it, vi } from "vitest";
import { createPlayerStore, memoryStorage } from "./store";
import { smallFunnel } from "./test-funnel";

const KEY = "test-blocks:progress:small";

describe("player store", () => {
  it("starts a new session on the start screen", () => {
    const store = createPlayerStore(smallFunnel, KEY, { storage: memoryStorage() });
    const { session } = store.get();
    expect(session.path).toEqual(["kind"]);
    expect(session.sessionId.length).toBeGreaterThanOrEqual(8);
  });

  it("saves under the caller's key and restores from it", () => {
    const storage = memoryStorage();
    const store = createPlayerStore(smallFunnel, KEY, { storage });
    store.update((s) => ({ ...s, answers: { kind: "extravert" }, path: ["kind", "loud"] }));
    expect(JSON.parse(storage.getItem(KEY) ?? "{}")).toMatchObject({ path: ["kind", "loud"] });

    const again = createPlayerStore(smallFunnel, KEY, { storage });
    expect(again.get().session).toMatchObject({
      answers: { kind: "extravert" },
      path: ["kind", "loud"],
    });
  });

  it("starts over when the stored path names a screen the funnel no longer has", () => {
    const storage = memoryStorage();
    storage.setItem(
      KEY,
      JSON.stringify({ sessionId: "session-12345", answers: {}, path: ["kind", "gone"] }),
    );
    const store = createPlayerStore(smallFunnel, KEY, { storage });
    expect(store.get().session.path).toEqual(["kind"]);
  });

  it("starts over on a stored value of the wrong shape", () => {
    const storage = memoryStorage();
    storage.setItem(KEY, "{not json");
    expect(createPlayerStore(smallFunnel, KEY, { storage }).get().session.path).toEqual(["kind"]);
  });

  it("stamps each save and treats a run older than maxAgeMs as missing", () => {
    vi.useFakeTimers();
    vi.setSystemTime(Date.UTC(2026, 11, 1));
    const DAY = 864e5;
    const storage = memoryStorage();
    const store = createPlayerStore(smallFunnel, KEY, { storage, maxAgeMs: 7 * DAY });
    store.update((s) => ({ ...s, answers: { kind: "extravert" }, path: ["kind", "loud"] }));
    expect(JSON.parse(storage.getItem(KEY) ?? "{}")).toMatchObject({
      updatedAt: Date.UTC(2026, 11, 1),
    });

    vi.setSystemTime(Date.UTC(2026, 11, 7));
    const soon = createPlayerStore(smallFunnel, KEY, { storage, maxAgeMs: 7 * DAY });
    expect(soon.get().session.path).toEqual(["kind", "loud"]);

    vi.setSystemTime(Date.UTC(2026, 11, 9));
    const late = createPlayerStore(smallFunnel, KEY, { storage, maxAgeMs: 7 * DAY });
    expect(late.get().session.path).toEqual(["kind"]);
    expect(late.get().session.answers).toEqual({});
  });

  it("replays the stored path from the start and cuts it where it no longer follows the graph", () => {
    const storage = memoryStorage();
    // "loud" follows "kind" only for an extravert: with "introvert" the walk goes to "topics".
    storage.setItem(
      KEY,
      JSON.stringify({
        sessionId: "session-12345",
        answers: { kind: "introvert" },
        path: ["kind", "loud", "done"],
      }),
    );
    expect(createPlayerStore(smallFunnel, KEY, { storage }).get().session.path).toEqual(["kind"]);

    storage.setItem(
      KEY,
      JSON.stringify({
        sessionId: "session-12345",
        answers: { kind: "extravert" },
        path: ["kind", "loud", "done"],
      }),
    );
    const kept = createPlayerStore(smallFunnel, KEY, { storage }).get().session;
    expect(kept.path).toEqual(["kind", "loud", "done"]);
    expect(kept.sessionId).toBe("session-12345");
  });
});

afterEach(() => vi.useRealTimers());
