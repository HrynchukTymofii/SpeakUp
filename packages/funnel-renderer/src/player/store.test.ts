import { describe, expect, it } from "vitest";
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
});
