import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { SCREEN } from "../content";
import { getV1 } from "../state";
import { YesNoQ } from "./Questions";
import v from "./v1.module.css";

const html = () =>
  renderToStaticMarkup(<YesNoQ st={{ ...getV1(), cur: "native" }} next={() => {}} />);

describe("native speaker question: the yes / no tiles used elsewhere", () => {
  it("puts Yes and No side by side, with the check and cross icons", () => {
    const out = html();
    expect(out).toContain(v.yesNo2);
    expect(out).toContain(v.yn_check);
    expect(out).toContain(v.yn_close);
  });

  it("asks it as a plain question, not an 'Is this you?' quote card", () => {
    const out = html();
    expect(out).toContain(`">${SCREEN.native.title}</h1>`);
    expect(out).not.toContain("Is this you?");
  });
});
