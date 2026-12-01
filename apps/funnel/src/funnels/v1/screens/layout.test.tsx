import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { SCREEN } from "../content";
import { getV1 } from "../state";
import type { ScreenId } from "../types";
import { Age, ChipsQ, Leaders, Minutes, MultiQ, SingleQ, When, YesNoQ } from "./Questions";
import v from "./v1.module.css";

const idOf = (kind: string) =>
  (Object.keys(SCREEN) as ScreenId[]).find((id) => SCREEN[id].kind === kind)!;
const html = (C: typeof Age, cur: ScreenId) =>
  renderToStaticMarkup(<C st={{ ...getV1(), cur }} next={() => {}} />);

describe("v1 question screens", () => {
  // Options sit in the bottom block, in thumb reach on a phone.
  it.each([
    ["age", Age, "age"],
    ["single", SingleQ, idOf("single")],
    ["yes/no", YesNoQ, idOf("yesno")],
    ["multi", MultiQ, idOf("multi")],
    ["chips", ChipsQ, idOf("chips")],
    ["leaders", Leaders, "leaders"],
    ["minutes", Minutes, "minutes"],
    ["when", When, "when"],
  ] as const)("%s puts its options in the bottom block", (_, C, id) => {
    const out = html(C, id as ScreenId);
    expect(v.bottom).toBeTruthy();
    expect(out).toMatch(new RegExp(`class="${v.bottom}"><div[^>]*role="(radio)?group"`));
  });

  it("age has a one-line subtitle on why we ask", () => {
    expect(SCREEN.age.sub).toBe("This makes your assessment more accurate.");
    // 15px Inter on a 375 px screen (335 px of text width) fits about 42 characters.
    expect(SCREEN.age.sub!.length).toBeLessThanOrEqual(42);
  });
});
