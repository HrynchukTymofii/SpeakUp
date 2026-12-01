import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { COPY } from "../content";
import { getV1 } from "../state";
import type { Answers } from "../types";
import { PersonalityFit } from "./Reflections";

const html = (personality: Answers["personality"]) =>
  renderToStaticMarkup(
    <PersonalityFit
      st={{ ...getV1(), cur: "personality_fit", answers: { personality } }}
      next={() => {}}
    />,
  );

describe("personality reflection", () => {
  it.each(["extrovert", "introvert", "both"] as const)("speaks to a %s", (p) => {
    const out = html(p);
    expect(out).toContain(COPY.personalityFit[p].title);
  });

  it.each(["extrovert", "introvert", "both"] as const)(
    "%s plays the silent looping video at the top",
    (p) => {
      const out = html(p);
      expect(out).toMatch(/<video[^>]*src="\/video\/personality\.mp4"/);
      expect(out).toMatch(/<video[^>]*muted/);
      expect(out).toMatch(/<video[^>]*loop/);
      expect(out.indexOf("<video")).toBeLessThan(out.indexOf(COPY.personalityFit[p].title));
    },
  );

  it("falls back to the 'both' message when the answer is missing", () => {
    expect(html(undefined)).toContain(COPY.personalityFit.both.title);
  });
});
