import { describe, expect, it } from "vitest";
import { bannerVisible } from "./ConsentBanner";

const undecided = { consent: null, reopened: false } as const;

describe("consent banner placement", () => {
  // EU visitors from an ad must be asked on the opener.
  it("shows inline on the opener for an undecided visitor", () => {
    expect(bannerVisible({ placement: "inline", at: "entry", ...undecided })).toBe(true);
  });

  it("shows floating on the paywall for an undecided visitor", () => {
    expect(bannerVisible({ placement: "floating", at: "paywall", ...undecided })).toBe(true);
  });

  it("does not show inline on the paywall or floating on the opener", () => {
    expect(bannerVisible({ placement: "inline", at: "paywall", ...undecided })).toBe(false);
    expect(bannerVisible({ placement: "floating", at: "entry", ...undecided })).toBe(false);
  });

  it("hides once decided, unless reopened from Cookie settings", () => {
    for (const consent of ["granted", "denied"] as const) {
      expect(bannerVisible({ placement: "inline", at: "entry", consent, reopened: false })).toBe(
        false,
      );
      expect(
        bannerVisible({ placement: "floating", at: "paywall", consent, reopened: false }),
      ).toBe(false);
      expect(bannerVisible({ placement: "floating", at: "paywall", consent, reopened: true })).toBe(
        true,
      );
    }
  });

  it("never shows off its spot, even when reopened", () => {
    expect(bannerVisible({ placement: "floating", at: null, consent: null, reopened: true })).toBe(
      false,
    );
  });
});
