// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import {
  analyticsAllowed,
  CONSENT_COOKIE,
  consentRegion,
  readConsent,
  REGION_COOKIE,
  writeConsent,
} from "./consent";

const clearCookies = () => {
  for (const name of [CONSENT_COOKIE, REGION_COOKIE]) {
    document.cookie = `${name}=; Max-Age=0; Path=/`;
  }
};
afterEach(clearCookies);

describe("consent", () => {
  it("asks in the EU, the EEA, the UK and Switzerland, and wherever the country is unknown", () => {
    for (const country of ["DE", "FR", "PL", "NO", "IS", "GB", "CH"]) {
      expect(consentRegion(country)).toBe("ask");
    }
    expect(consentRegion(null)).toBe("ask");
    expect(consentRegion("US")).toBe("none");
    expect(consentRegion("UA")).toBe("none");
  });

  it("analytics run where nobody is asked, or once the visitor accepts", () => {
    expect(analyticsAllowed("none", undefined)).toBe(true);
    expect(analyticsAllowed("ask", undefined)).toBe(false);
    expect(analyticsAllowed("ask", "granted")).toBe(true);
    expect(analyticsAllowed("ask", "denied")).toBe(false);
    // No region cookie yet (a cached page): ask, to be safe.
    expect(analyticsAllowed(undefined, undefined)).toBe(false);
  });

  it("remembers the choice in a cookie", () => {
    expect(readConsent()).toBeUndefined();
    writeConsent("granted");
    expect(readConsent()).toBe("granted");
    writeConsent("denied");
    expect(readConsent()).toBe("denied");
  });
});
