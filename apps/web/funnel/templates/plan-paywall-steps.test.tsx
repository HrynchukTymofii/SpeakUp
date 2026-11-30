// @vitest-environment jsdom
import type { FunnelTemplateContent } from "@speakup/shared";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { track } from "../analytics";
import { useFunnelStore } from "../store";
import { PaywallStep } from "./plan-paywall-steps";

// `lib/env` validates the public env at import; the step only needs a valid API URL to load.
vi.hoisted(() => {
  process.env.NEXT_PUBLIC_API_URL ??= "http://localhost:4000";
});

const router = vi.hoisted(() => ({ push: vi.fn() }));
const me = vi.hoisted(() => ({ plan: "free" as "free" | "pro" }));

const api = vi.hoisted(() => ({ getBillingPlans: vi.fn() }));
const plan = (id: string, label: string | null = null) => ({
  id,
  name: id[0]?.toUpperCase() + id.slice(1),
  label,
  priceId: `pri_${id}`,
  discountId: null,
});

vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("@/lib/use-api", () => ({ useApi: () => api }));
// No Paddle here: prices show "…" (lib/plan-terms.test.ts covers the wording).
vi.mock("@/lib/paddle", () => ({ getPaddle: () => Promise.resolve(null) }));
vi.mock("../analytics", () => ({ track: vi.fn() }));
vi.mock("../funnel-context", () => ({ useFunnel: () => ({ basePath: "/start" }) }));
const offer = vi.hoisted(() => vi.fn());
vi.mock("../api", () => ({ funnelApi: { offer, checkout: vi.fn() } }));
vi.mock("@/lib/use-me", () => ({
  useMe: () => ({ data: { entitlements: { plan: me.plan } } }),
}));
// The real button talks to Paddle and polls the API (covered in its own test); here it only has
// to hand the paywall its "Pro is active" moment.
vi.mock("@/components/upgrade-button", () => ({
  UpgradeButton: ({ onActivated, planId }: { onActivated?: () => void; planId: string | null }) => (
    <button type="button" data-plan={planId} onClick={onActivated}>
      Simulate Pro activation
    </button>
  ),
}));

const INSTALL_THEN_APP = "/install?from=funnel&next=%2Fapp";

function renderPaywall(content: FunnelTemplateContent<"paywall"> = {}) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <PaywallStep
        step={{ id: "paywall", template: "paywall", content }}
        content={content}
        ctx={{ answers: {}, questionAnswers: {}, topIssues: [] }}
        onNext={vi.fn()}
      />
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  me.plan = "free";
  // The /pricing plans; a paywall's own are asked for by id.
  api.getBillingPlans.mockImplementation(async (ids?: string[]) => ({
    plans: ids ? ids.filter((id) => id !== "gone").map((id) => plan(id)) : [plan("monthly")],
  }));
});

describe("PaywallStep", () => {
  it("free plan exit opens the install screen, then the app", async () => {
    renderPaywall();
    expect(track).toHaveBeenCalledWith("paywall_viewed", { placement: "funnel" });

    await userEvent.click(screen.getByRole("button", { name: "Continue with the free plan" }));

    expect(router.push).toHaveBeenCalledTimes(1);
    expect(router.push).toHaveBeenCalledWith(INSTALL_THEN_APP);
    expect(track).toHaveBeenCalledWith("funnel_free_plan_chosen");
    expect(track).toHaveBeenCalledTimes(2); // paywall_viewed + funnel_free_plan_chosen, as before
  });

  it("after Pro activation the funnel opens the install screen", async () => {
    renderPaywall();

    await userEvent.click(screen.getByRole("button", { name: "Simulate Pro activation" }));

    expect(router.push).toHaveBeenCalledTimes(1);
    expect(router.push).toHaveBeenCalledWith("/install?from=purchase&next=%2Fapp");
  });

  it("offers no free-plan exit to someone who already has Pro", () => {
    me.plan = "pro";
    renderPaywall();
    expect(
      screen.queryByRole("button", { name: "Continue with the free plan" }),
    ).not.toBeInTheDocument();
  });
});

describe("PaywallStep plans", () => {
  it("sells the /pricing plans when it has none of its own", async () => {
    renderPaywall();
    expect(await screen.findByText("Monthly")).toBeInTheDocument();
    // One plan: nothing to choose.
    expect(screen.queryByRole("radiogroup")).toBeNull();
    expect(screen.getByRole("button", { name: "Simulate Pro activation" })).toHaveAttribute(
      "data-plan",
      "monthly",
    );
  });

  it("offers its own plans, the preselected one chosen, and buys the one picked", async () => {
    renderPaywall({ plans: { ids: ["weekly", "yearly"], preselected: "yearly" } });
    const group = await screen.findByRole("radiogroup", { name: "Choose a plan" });
    expect(api.getBillingPlans).toHaveBeenCalledWith(["weekly", "yearly"]);
    expect(within(group).getByRole("radio", { name: /Yearly/ })).toBeChecked();
    const buy = screen.getByRole("button", { name: "Simulate Pro activation" });
    expect(buy).toHaveAttribute("data-plan", "yearly");
    await userEvent.click(within(group).getByRole("radio", { name: /Weekly/ }));
    expect(buy).toHaveAttribute("data-plan", "weekly");
  });

  it("falls back to the /pricing plans when none of its own is on sale any more", async () => {
    renderPaywall({ plans: { ids: ["gone"] } });
    expect(await screen.findByText("Monthly")).toBeInTheDocument();
  });

  it("shows no plans to someone who already has Pro", async () => {
    me.plan = "pro";
    renderPaywall({ plans: { ids: ["weekly", "yearly"] } });
    await screen.findByRole("button", { name: "Simulate Pro activation" });
    expect(screen.queryByRole("radiogroup")).toBeNull();
  });
});

describe("paywall v2 (Unmuted)", () => {
  const sections: FunnelTemplateContent<"paywall"> = {
    heading: "Your plan is ready",
    recap: [{ label: "Moment", value: "{{q:moment|Everyday talks}}" }],
    rating: "4.7 rating",
    reviews: [{ quote: "I stopped rushing.", author: "Anna, 31" }],
    guarantee: "30-day money-back guarantee",
    faq: [{ question: "How do I cancel?", answer: "From Billing, any time." }],
    freeExit: false,
  };

  it("shows its sections and the places to buy (two on a phone plus the wide-screen one: jsdom has no layout), without the free exit", async () => {
    api.getBillingPlans.mockResolvedValue({ plans: [plan("four-weeks")] });
    renderPaywall(sections);
    expect(screen.getByRole("heading", { name: "Your plan is ready" })).toBeVisible();
    expect(screen.getByText("Everyday talks")).toBeVisible();
    expect(screen.getByText("4.7 rating")).toBeVisible();
    expect(screen.getByText(/I stopped rushing/)).toBeVisible();
    expect(screen.getByText("30-day money-back guarantee")).toBeVisible();
    expect(screen.getByText("How do I cancel?")).toBeVisible();
    expect(await screen.findAllByRole("button", { name: "Simulate Pro activation" })).toHaveLength(
      3,
    );
    expect(screen.queryByRole("button", { name: /free plan/ })).toBeNull();
  });

  it("goes two-column by the funnel's own width, not the window's (a phone preview on a laptop stays one column)", () => {
    api.getBillingPlans.mockResolvedValue({ plans: [plan("four-weeks")] });
    const { container } = renderPaywall(sections);
    expect(container.innerHTML).not.toMatch(/(^|[\s"])lg:/);
    expect(container.innerHTML).toContain("@5xl/funnel:grid");
    expect(screen.getByRole("complementary")).toHaveClass("hidden", "@5xl/funnel:block");
  });

  it("counts down the offer the API keeps, and says when it's over", async () => {
    useFunnelStore.setState({ guestToken: "tok" });
    api.getBillingPlans.mockResolvedValue({ plans: [plan("four-weeks")] });
    offer.mockResolvedValue({
      expiresAt: new Date(Date.now() + 9 * 60_000 + 30_000).toISOString(),
    });
    renderPaywall({ ...sections, timer: { minutes: 10 } });
    expect(await screen.findByText(/reserved for 09:(29|30)/)).toBeVisible();
  });

  it("an ended offer says so", async () => {
    useFunnelStore.setState({ guestToken: "tok" });
    api.getBillingPlans.mockResolvedValue({ plans: [plan("four-weeks")] });
    offer.mockResolvedValue({ expiresAt: new Date(Date.now() - 1000).toISOString() });
    renderPaywall({ ...sections, timer: { minutes: 10 } });
    expect(await screen.findByText(/discount has ended/)).toBeVisible();
  });
});
