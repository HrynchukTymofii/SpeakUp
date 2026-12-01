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

  it("states the stat the way the research found it, with the paper behind it", () => {
    expect(COPY.voicePerception.title).toMatch(/38%/);
    expect(COPY.voicePerception.source).toBe("Based on: Rousey & Holzman · JPSP, 1967");
  });

  it("shows a stand-in object until the illustration is added", () => {
    expect(COPY.voicePerception.art).toBeNull();
    expect(html()).toContain("/img/objects/mic-studio");
  });
});
