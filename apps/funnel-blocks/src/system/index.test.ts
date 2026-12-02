import { LOADER_TEMPLATES, type FunnelTemplateId } from "@speakup/shared";
import { describe, expect, it } from "vitest";
import { Loader } from "./Loader";
import { Paywall } from "./Paywall";
import { LOADER_QUESTIONS, SYSTEM_TEMPLATES, systemScreens } from "./index";

describe("system screen registry", () => {
  it("draws both plan loader templates with the loader and the paywall with the paywall", () => {
    for (const t of LOADER_TEMPLATES) expect(systemScreens[t]).toBe(Loader);
    expect(systemScreens.paywall).toBe(Paywall);
  });

  it("registers exactly the templates it lists", () => {
    expect(Object.keys(systemScreens).sort()).toEqual([...SYSTEM_TEMPLATES].sort());
    const templates: readonly FunnelTemplateId[] = SYSTEM_TEMPLATES;
    expect(templates).toContain("paywall");
  });

  it("lists the loader's questions for the definition (kebab-case keys, one per step)", () => {
    expect(LOADER_QUESTIONS).toHaveLength(3);
    for (const q of LOADER_QUESTIONS) expect(q.key).toMatch(/^[a-z0-9-]{1,64}$/);
  });
});
