import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ui } from "@/components/ui/ui";
import { COMMIT_TIMING, Commit, commitSlides } from "./Reflections";
import { getV1 } from "../state";
import v from "./v1.module.css";

const NOW = new Date(2026, 11, 1, 12);

describe("commitment screen (before the paywall)", () => {
  it("has three slides: by the early date, by the plan end, then Let's go", () => {
    expect(commitSlides({ minutes_per_day: "10" }, NOW)).toEqual([
      { lead: "By January 17", main: "Pause", accent: "when it matters." },
      { lead: "By January 26", main: "Say it once.", accent: "Be understood." },
      { lead: "", main: "Let’s go!", accent: "" },
    ]);
  });

  it("starts blank: no text, no dots, no button, no wave", () => {
    const out = renderToStaticMarkup(<Commit st={{ ...getV1(), cur: "commit" }} next={() => {}} />);
    expect(out).toContain(v.landing);
    expect(out).not.toContain("By ");
    expect(out).not.toContain(v.dots);
    expect(out).not.toContain('<button type="button" class="' + ui.btn);
  });

  it("lands each slide (big → normal), holds, then leaves fast; moves on 1s after the last", () => {
    expect(COMMIT_TIMING).toEqual({ blank: 500, land: 700, hold: 1500, leave: 350, last: 1000 });
  });
});
