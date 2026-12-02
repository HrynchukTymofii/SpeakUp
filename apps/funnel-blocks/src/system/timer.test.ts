import { describe, expect, it } from "vitest";
import { PROGRESS_KEY_PREFIX } from "@/config/funnel";
import { TIMER_MS } from "./logic";
import { TIMER_KEY, startTimer } from "./timer";

function memory(): Pick<Storage, "getItem" | "setItem"> & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (k) => data.get(k) ?? null,
    setItem: (k, v) => void data.set(k, v),
  };
}

describe("paywall timer", () => {
  it("is kept under the progress prefix, so 'start over' clears it", () => {
    expect(TIMER_KEY.startsWith(PROGRESS_KEY_PREFIX)).toBe(true);
  });

  it("starts on the first paywall view and keeps its deadline on a reload", () => {
    const st = memory();
    expect(startTimer(st, "s1", 1_000)).toBe(1_000 + TIMER_MS);
    expect(startTimer(st, "s1", 50_000)).toBe(1_000 + TIMER_MS);
  });

  it("starts again for a new session and ignores a corrupted entry", () => {
    const st = memory();
    startTimer(st, "s1", 1_000);
    expect(startTimer(st, "s2", 9_000)).toBe(9_000 + TIMER_MS);
    st.data.set(TIMER_KEY, "{not json");
    expect(startTimer(st, "s2", 20_000)).toBe(20_000 + TIMER_MS);
  });
});
