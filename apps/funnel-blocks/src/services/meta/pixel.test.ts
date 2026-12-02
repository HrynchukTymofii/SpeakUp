import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const ID = "1939034780796178";

type FakeFbq = ((...args: unknown[]) => void) & {
  queue?: unknown[][];
  disablePushState?: boolean;
};

/** Just enough of window/document for install(): listeners and the deferred <script> tag. */
function stubBrowser() {
  const win: Record<string, unknown> = {
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  };
  vi.stubGlobal("window", win);
  vi.stubGlobal("document", {
    readyState: "loading",
    getElementById: () => null,
    createElement: () => ({}),
    head: { appendChild: vi.fn() },
  });
  return win as { fbq?: FakeFbq };
}

async function importPixel(id: string) {
  vi.stubEnv("NEXT_PUBLIC_META_PIXEL_ID", id);
  vi.resetModules();
  return import("./pixel");
}

const calls = (fbq: FakeFbq | undefined, method: string, name?: string) =>
  (fbq?.queue ?? []).filter((a) => a[0] === method && (name === undefined || a[1] === name));

beforeEach(() => {
  vi.spyOn(console, "debug").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("parsePixelId", () => {
  it("accepts a numeric pixel id (trimmed)", async () => {
    const { parsePixelId } = await importPixel("");
    expect(parsePixelId(ID)).toBe(ID);
    expect(parsePixelId(`  ${ID}\n`)).toBe(ID);
  });

  it("turns the Pixel off for an empty or malformed id", async () => {
    const { parsePixelId } = await importPixel("");
    expect(parsePixelId(undefined)).toBe("");
    expect(parsePixelId("")).toBe("");
    expect(parsePixelId("  ")).toBe("");
    expect(parsePixelId("abc123")).toBe("");
    expect(parsePixelId("123")).toBe("");
  });

  it("warns in development about a malformed id, not about an empty one", async () => {
    const { parsePixelId } = await importPixel("");
    const warn = vi.mocked(console.warn);
    parsePixelId("");
    expect(warn).not.toHaveBeenCalled();
    parsePixelId("abc123");
    expect(warn).toHaveBeenCalledTimes(1);
  });
});

describe("metaPixel.load", () => {
  it("queues one init and one PageView, with pushState tracking off", async () => {
    const win = stubBrowser();
    const { metaPixel } = await importPixel(ID);
    metaPixel.load();
    expect(calls(win.fbq, "init")).toEqual([["init", ID]]);
    expect(calls(win.fbq, "track", "PageView")).toHaveLength(1);
    expect(win.fbq?.disablePushState).toBe(true);
  });

  it("does not queue a second PageView when called again", async () => {
    const win = stubBrowser();
    const { metaPixel } = await importPixel(ID);
    metaPixel.load();
    metaPixel.load();
    expect(calls(win.fbq, "init")).toHaveLength(1);
    expect(calls(win.fbq, "track", "PageView")).toHaveLength(1);
  });

  it("installs no fbq without an id", async () => {
    const win = stubBrowser();
    const { metaPixel } = await importPixel("");
    metaPixel.load();
    expect(win.fbq).toBeUndefined();
  });

  it("installs no fbq for a malformed id", async () => {
    const win = stubBrowser();
    const { metaPixel } = await importPixel("not-a-pixel");
    metaPixel.load();
    expect(win.fbq).toBeUndefined();
  });
});
