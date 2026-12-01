import { describe, expect, it } from "vitest";
import { listPress } from "./EmailField";

// iOS Safari blurs the input on a tap even when pointerdown is cancelled, so the list used to close before the
// tap's click reached a row: the suggestions could not be picked on a phone.
describe("email suggestions on a phone", () => {
  it("keep the list open while a row is being tapped", () => {
    const p = listPress();
    expect(p.blurCloses()).toBe(true);
    p.down();
    expect(p.blurCloses()).toBe(false);
    p.end();
    expect(p.blurCloses()).toBe(true);
  });
});
