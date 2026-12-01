import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { SCREEN } from "../content";
import { getV1 } from "../state";
import { SingleQ } from "./Questions";
import v from "./v1.module.css";

const PUBLIC = join(__dirname, "../../../../public");
const css = readFileSync(join(__dirname, "v1.module.css"), "utf8").split("\r\n").join("\n");
const block = (sel: string) => {
  const at = css.indexOf(`\n${sel} {`);
  if (at < 0) return "";
  const body = css.slice(at);
  return body.slice(body.indexOf("{") + 1, body.indexOf("}"));
};

describe("personality options with corner art", () => {
  const opts = SCREEN.personality.opts!;

  it("use the owner's kind pictures, as versioned WebPs that exist", () => {
    expect(opts.map((o) => o.art)).toEqual([
      "/img/options/kind/extrovert.webp?v=1",
      "/img/options/kind/introvert.webp?v=1",
      "/img/options/kind/ambivert.webp?v=1",
    ]);
    for (const o of opts) expect(existsSync(join(PUBLIC, o.art!.split("?")[0])), o.art).toBe(true);
  });

  it("render the picture in each row's art slot instead of the small tile", () => {
    const out = renderToStaticMarkup(
      <SingleQ st={{ ...getV1(), cur: "personality" }} next={() => {}} />,
    );
    expect(out.match(new RegExp(`class="${v.art}"`, "g"))).toHaveLength(3);
    for (const o of opts) expect(out).toContain(`src="${o.art}"`);
  });

  it("sit in the bottom-left corner with no padding, 10% taller than the row", () => {
    const art = block(".art");
    expect(art).toMatch(/position: absolute/);
    expect(art).toMatch(/left: 0/);
    expect(art).toMatch(/bottom: 0/);
    expect(art).toMatch(/height: 110%/);
  });

  it("are big cards with room between them (owner: bigger, more space)", () => {
    expect(block(".artRow.artRow")).toMatch(/--art-h: 88px/);
    expect(block(".artList.artList")).toMatch(/gap: 18px/);
    const out = renderToStaticMarkup(
      <SingleQ st={{ ...getV1(), cur: "personality" }} next={() => {}} />,
    );
    expect(out).toContain(v.artList);
  });
});
