import { readFileSync } from "node:fs";
import { join } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { SCREEN } from "../content";
import { getV1 } from "../state";
import type { ScreenId } from "../types";
import { MultiQ, SingleQ } from "./Questions";
import v from "./v1.module.css";

const render = (C: typeof SingleQ, cur: ScreenId) =>
  renderToStaticMarkup(<C st={{ ...getV1(), cur }} next={() => {}} />);
const esc = (t: string) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const css = readFileSync(join(__dirname, "v1.module.css"), "utf8").split("\r\n").join("\n");

describe("screen 3 headline", () => {
  it("is one heading: the grey lead-in, then the question in black, same size", () => {
    const d = SCREEN.situation;
    expect(d.lead).toBe("Think about the last time speaking didn’t go as you wanted.");
    expect(d.title).toBe("What was the situation?");
    expect(d.sub).toBeUndefined();
    expect(render(SingleQ, "situation")).toMatch(
      // React marks the boundary between the space and the title with an empty <!-- --> comment.
      new RegExp(
        `<h1[^>]*><span class="${v.titleLead}">${esc(d.lead!)}</span> (<!-- -->)?${esc(d.title!)}</h1>`,
      ),
    );
  });

  it("styles the lead-in grey at the title's own size", () => {
    const at = css.indexOf("\n.titleLead {");
    const body = css.slice(at, css.indexOf("}", at));
    expect(body).toMatch(/color: var\(--muted\)/);
    expect(body).toMatch(/font: inherit/);
  });
});

describe("option card icons", () => {
  it("sit on the card with no tinted tile behind them", () => {
    for (const [C, id] of [
      [SingleQ, "situation"],
      [MultiQ, "difficulties"],
    ] as const) {
      const out = render(C, id);
      expect(out.match(new RegExp(`class="[^"]*${v.bareTile}[^"]*"`, "g"))?.length, id).toBe(
        SCREEN[id].opts!.length,
      );
    }
    const at = css.indexOf("\n.bareTile.bareTile {");
    expect(css.slice(at, css.indexOf("}", at))).toMatch(/background: none/);
  });
});
