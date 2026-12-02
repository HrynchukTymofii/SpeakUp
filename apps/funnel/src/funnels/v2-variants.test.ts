import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { optionEmoji } from "./v1/emoji";
import { PAYWALL_LOOK, STORAGE_KEYS, THEMES, V2_VARIANTS, isV2Family } from "./v1/keys";
import { bindV1Store } from "./v1/state";
import { FUNNELS, funnelAt } from "./registry";

/** Owner (2026-12-02): four v2 looks side by side, each with its own paywall board and saved run. */
describe("v2 variants", () => {
  afterEach(() => bindV1Store("v1"));

  it("are blue, green, graphite and violet", () => {
    expect([...V2_VARIANTS]).toEqual(["v2-blue", "v2-green", "v2-graphite", "v2-violet"]);
  });

  it("each keep their own saved run", () => {
    const keys = Object.values(STORAGE_KEYS);
    expect(new Set(keys).size).toBe(keys.length);
    for (const f of V2_VARIANTS) expect(STORAGE_KEYS[f]).toContain(f);
  });

  it("each have a look; green is v2's graphite + lime", () => {
    expect(THEMES["v2-blue"]).toBe("theme-blue");
    expect(THEMES["v2-green"]).toBe("theme-lime theme-green");
    expect(THEMES["v2-graphite"]).toBe("theme-graphite");
    expect(THEMES["v2-violet"]).toBe("theme-violet");
  });

  it("use the paywall board of their colour; v1 and /v2 keep the current paywall", () => {
    expect(PAYWALL_LOOK).toEqual({
      "v2-blue": "f",
      "v2-green": "f",
      "v2-graphite": "g",
      "v2-violet": "h",
    });
  });

  it("are v2-family funnels (emojis instead of option pictures), v1 is not", () => {
    for (const f of [...V2_VARIANTS, "v2" as const]) {
      expect(isV2Family(f), f).toBe(true);
      bindV1Store(f);
      expect(optionEmoji("situation", "work"), f).toBe("💼");
    }
    expect(isV2Family("v1")).toBe(false);
  });

  it("are listed in the funnel switcher at their own address; /v2 stays", () => {
    const at = (href: string) => FUNNELS.find((f) => f.href === href);
    expect(at("/v2")?.id).toBe("v2");
    for (const f of V2_VARIANTS) {
      expect(at(`/${f}`)?.storageKey, f).toBe(STORAGE_KEYS[f]);
      expect(funnelAt(`/${f}`).id).toBe(f);
    }
    expect(funnelAt("/v2").id).toBe("v2");
  });

  it("each have a page that renders its funnel", () => {
    for (const f of V2_VARIANTS) {
      const page = join(__dirname, `../app/${f}/page.tsx`);
      expect(existsSync(page), page).toBe(true);
      expect(readFileSync(page, "utf8")).toContain(`"${f}"`);
    }
  });
});
