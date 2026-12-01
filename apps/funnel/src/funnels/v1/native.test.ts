import { describe, expect, it } from "vitest";
import { SCREEN } from "./content";
import { nextId } from "./logic";

const off = { voiceCheck: false };

describe("native speaker question", () => {
  it("comes after the quiet screens and before the friend question", () => {
    expect(nextId("quiet_cost", {}, off)).toBe("native");
    expect(nextId("quiet", { quiet_count: "never" }, off)).toBe("native");
    expect(nextId("native", {}, off)).toBe("voice_now");
  });

  it("is a two-answer question saved as native_speaker", () => {
    const d = SCREEN.native;
    expect(d.kind).toBe("single");
    expect(d.key).toBe("native_speaker");
    expect(d.title).toBe("Are you a native English speaker?");
    expect(d.opts!.map((o) => o.v)).toEqual(["yes", "no"]);
    // Owner: just "Yes" / "No", no long answer cards.
    expect(d.opts!.map((o) => o.t)).toEqual(["Yes", "No"]);
  });
});
