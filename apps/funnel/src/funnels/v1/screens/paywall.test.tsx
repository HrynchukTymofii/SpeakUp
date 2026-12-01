import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import p from "@/app/plan/paywall.module.css";
import { COPY } from "../content";
import { getV1 } from "../state";
import { DraftReviews, Paywall } from "./Paywall";

const html = () =>
  renderToStaticMarkup(
    <Paywall
      st={{ ...getV1(), cur: "paywall", hist: ["hero", "age"], answers: { main_goal: "meetings" } }}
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
    // main_goal "meetings" isn't a known goal, so the topic falls back to "Communication".
    expect(out).toContain(`<span>${COPY.paywall.yourPlan.fallbackTopic}</span>`);
    expect(out).toMatch(/role="tablist"/);
    for (const t of COPY.paywall.yourPlan.tabs) expect(out).toContain(`>${t.label}<`);
    expect(out.match(/role="tab"/g)).toHaveLength(3);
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
