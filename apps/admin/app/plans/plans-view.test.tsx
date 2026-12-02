// @vitest-environment jsdom
import type { AdminPlan } from "@speakup/shared";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiClientError } from "@/lib/api";
import { PlansView } from "./plans-view";

const api = vi.hoisted(() => ({
  getAdminPlans: vi.fn(),
  getPlanPricing: vi.fn(),
  createPlan: vi.fn(),
  updatePlan: vi.fn(),
  archivePlan: vi.fn(),
}));
vi.mock("@/lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api")>()),
  adminApi: api,
}));

const weekly: AdminPlan = {
  id: "weekly",
  name: "Weekly",
  label: "Popular",
  priceId: "pri_weekly",
  discountId: null,
  billing: { interval: "week", frequency: 1 },
  trial: { interval: "day", frequency: 3 },
  showOnPricing: true,
  pricingOrder: 1,
  archived: false,
};

function renderView() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <PlansView />
    </QueryClientProvider>,
  );
}

const card = async (name: string) =>
  (await screen.findByRole("heading", { name })).closest("article") as HTMLElement;

/** What the API says the weekly plan costs now (GET /v1/billing/plans). */
const weeklyOnSale = {
  id: "weekly",
  name: "Weekly",
  label: "Popular",
  priceId: "pri_weekly",
  discountId: null,
  pricing: {
    currency: "usd",
    amount: 999,
    introAmount: null,
    billing: { interval: "week" as const, frequency: 1 },
    trial: { days: 3, fee: 0 },
  },
};

beforeEach(() => {
  vi.resetAllMocks();
  api.getPlanPricing.mockResolvedValue({ plans: [] });
});

describe("PlansView", () => {
  it("lists plans with their schedule, the price now and where they're sold", async () => {
    api.getPlanPricing.mockResolvedValue({ plans: [weeklyOnSale] });
    api.getAdminPlans.mockResolvedValue({
      plans: [weekly, { ...weekly, id: "old", name: "Old", priceId: "pri_old", archived: true }],
    });
    renderView();
    const plan = await card("Weekly");
    expect(within(plan).getByText("Every week · 3 days free")).toBeInTheDocument();
    expect(
      await within(plan).findByText("$9.99 per week · 3 days free, then $9.99 per week"),
    ).toBeInTheDocument();
    expect(within(plan).getByText("On /pricing · #1")).toBeInTheDocument();
    expect(within(await card("Old")).getByText("Archived")).toBeInTheDocument();
    expect(
      within(await card("Old")).getByRole("button", { name: "Sell again" }),
    ).toBeInTheDocument();
  });

  it("adds a plan, with optional fields left out as null", async () => {
    api.getAdminPlans.mockResolvedValue({ plans: [] });
    api.createPlan.mockResolvedValue({ plan: weekly });
    renderView();
    await userEvent.click(await screen.findByRole("button", { name: "Add plan" }));
    const form = screen.getByRole("form", { name: "New plan" });
    await userEvent.type(within(form).getByRole("textbox", { name: "Name" }), "Weekly");
    await userEvent.type(
      within(form).getByRole("textbox", { name: "Price id" }),
      "price_01weekly0000abc",
    );
    await userEvent.click(within(form).getByRole("checkbox", { name: /Show on \/pricing/ }));
    await userEvent.click(within(form).getByRole("button", { name: "Add plan" }));
    expect(api.createPlan).toHaveBeenCalledWith({
      name: "Weekly",
      label: null,
      priceId: "price_01weekly0000abc",
      discountId: null,
      showOnPricing: true,
      pricingOrder: 0,
    });
  });

  it("shows the API's refusal of a price", async () => {
    api.getAdminPlans.mockResolvedValue({ plans: [] });
    api.createPlan.mockRejectedValue(
      new ApiClientError(
        400,
        "VALIDATION_ERROR",
        "Stripe has no active recurring price with this id",
      ),
    );
    renderView();
    await userEvent.click(await screen.findByRole("button", { name: "Add plan" }));
    const form = screen.getByRole("form", { name: "New plan" });
    await userEvent.type(within(form).getByRole("textbox", { name: "Name" }), "X");
    await userEvent.type(
      within(form).getByRole("textbox", { name: "Price id" }),
      "price_01nope00000000",
    );
    await userEvent.click(within(form).getByRole("button", { name: "Add plan" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Stripe has no active recurring price with this id",
    );
  });

  it("edits a plan without its price, and says why it can't be archived", async () => {
    api.getAdminPlans.mockResolvedValue({ plans: [weekly] });
    api.updatePlan.mockResolvedValue({ plan: weekly });
    api.archivePlan.mockRejectedValue(
      new ApiClientError(
        409,
        "WRONG_STATE",
        "Still offered by: Ad funnel. Take it off their paywalls first.",
      ),
    );
    renderView();
    const plan = await card("Weekly");
    await userEvent.click(within(plan).getByRole("button", { name: "Edit" }));
    const form = within(plan).getByRole("form", { name: "Edit Weekly" });
    expect(within(form).queryByRole("textbox", { name: "Price id" })).toBeNull();
    const label = within(form).getByRole("textbox", { name: "Badge (optional)" });
    await userEvent.clear(label);
    await userEvent.type(label, "Best value");
    await userEvent.click(within(form).getByRole("button", { name: "Save" }));
    expect(api.updatePlan).toHaveBeenCalledWith(
      "weekly",
      expect.objectContaining({ label: "Best value", showOnPricing: true, pricingOrder: 1 }),
    );
    await userEvent.click(within(plan).getByRole("button", { name: "Archive" }));
    expect(await within(plan).findByRole("alert")).toHaveTextContent(
      "Still offered by: Ad funnel.",
    );
  });

  it("shows Stripe terms from the plan's pricing without loading Paddle", async () => {
    const paddle = vi.fn();
    vi.stubGlobal("Paddle", paddle);
    api.getAdminPlans.mockResolvedValue({
      plans: [weekly, { ...weekly, id: "old", name: "Old", archived: true }],
    });
    api.getPlanPricing.mockResolvedValue({
      plans: [{ ...weeklyOnSale, pricing: { ...weeklyOnSale.pricing, introAmount: 199 } }],
    });
    renderView();
    const plan = await card("Weekly");
    expect(
      await within(plan).findByText(
        "$9.99 per week · 3 days free, then $1.99 for the first week, then $9.99 per week",
      ),
    ).toBeInTheDocument();
    // Only plans on sale are priced; an archived one says so.
    expect(api.getPlanPricing).toHaveBeenCalledWith(["weekly"]);
    expect(within(await card("Old")).getByText("Not on sale")).toBeInTheDocument();
    expect(document.querySelector('script[src*="paddle"]')).toBeNull();
    expect(paddle).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });

  it("says when a plan has no price from Stripe", async () => {
    api.getAdminPlans.mockResolvedValue({ plans: [weekly] });
    api.getPlanPricing.mockResolvedValue({ plans: [{ ...weeklyOnSale, pricing: null }] });
    renderView();
    expect(await within(await card("Weekly")).findByText("No Stripe price")).toBeInTheDocument();
  });

  it("is for admins only", async () => {
    api.getAdminPlans.mockRejectedValue(new ApiClientError(403, "FORBIDDEN", "Admins only"));
    renderView();
    expect(
      await screen.findByRole("heading", { name: "This page is for admins" }),
    ).toBeInTheDocument();
  });
});
