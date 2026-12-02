import { describe, expect, it } from "vitest";
import { COMPANY, LEGAL_DOCS, companyLine } from "./legal";

describe("legal footer", () => {
  it("has a page for Terms of Service, Privacy Policy and Cookie Policy", () => {
    expect(Object.values(LEGAL_DOCS)).toEqual(
      expect.arrayContaining(["Terms of Service", "Privacy Policy", "Cookie Policy"]),
    );
  });

  it("puts the short address and phone on one line that fits a 375 px screen", () => {
    expect(companyLine()).toBe(`${COMPANY.address} · ${COMPANY.phone}`);
    // ~6px per character at the footer's 11px Inter leaves room for about 55 characters.
    expect(companyLine().length).toBeLessThanOrEqual(55);
  });
});
