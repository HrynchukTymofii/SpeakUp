import { afterEach, describe, expect, it, vi } from "vitest";
import { STORAGE_KEYS } from "./keys";

// The real tracking service needs a browser document; these tests only need to see what it is sent.
const event = vi.hoisted(() => vi.fn());
vi.mock("@/services", () => ({ services: { tracking: { event } } }));

/** A fresh copy of the store module per test: it keeps the loaded run in module scope. */
async function freshStore() {
  vi.resetModules();
  return import("./state");
}

function fakeBrowser() {
  const items = new Map<string, string>();
  const localStorage = {
    getItem: (k: string) => items.get(k) ?? null,
    setItem: (k: string, v: string) => void items.set(k, v),
    removeItem: (k: string) => void items.delete(k),
  };
  vi.stubGlobal("window", {
    localStorage,
    addEventListener: () => {},
    removeEventListener: () => {},
  });
  vi.stubGlobal("location", { search: "" });
  return items;
}

afterEach(() => vi.unstubAllGlobals());

describe("funnel store key", () => {
  it("keeps v1's key unchanged, so live v1 runs still resume", () => {
    expect(STORAGE_KEYS.v1).toBe("unmuted-funnel-v1:v1");
    expect(STORAGE_KEYS.v2).not.toBe(STORAGE_KEYS.v1);
  });

  it("saves v2's run under its own key and never touches v1's", async () => {
    const items = fakeBrowser();
    const { bindV1Store, setAnswer } = await freshStore();
    bindV1Store("v2");
    setAnswer("age_range", "25-34");
    expect(items.has(STORAGE_KEYS.v2)).toBe(true);
    expect(items.has(STORAGE_KEYS.v1)).toBe(false);
  });

  it("switching funnels reloads the other funnel's run", async () => {
    fakeBrowser();
    const { bindV1Store, getV1, setAnswer } = await freshStore();
    bindV1Store("v1");
    setAnswer("age_range", "25-34");
    bindV1Store("v2");
    expect(getV1().answers).toEqual({});
    bindV1Store("v1");
    expect(getV1().answers).toEqual({ age_range: "25-34" });
  });
});

describe("analytics", () => {
  it("tags every event with the funnel it came from", async () => {
    fakeBrowser();
    const { bindV1Store, trackV1 } = await freshStore();
    bindV1Store("v2");
    trackV1("v1_screen_viewed", { screen_id: "hero" });
    expect(event).toHaveBeenCalledWith("v1_screen_viewed", { screen_id: "hero", funnel: "v2" });
  });
});
