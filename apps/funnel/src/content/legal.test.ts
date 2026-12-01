import { describe, expect, it } from "vitest";
import { COPY } from "@/funnels/v1/content";
import { COMPANY, LEGAL_DOCS, companyLine } from "./legal";

describe("v1 first-screen legal footer", () => {
  it("links Terms of Service, Privacy Policy and Cookie Policy to real legal pages", () => {
    const links = COPY.hero.links;
    expect(links.map((l) => l.label)).toEqual([
      "Terms of Service",
      "Privacy Policy",
      "Cookie Policy",
    ]);
    for (const l of links) expect(LEGAL_DOCS[l.doc]).toBe(l.label);
  });

  it("has no 'By continuing you agree' line", () => {
    expect("legal" in COPY.hero).toBe(false);
  });

  it("puts the short address and phone on one line that fits a 375 px screen", () => {
    expect(companyLine()).toBe(`${COMPANY.address} · ${COMPANY.phone}`);
    // ~6px per character at the footer's 11px Inter leaves room for about 55 characters.
    expect(companyLine().length).toBeLessThanOrEqual(55);
  });
});
