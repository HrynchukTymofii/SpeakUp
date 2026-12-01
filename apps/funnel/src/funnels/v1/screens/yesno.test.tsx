import { readFileSync } from "node:fs";
import { join } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { getV1 } from "../state";
import type { ScreenId } from "../types";
import { YesNoQ } from "./Questions";

const icons = (cur: ScreenId) =>
  [
    ...renderToStaticMarkup(<YesNoQ st={{ ...getV1(), cur }} next={() => {}} />).matchAll(
      /data-icon="(\w+)"/g,
    ),
  ].map((m) => m[1]);

const css = readFileSync(join(__dirname, "v1.module.css"), "utf8").split("\r\n").join("\n");
const block = (sel: string) => {
  const at = css.indexOf(`\n${sel} {`);
  return at < 0 ? "" : css.slice(at, css.indexOf("}", at));
};

describe("yes/no answers", () => {
  it("show a yes / no symbol on each button", () => {
    expect(icons("q_repeat")).toEqual(["check", "close"]);
    expect(icons("q_fillers")).toEqual(["check", "close"]);
  });

  it("give 'Sometimes' its own in-between symbol", () => {
    expect(icons("q_write")).toEqual(["check", "minus", "close"]);
  });

  it("are taller buttons: 112px side by side, 76px when stacked", () => {
    expect(block(".yesNoBtn.yesNoBtn")).toMatch(/min-height: 76px/);
    expect(block(".yesNo2 .yesNoBtn.yesNoBtn")).toMatch(/min-height: 112px/);
  });

  it("sit inline before the word, with no circle behind them; the cross is red", () => {
    expect(block(".yesNo2 .yesNoBtn.yesNoBtn")).not.toMatch(/flex-direction: column/);
    expect(block(".ynIcon")).not.toMatch(/background/);
    expect(block(".yn_close .ynIcon")).toMatch(/color: var\(--danger\)/);
    expect(block(".yn_check .ynIcon")).toMatch(/color: var\(--good\)/);
  });
});
