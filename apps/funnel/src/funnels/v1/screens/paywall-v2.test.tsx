import { readFileSync } from "node:fs";
import { join } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { PricePlan } from "@/services/types";
import { PlansProvider } from "../plans";
import { getV1 } from "../state";
import type { PaywallLook } from "../keys";
import { PW2 } from "../paywall-v2";
import { Paywall } from "./Paywall";
import { PaywallV2, paywallFor } from "./PaywallV2";
import s from "./PaywallV2.module.css";

const plan = (over: Partial<PricePlan>): PricePlan => ({
  id: "w4",
  stripePriceId: "price_x",
  name: "x",
  introAmount: 2999,
  introLabel: "for 12 weeks",
  strikeAmount: 5999,
  renewAmount: 5999,
  renewLabel: "every 12 weeks",
  perDay: 36,
  bestValue: false,
  currency: "usd",
  ...over,
});
const PLANS: PricePlan[] = [
  plan({
    id: "w1",
    introAmount: 1799,
    strikeAmount: 2999,
    renewAmount: 2999,
    introLabel: "for 4 weeks",
    renewLabel: "every 4 weeks",
    perDay: 64,
  }),
  plan({ id: "w4" }),
  plan({
    id: "w12",
    introAmount: 4499,
    strikeAmount: 8999,
    renewAmount: 8999,
    introLabel: "for 24 weeks",
    renewLabel: "every 24 weeks",
    perDay: 27,
    bestValue: true,
  }),
];
const ANSWERS = {
  gender: "man" as const,
  situation: "presentation",
  difficulties: ["fast", "nervous"],
  voice_now: ["fast"],
  voice_goal: ["calm", "confident"],
  minutes_per_day: "10",
};

const render = (look: PaywallLook, showReviews = false) =>
  renderToStaticMarkup(
    <PlansProvider plans={PLANS}>
      <PaywallV2
        st={{ ...getV1(), cur: "paywall", answers: ANSWERS }}
        next={() => {}}
        look={look}
        showReviews={showReviews}
      />
    </PlansProvider>,
  );
const count = (html: string, needle: string) => html.split(needle).length - 1;

describe.each(["f", "g", "h"] as const)("new paywall, look %s", (look) => {
  const out = render(look);

  it("shows the plans twice: at the top and again at the bottom, the 12-week plan chosen", () => {
    expect(count(out, 'role="radiogroup"')).toBe(2);
    expect(count(out, 'role="radio"')).toBe(6);
    expect(count(out, 'aria-checked="true"')).toBe(2);
    expect(out).toContain('id="plans-top"');
    expect(out).toContain('id="plans"');
    expect(count(out, "Calm &amp; confident · 10 min/day")).toBe(2);
  });

  it("prices: today's first payment, the old price struck through, the price per day", () => {
    expect(out).toContain("$29.99");
    expect(out).toContain("<s");
    expect(out).toContain("$59.99");
    expect(count(out, `>${look === "h" ? "$0.36" : "36"}<`)).toBeGreaterThanOrEqual(2);
  });

  it("has every section of the board, in order", () => {
    const at = [
      'id="plans-top"',
      PW2.includesSub,
      PW2.unlock[0][0],
      PW2.faq[0][0],
      'id="plans"',
      PW2.moneyBack.title,
      PW2.footer,
    ].map((t) => out.indexOf(t));
    expect(
      at.every((i) => i >= 0),
      String(at),
    ).toBe(true);
    expect([...at].sort((a, b) => a - b)).toEqual(at);
  });

  it("builds 'Your plan includes' from the answers", () => {
    for (const t of ["10 min a day", "Speaking too fast", "Your presentation"])
      expect(out).toContain(t);
  });

  it("states the renewal terms in full by the second button and links the legal pages", () => {
    expect(out).toContain("it renews at $59.99 every 12 weeks until you cancel");
    for (const href of ["/legal/terms", "/legal/privacy", "/legal/subscription"])
      expect(out).toContain(`href="${href}"`);
    expect(out).toContain('href="mailto:');
  });

  it("uses the board's button wording", () => {
    expect(count(out, `>${PW2.cta[look](PLANS[1])}<`)).toBe(2);
  });

  it("hides the draft reviews where they mustn't show (production)", () => {
    expect(out).not.toContain(PW2.reviews[0].text);
    expect(render(look, true)).toContain(PW2.reviews[0].text);
  });

  it("puts the hanging intro-offer tag in the header, linking to the plans", () => {
    expect(out).toContain(`aria-label="${PW2.tag}"`);
    expect(out).toContain('href="#plans-top"');
  });
});

describe("new paywall: what differs per board", () => {
  it("F (blue, green): a label on every plan card", () => {
    const out = render("f");
    expect(count(out, `class="${s.labelF}`)).toBe(6);
    expect(out).toContain("Intro offer · 40% off");
  });

  it("G (graphite): a label bar only on the popular and best-value plans, which say what they save", () => {
    const out = render("g");
    expect(count(out, `class="${s.labelBarG}`)).toBe(4);
    expect(out).toContain("12 weeks &amp; save 50%");
    expect(out).toContain("Ready to sound calm and clear?");
  });

  it("G: the label bar is part of the plan you tap (owner: tapping 'Most popular' did nothing)", () => {
    const out = render("g");
    const inside = out
      .split('role="radio"')
      .slice(1)
      .map((b) => b.slice(0, b.indexOf("</button>")))
      .filter((b) => b.includes(s.labelBarG));
    expect(inside).toHaveLength(4);
  });

  it("H (violet): badges, 'Cancel anytime' and one review at a time", () => {
    const out = render("h", true);
    expect(count(out, `class="${s.badgeH}`)).toBe(4);
    expect(count(out, PW2.cancel)).toBe(2);
    expect(count(out, `class="${s.reviewDot}`)).toBe(PW2.reviews.length);
    expect(out).toContain(PW2.reviews[0].text);
    expect(out).not.toContain(PW2.reviews[1].text);
  });
});

describe("which paywall a funnel shows", () => {
  it("the v2 variants get the new one in their board's layout; v1 and /v2 keep theirs", () => {
    expect(paywallFor("v1")).toBe(Paywall);
    expect(paywallFor("v2")).toBe(Paywall);
    for (const f of ["v2-blue", "v2-green", "v2-graphite", "v2-violet"] as const)
      expect(paywallFor(f)).not.toBe(Paywall);
  });
});

describe("new paywall header", () => {
  it("starts F's headline below the hanging price tag (string 34px + tag 128px), so no line runs under it", () => {
    const css = readFileSync(join(__dirname, "PaywallV2.module.css"), "utf8")
      .split("\r\n")
      .join("\n");
    const rule = (sel: string) => {
      const at = css.indexOf(`\n${sel} {`);
      return at < 0 ? "" : css.slice(at, css.indexOf("}", at));
    };
    // Header padding 28px + logo 24px + the headline's top margin must clear the tag's bottom (~160px).
    const margin = Number(rule(".f .headline").match(/margin-top:\s*(\d+)px/)?.[1] ?? 0);
    expect(28 + 24 + margin).toBeGreaterThanOrEqual(168);
  });
});

describe("new paywall on a wide screen (owner: backgrounds run to the window's edges)", () => {
  const css = readFileSync(join(__dirname, "PaywallV2.module.css"), "utf8")
    .split("\r\n")
    .join("\n");
  // The last rule for a selector: ".h .plans" also opens a shared ".g .plans, .h .plans" rule further up.
  const rule = (sel: string) => {
    const at = css.lastIndexOf(`\n${sel} {`);
    return at < 0 ? "" : css.slice(at, css.indexOf("}", at));
  };
  it.each([
    [".h .plans", "var(--surface)"],
    [".g .plansAgain", "var(--pw-tint)"],
  ])("%s paints its background full width, clipped to its own height", (sel, colour) => {
    const r = rule(sel);
    expect(r).toContain(`box-shadow: 0 0 0 100vmax ${colour}`);
    expect(r).toContain("clip-path: inset(0 -100vmax)");
  });

  it("runs the header's colour and dot grid to the window's edges, without sideways scroll", () => {
    // A band behind the column, exactly as wide as the page (left/right 0), with the header's colour and dots.
    const band = rule(".heroBand");
    expect(band).toContain("position: absolute");
    expect(band).toContain("left: 0");
    expect(band).toContain("right: 0");
    expect(band).toContain("background-color: var(--pw-main)");
    expect(band).toMatch(/background-image: radial-gradient\(/);
    // The header keeps its own dots in the column; nothing stretches past the page or clips the root.
    expect(rule(".hero")).toMatch(/background-image: radial-gradient\(/);
    expect(css).not.toContain("100vmax var(--pw-main)");
    expect(css).not.toContain("overflow-x: clip");
    // The band sits behind <body>; body's own background (the same colour as the root's) would hide it.
    expect(css).toMatch(/:global\(body\):has\(> \.heroBand\) \{\s*background: transparent;/);
    expect(css).not.toContain("@media (min-width: 431px)");
  });

  it("centres the main button's label in every layout", () => {
    const r = rule(".cta");
    expect(r).toContain("justify-content: center");
    expect(r).toContain("text-align: center");
  });

  it("gives F's review stars a raised, 3D look (board F)", () => {
    expect(rule(".f .stars")).toMatch(/text-shadow:[^;]*0 1px 0[^;]*0 2px 0[^;]*0 4px 6px/s);
  });

  it("lifts F's plan sheet off the header with a dark shadow", () => {
    expect(rule(".f .plansTop")).toMatch(/box-shadow:[^;]*rgba\(0, 0, 0, 0\.(1[5-9]|[2-9])/s);
  });

  it("F's sheet is the header colour behind its rounded top band, so no white shows at the corners", () => {
    expect(rule(".f .plans")).toMatch(
      /background: linear-gradient\(\s*var\(--pw-main\) 0 \d+px,\s*var\(--surface\) \d+px\s*\)/,
    );
  });

  it("F's top sheet lifts off the header with the theme's glow: dark on blue, light on green's dark header", () => {
    expect(rule(".f .plansTop")).toMatch(/var\(--pw-lift, 0 -6px 18px rgba\(0, 0, 0, 0\.2\)\)/);
    const green = readFileSync(join(__dirname, "../../../styles/theme-green.css"), "utf8");
    // Owner: green's white glow a third the size of blue's dark one (6px up, 18px blur -> 2px, 6px).
    expect(green).toMatch(/--pw-lift:\s*0 -2px 6px rgba\(255, 255, 255, 0\.3\);/);
  });
});
