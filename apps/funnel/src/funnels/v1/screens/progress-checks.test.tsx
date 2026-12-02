import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Header } from "@/components/ui/ui";
import s from "@/components/ui/ui.module.css";
import { getV1 } from "../state";
import type { ScreenId } from "../types";
import { Frame } from "./parts";

const nodes = (html: string) => html.split(`class="${s.node}`).slice(1);
const checked = (node: string) => node.slice(0, node.indexOf("</span>")).includes("<svg");

/** Section 3 ("How others hear you"): circles 1 and 2 are passed, 3 is the one being worked towards. */
const v1Header = (cur: ScreenId = "native") =>
  renderToStaticMarkup(
    <Frame st={{ ...getV1(), cur, hist: ["hero"] }}>
      <p>body</p>
    </Frame>,
  );

describe("v1 / v2 progress circles (owner, 2026-12-02)", () => {
  it("put a check in every passed circle except the first", () => {
    const n = nodes(v1Header("native"));
    expect(n).toHaveLength(5);
    expect(n.map(checked)).toEqual([false, true, true, false, false]);
  });

  it("show no check in section 1 (only the start circle is passed)", () => {
    expect(nodes(v1Header("situation")).map(checked)).toEqual([false, false, false, false, false]);
  });

  it("draw the check white", () => {
    const n = nodes(v1Header("native"))[1];
    expect(n.slice(0, n.indexOf("</svg>"))).toMatch(/stroke="(#fff|#ffffff|white)"/i);
  });

  it("leave the quiz's header as it was: no checks unless asked for", () => {
    const html = renderToStaticMarkup(<Header stage={{ n: 3, label: "x" }} fill={0.5} />);
    expect(nodes(html).some(checked)).toBe(false);
  });
});
