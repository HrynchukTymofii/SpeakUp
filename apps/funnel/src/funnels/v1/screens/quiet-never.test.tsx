import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { COPY } from "../content";
import { nextId } from "../logic";
import { getV1 } from "../state";
import { QuietNever } from "./Reflections";
import v from "./v1.module.css";

const off = { voiceCheck: false };

describe("'Never' stays quiet: its own reflection (owner, 1.12.2026)", () => {
  it("shows only after 'Never', in place of the cost screen", () => {
    expect(nextId("quiet", { quiet_count: "never" }, off)).toBe("quiet_never");
    expect(nextId("quiet", { quiet_count: "1-3" }, off)).toBe("quiet_cost");
    expect(nextId("quiet_cost", { quiet_count: "1-3" }, off)).toBe("native");
    expect(nextId("quiet_never", { quiet_count: "never" }, off)).toBe("native");
  });

  it("is a full-colour screen: the picture, 'Impressive', a line, then Continue", () => {
    const N = COPY.quietNever;
    expect(N.title).toBe("Impressive");
    expect(N.art).toBe("/img/scenes/quiet-never.webp?v=1");
    const out = renderToStaticMarkup(
      <QuietNever st={{ ...getV1(), cur: "quiet_never" }} next={() => {}} />,
    );
    expect(out).toContain(v.dark);
    const at = [`src="${N.art}"`, N.title, N.sub.replace(/’/g, "’"), COPY.continue].map((t) =>
      out.indexOf(t),
    );
    expect(at.every((i) => i >= 0)).toBe(true);
    expect([...at].sort((a, b) => a - b)).toEqual(at);
  });
});
