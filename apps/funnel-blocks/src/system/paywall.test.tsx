// @vitest-environment jsdom
import { UNMUTED_KEYS as K } from "@speakup/funnel-renderer/custom";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { SystemScreenProps } from "@speakup/funnel-renderer/custom";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PRICE_SETS } from "@/config/funnel";
import type { PricePlan } from "@/services/types";

const tracking = vi.hoisted(() => ({ identify: vi.fn(), track: vi.fn(), event: vi.fn() }));
vi.mock("@/services", () => ({ services: { tracking } }));

const { PAYWALL_COPY } = await import("./copy");
const { CheckoutBody, DraftReviews, Paywall } = await import("./Paywall");
const { PlansProvider } = await import("./plans");

function session(over: Partial<SystemScreenProps> = {}): SystemScreenProps {
  return {
    answers: { situation: "other" },
    setAnswer: vi.fn(),
    next: vi.fn(),
    sessionId: "session-1",
    onEvent: vi.fn(),
    nodeId: "paywall",
    node: { template: "paywall" } as SystemScreenProps["node"],
    ...over,
  };
}

/** Plans as lib/stripe-plans.ts loads them from Stripe: other amounts than the configured fallback. */
const STRIPE_PLANS: PricePlan[] = PRICE_SETS.control.map((p, i) => ({
  ...p,
  name: `Stripe plan ${i + 1}`,
  introAmount: 1111 * (i + 1),
  strikeAmount: 2222 * (i + 1),
}));

const html = (props = session()) =>
  renderToStaticMarkup(
    <PlansProvider plans={STRIPE_PLANS}>
      <Paywall {...props} />
    </PlansProvider>,
  );

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
});
afterEach(cleanup);

describe("paywall (system screen)", () => {
  it("shows the prices the page loaded from Stripe, not the configured fallback", () => {
    const out = html();
    for (const p of STRIPE_PLANS) expect(out).toContain(p.name);
    expect(out).toContain("$11.11");
    expect(out).toContain("$22.22");
    expect(out).not.toContain(PRICE_SETS.control[0].name);
  });

  it("has no back button", () => {
    expect(html()).not.toContain('aria-label="Back"');
  });

  it("opens with a video slot (placeholder until a clip is set)", () => {
    expect(PAYWALL_COPY.video).toBeNull();
    const out = html();
    expect(out.indexOf('data-video="placeholder"')).toBeGreaterThan(-1);
    expect(out.indexOf('data-video="placeholder"')).toBeLessThan(out.indexOf(PAYWALL_COPY.title));
  });

  it("shows the 'Your plan' block of three tabs, its topic from the session's answers", () => {
    const out = html(session({ answers: { situation: "presentation" } }));
    expect(out).toContain("<span>Public speaking</span>");
    expect(html()).toContain(`<span>${PAYWALL_COPY.yourPlan.fallbackTopic}</span>`);
    expect(out.match(/role="tab"/g)).toHaveLength(3);
  });

  it("recaps profile, focus and daily time from the session's answers", () => {
    const out = html(
      session({
        answers: { [K.voiceNow]: ["flat"], [K.voiceGoal]: ["calm"], [K.minutes]: "15" },
      }),
    );
    expect(out).toContain("The Monotone");
    expect(out).toContain("Calm");
    expect(out).toContain("15 min a day");
  });

  it("keeps plans, FAQ and the money-back guarantee", () => {
    const out = html();
    expect(out).toContain(PAYWALL_COPY.choose);
    expect(out).toContain(PAYWALL_COPY.faqTitle);
    expect(out).toContain(PAYWALL_COPY.guarantee);
  });

  it("sends InitiateCheckout with the player's session id when checkout opens", () => {
    render(
      <PlansProvider plans={STRIPE_PLANS}>
        <Paywall {...session({ sessionId: "player-session-7" })} />
      </PlansProvider>,
    );
    fireEvent.click(screen.getAllByRole("button", { name: PAYWALL_COPY.cta })[0]);
    const call = tracking.track.mock.calls.find((c) => c[0] === "InitiateCheckout");
    expect(call).toBeDefined();
    expect(call![2].eventId).toMatch(/^checkout\.player-session-7\.\w+$/);
    // The preselected plan ("Most popular", w4) at the price Stripe gave.
    expect(call![1]).toMatchObject({ value: 22.22, content_ids: ["w4"] });
    expect(screen.getByRole("dialog", { name: PAYWALL_COPY.payTitle })).toBeTruthy();
  });

  it("charges the picked plan", () => {
    render(
      <PlansProvider plans={STRIPE_PLANS}>
        <Paywall {...session()} />
      </PlansProvider>,
    );
    fireEvent.click(screen.getAllByRole("radio", { name: /Stripe plan 3/ })[0]);
    fireEvent.click(screen.getAllByRole("button", { name: PAYWALL_COPY.cta })[0]);
    const call = tracking.track.mock.calls.find((c) => c[0] === "InitiateCheckout");
    expect(call![1]).toMatchObject({ content_ids: ["w12"], value: 33.33 });
  });
});

describe("draft reviews", () => {
  it("render only where demo tools are on (never on production until real reviews replace them)", () => {
    expect(PAYWALL_COPY.reviewsDraft).toBe(true);
    expect(renderToStaticMarkup(<DraftReviews show />)).toContain(PAYWALL_COPY.reviews[0][0]);
    expect(renderToStaticMarkup(<DraftReviews show={false} />)).toBe("");
  });
});

describe("checkout sheet", () => {
  const plan = PRICE_SETS.control[1];
  const noop = () => {};

  it("shows the 'not connected' note when there is no publishable key", () => {
    const out = renderToStaticMarkup(
      <CheckoutBody plan={plan} stripeKey={undefined} email="" onClose={noop} />,
    );
    expect(out).toContain(PAYWALL_COPY.checkoutTitle);
    expect(out).not.toContain('data-stripe="payment"');
  });

  it("mounts Stripe's Payment Element when a publishable key is set", () => {
    const out = renderToStaticMarkup(
      <CheckoutBody plan={plan} stripeKey="pk_test_abc" email="a@b.co" onClose={noop} />,
    );
    expect(out).toContain('data-stripe="payment"');
    expect(out).toContain(PAYWALL_COPY.payTitle);
  });

  it("puts a labelled close button at the top, before the payment form", () => {
    const close = `aria-label="${PAYWALL_COPY.close}"`;
    const out = renderToStaticMarkup(
      <CheckoutBody plan={plan} stripeKey="pk_test_abc" email="a@b.co" onClose={noop} />,
    );
    const at = out.indexOf(close);
    expect(at).toBeGreaterThan(-1);
    expect(out.slice(at, out.indexOf("</button>", at))).toContain("<svg");
    expect(at).toBeLessThan(out.indexOf('data-stripe="payment"'));
  });

  it("keeps the close button reachable while the form scrolls", () => {
    const css = readFileSync(join(__dirname, "paywall-v1.module.css"), "utf8")
      .split("\r\n")
      .join("\n");
    const block = (sel: string) => {
      const at = css.indexOf(`\n${sel} {`);
      return at < 0 ? "" : css.slice(at, css.indexOf("}", at));
    };
    expect(block(".sheetHead")).toMatch(/position: sticky/);
    const btn = block(".sheetClose");
    expect(btn).toMatch(/width: 44px/);
    expect(btn).toMatch(/height: 44px/);
  });

  it("takes the checkout email from the visitor's lead only, never from an answer", () => {
    render(
      <PlansProvider plans={STRIPE_PLANS}>
        <Paywall {...session({ answers: { email: "typed@example.com" } })} />
      </PlansProvider>,
    );
    fireEvent.click(screen.getAllByRole("button", { name: PAYWALL_COPY.cta })[0]);
    const call = tracking.track.mock.calls.find((c) => c[0] === "InitiateCheckout");
    expect(call![2].email).toBeUndefined();
  });
});
