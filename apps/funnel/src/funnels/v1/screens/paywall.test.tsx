import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import p from "@/app/plan/paywall.module.css";
import { COPY } from "../content";
import { getV1 } from "../state";
import { PRICE_SETS } from "@/config/funnel";
import { CheckoutBody, DraftReviews, Paywall } from "./Paywall";

const html = () =>
  renderToStaticMarkup(
    <Paywall
      st={{ ...getV1(), cur: "paywall", hist: ["hero", "age"], answers: { situation: "other" } }}
      next={() => {}}
    />,
  );

describe("v1 paywall", () => {
  it("has no back button", () => {
    expect(html()).not.toContain('aria-label="Back"');
  });

  it("opens with a video slot (placeholder until a clip is set)", () => {
    expect(COPY.paywall.video).toBeNull();
    const out = html();
    expect(out.indexOf('data-video="placeholder"')).toBeGreaterThan(-1);
    expect(out.indexOf('data-video="placeholder"')).toBeLessThan(out.indexOf(COPY.paywall.title));
  });

  it("replaces the Now → Goal chart with a 'Your plan' block of three animated tabs", () => {
    const out = html();
    expect(out).not.toContain(p.nowGoal);
    expect(out).toContain(COPY.paywall.yourPlan.title);
    // "Other situations" has no topic, so the plan falls back to "Communication".
    expect(out).toContain(`<span>${COPY.paywall.yourPlan.fallbackTopic}</span>`);
    expect(out).toMatch(/role="tablist"/);
    for (const t of COPY.paywall.yourPlan.tabs) expect(out).toContain(`>${t.label}<`);
    expect(out.match(/role="tab"/g)).toHaveLength(3);
  });

  it("recaps profile, focus and daily time, with no 'Moment' row (that screen is gone)", () => {
    const out = html();
    expect(out).not.toContain(">Moment<");
    expect(out).toContain(`>${COPY.paywall.recap.daily}<`);
  });

  it("keeps plans, FAQ and the money-back guarantee", () => {
    const out = html();
    expect(out).toContain(COPY.paywall.choose);
    expect(out).toContain(COPY.paywall.faqTitle);
    expect(out).toContain(COPY.paywall.guarantee);
  });
});

describe("draft reviews", () => {
  it("are written out (no [placeholders]) and marked as drafts", () => {
    expect(COPY.paywall.reviewsDraft).toBe(true);
    expect(COPY.paywall.reviews).toHaveLength(3);
    for (const [text, who] of COPY.paywall.reviews) expect(text + who).not.toMatch(/\[/);
  });

  it("render only where demo tools are on (never on production until real reviews replace them)", () => {
    expect(renderToStaticMarkup(<DraftReviews show />)).toContain(COPY.paywall.reviews[0][0]);
    expect(renderToStaticMarkup(<DraftReviews show={false} />)).toBe("");
  });
});

describe("checkout sheet", () => {
  const plan = PRICE_SETS.control[1];

  it("shows the 'not connected' note when there is no publishable key", () => {
    const out = renderToStaticMarkup(<CheckoutBody plan={plan} stripeKey={undefined} email="" />);
    expect(out).toContain(COPY.paywall.checkoutTitle);
    expect(out).not.toContain('data-stripe="payment"');
  });

  it("mounts Stripe's Payment Element when a publishable key is set", () => {
    const out = renderToStaticMarkup(
      <CheckoutBody plan={plan} stripeKey="pk_test_abc" email="a@b.co" />,
    );
    expect(out).toContain('data-stripe="payment"');
    expect(out).toContain(COPY.paywall.payTitle);
  });
});
