import { describe, expect, it } from "vitest";
import { bannerVisible, quizSpot } from "./ConsentBanner";

const undecided = { consent: null, reopened: false } as const;

describe("consent banner placement", () => {
  // Meta ads point at /v1 (and /v2, same screens): EU visitors there must be asked on the opener.
  it("shows inline on the v1 hero for an undecided visitor", () => {
    expect(bannerVisible({ placement: "inline", at: "entry", ...undecided })).toBe(true);
  });

  it("shows floating on the v1 paywall for an undecided visitor", () => {
    expect(bannerVisible({ placement: "floating", at: "paywall", ...undecided })).toBe(true);
  });

  it("does not show inline on the paywall or floating on the opener", () => {
    expect(bannerVisible({ placement: "inline", at: "paywall", ...undecided })).toBe(false);
    expect(bannerVisible({ placement: "floating", at: "entry", ...undecided })).toBe(false);
  });

  it("keeps the quiz rules: inline only on / at Q1, floating only on /plan", () => {
    expect(quizSpot("/", "Q1")).toBe("entry");
    expect(quizSpot("/", "Q2")).toBe(null);
    expect(quizSpot("/plan", "Q1")).toBe("paywall");
    // The v1 funnel places its own banners; the quiz rules must not fire on its paths.
    expect(quizSpot("/v1", "Q1")).toBe(null);
    expect(quizSpot("/v2", "Q1")).toBe(null);
    expect(quizSpot("/legal/privacy", "Q1")).toBe(null);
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
