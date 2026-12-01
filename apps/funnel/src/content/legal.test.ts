import { describe, expect, it } from "vitest";
import { COPY } from "@/funnels/v1/content";
import { COMPANY, LEGAL_DOCS } from "./legal";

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

  it("shows the company's name, address, phone and email", () => {
    for (const v of Object.values(COMPANY)) expect(v.trim()).not.toBe("");
    expect(Object.keys(COMPANY)).toEqual(["name", "address", "phone", "email"]);
  });
});
