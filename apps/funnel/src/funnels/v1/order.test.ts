import { describe, expect, it } from "vitest";
import { ORDER, SCREEN, SECTIONS } from "./content";
import { nextId } from "./logic";

const off = { voiceCheck: false };

describe("how-you-sound order (owner, 1.12.2026)", () => {
  it("asks about staying quiet right after being talked over, then its result", () => {
    expect(nextId("talked_over", {}, off)).toBe("quiet");
    expect(nextId("quiet", { quiet_count: "4-10" }, off)).toBe("quiet_cost");
  });

  it("keeps every section in one run, so the progress bar never jumps back", () => {
    const secs = ORDER.map((id) => SCREEN[id].section);
    expect(secs).toEqual([...secs].sort((a, b) => a - b));
    expect(SCREEN.quiet.section).toBe(2);
    expect(SCREEN.voice_now.section).toBe(3);
    expect(SECTIONS[3]).toBe("How others hear you");
  });
});
