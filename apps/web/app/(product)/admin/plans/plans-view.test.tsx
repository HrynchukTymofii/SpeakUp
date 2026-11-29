// @vitest-environment jsdom
import type { AdminPlan } from "@speakup/shared";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiClientError } from "@/lib/api";
import { PlansView } from "./plans-view";

vi.hoisted(() => {
  process.env.NEXT_PUBLIC_API_URL ??= "http://localhost:4000";
});

const api = vi.hoisted(() => ({
  getAdminPlans: vi.fn(),
  createPlan: vi.fn(),
  updatePlan: vi.fn(),
  archivePlan: vi.fn(),
}));
vi.mock("@/lib/use-api", () => ({ useApi: () => api }));
// Paddle's live price, as the preview would format it.
vi.mock("@/lib/paddle", () => ({
  getPaddle: async () => ({
    PricePreview: async () => ({
      data: {
        details: {
          lineItems: [
            {
              price: {
                id: "pri_weekly",
                billingCycle: { interval: "week", frequency: 1 },
                trialPeriod: null,
              },
              formattedTotals: { total: "$9.99" },
              discounts: [],
            },
          ],
        },
      },
    }),
  }),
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

beforeEach(() => {
  vi.resetAllMocks();
});

describe("PlansView", () => {
  it("lists plans with their schedule, Paddle's live price and where they're sold", async () => {
    api.getAdminPlans.mockResolvedValue({
      plans: [weekly, { ...weekly, id: "old", name: "Old", priceId: "pri_old", archived: true }],
    });
    renderView();
    const plan = await card("Weekly");
    expect(within(plan).getByText("Every week · 3 days free")).toBeInTheDocument();
    expect(await within(plan).findByText("$9.99 per week")).toBeInTheDocument();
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
      within(form).getByRole("textbox", { name: "Paddle price id" }),
      "pri_01weekly0000abc",
    );
    await userEvent.click(within(form).getByRole("checkbox", { name: /Show on \/pricing/ }));
    await userEvent.click(within(form).getByRole("button", { name: "Add plan" }));
    expect(api.createPlan).toHaveBeenCalledWith({
      name: "Weekly",
      label: null,
      priceId: "pri_01weekly0000abc",
      discountId: null,
      showOnPricing: true,
      pricingOrder: 0,
    });
  });

  it("shows Paddle's refusal of a price", async () => {
    api.getAdminPlans.mockResolvedValue({ plans: [] });
    api.createPlan.mockRejectedValue(
      new ApiClientError(
        400,
        "VALIDATION_ERROR",
        "Paddle has no active subscription price with this id",
      ),
    );
    renderView();
    await userEvent.click(await screen.findByRole("button", { name: "Add plan" }));
    const form = screen.getByRole("form", { name: "New plan" });
    await userEvent.type(within(form).getByRole("textbox", { name: "Name" }), "X");
    await userEvent.type(
      within(form).getByRole("textbox", { name: "Paddle price id" }),
      "pri_01nope00000000",
    );
    await userEvent.click(within(form).getByRole("button", { name: "Add plan" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Paddle has no active subscription price with this id",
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
    expect(within(form).queryByRole("textbox", { name: "Paddle price id" })).toBeNull();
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

  it("is for admins only", async () => {
    api.getAdminPlans.mockRejectedValue(new ApiClientError(403, "FORBIDDEN", "Admins only"));
    renderView();
    expect(
      await screen.findByRole("heading", { name: "This page is for admins" }),
    ).toBeInTheDocument();
  });
});
