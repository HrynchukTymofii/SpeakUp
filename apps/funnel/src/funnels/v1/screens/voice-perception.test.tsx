import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { COPY, SCREEN } from "../content";
import { nextId } from "../logic";
import { getV1 } from "../state";
import { VoicePerception } from "./Reflections";
import v from "./v1.module.css";

const off = { voiceCheck: false };
const html = () =>
  renderToStaticMarkup(
    <VoicePerception st={{ ...getV1(), cur: "voice_perception" }} next={() => {}} />,
  );

describe("'you don't hear your own voice' screen (after the friend question)", () => {
  it("replaces the changing-text 'wins' screen", () => {
    expect(Object.keys(SCREEN)).not.toContain("wins");
    expect(nextId("voice_now", {}, off)).toBe("voice_perception");
    expect(nextId("voice_perception", {}, off)).toBe("voice_goal");
  });

  it("is a full-colour screen: picture, the stat, the why, its source, then Continue", () => {
    const P = COPY.voicePerception;
    const out = html();
    expect(out).toContain(v.dark);
    const at = ['data-art="voice"', P.title, P.body, P.source, COPY.continue].map((t) =>
      out.indexOf(t.replace(/&/g, "&amp;")),
    );
    expect(at.every((i) => i >= 0)).toBe(true);
    expect([...at].sort((a, b) => a - b)).toEqual(at);
  });

  it("leads with the 62% who don't recognise their voice (100% − the study's 38%), with the paper behind it", () => {
    expect(COPY.voicePerception.title).toBe(
      "62% of people don’t recognise their own recorded voice right away",
    );
    expect(COPY.voicePerception.source).toBe("Based on: Rousey & Holzman · JPSP, 1967");
  });

  it("plays the owner's clip of a woman speaking into a studio mic, in place of the still picture", () => {
    expect(COPY.voicePerception.video).toBe("/video/voice.mp4");
    const out = html();
    expect(out).toMatch(/<video[^>]*src="\/video\/voice\.mp4"/);
    for (const attr of ["autoPlay", "muted", "loop", "playsInline"])
      expect(out.toLowerCase()).toContain(attr.toLowerCase());
    expect(out).not.toContain("voice-mic.webp");
  });
});
