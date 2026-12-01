import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ui } from "@/components/ui/ui";
import { COPY } from "../content";
import { getV1 } from "../state";
import { EmailGate } from "./Special";
import v from "./v1.module.css";

const html = () =>
  renderToStaticMarkup(<EmailGate st={{ ...getV1(), cur: "email" }} next={() => {}} />);

describe("email screen", () => {
  it("asks for the email to receive your personal Unmuted plan, with 'Unmuted plan' in blue", () => {
    expect(COPY.email.title).toBe("Enter your email to receive your personal");
    expect(html()).toContain(`<span class="${v.blueText}">Unmuted plan</span>`);
  });

  it("has no weekly-tips checkbox and no plan-number badge", () => {
    const out = html();
    expect(out).not.toContain('type="checkbox"');
    expect(out).not.toContain("Plan #UM");
    expect("tips" in COPY.email).toBe(false);
  });

  it("pins the button at the bottom", () => {
    expect(html()).toMatch(new RegExp(`class="${ui.cta} ${v.emailCta}"><button[^>]*type="submit"`));
  });

  it("restyles the valid-email box: blue tint, gift, BONUS in blue", () => {
    expect(COPY.email.bonus).toBe("Make sure your email is valid – don’t miss your *BONUS!*");
    expect(html()).toContain(v.bonus);
  });
});
