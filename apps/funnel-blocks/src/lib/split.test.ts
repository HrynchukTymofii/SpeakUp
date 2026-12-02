import { describe, expect, it } from "vitest";
import { splitOverrides } from "./split";

describe("?split= demo override", () => {
  it("reads node:branch pairs when demo tools are on", () => {
    expect(splitOverrides("?split=paywall-test:b,hero-test:control", true)).toEqual({
      "paywall-test": "b",
      "hero-test": "control",
    });
  });

  it("is ignored without demo tools (production)", () => {
    expect(splitOverrides("?split=paywall-test:b", false)).toBeUndefined();
  });

  it("drops a malformed value instead of forcing anything", () => {
    expect(splitOverrides("?split=Paywall:B", true)).toBeUndefined();
    expect(splitOverrides("?split=no-colon", true)).toBeUndefined();
    expect(splitOverrides("?other=1", true)).toBeUndefined();
  });
});
