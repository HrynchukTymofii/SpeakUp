// @vitest-environment jsdom
import type { AdminPlan, FunnelDefinitionV2 } from "@speakup/shared";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ScreenInspector } from "./screen-inspector";

const api = vi.hoisted(() => ({ getAdminPlans: vi.fn() }));
vi.mock("@/lib/use-admin-api", () => ({ useApi: () => api }));
// The plans page's useAdminPlans (which this form reuses) asks the client directly.
vi.mock("@/lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api")>()),
  adminApi: api,
}));

const plan = (id: string, over: Partial<AdminPlan> = {}): AdminPlan => ({
  id,
  name: id[0]?.toUpperCase() + id.slice(1),
  label: null,
  priceId: `pri_${id}`,
  discountId: null,
  billing: { interval: id === "yearly" ? "year" : "week", frequency: 1 },
  trial: null,
  showOnPricing: false,
  pricingOrder: 0,
  archived: false,
  ...over,
});

function setup(content: object = {}) {
  const onChange = vi.fn<(def: FunnelDefinitionV2) => void>();
  const start: FunnelDefinitionV2 = {
    version: 2,
    start: "pay",
    nodes: { pay: { template: "paywall", content } as FunnelDefinitionV2["nodes"][string] },
    edges: [],
  };
  function Host() {
    const [def, setDef] = useState(start);
    return (
      <ScreenInspector
        definition={def}
        onChange={(next) => {
          setDef(next);
          onChange(next);
        }}
        selectedId="pay"
        onSelect={() => {}}
      />
    );
  }
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <Host />
    </QueryClientProvider>,
  );
  const plans = () => {
    const node = onChange.mock.lastCall?.[0].nodes.pay;
    return node?.template === "paywall" ? node.content.plans : "unchanged";
  };
  return { plans, user: userEvent.setup() };
}

beforeEach(() => {
  vi.resetAllMocks();
  api.getAdminPlans.mockResolvedValue({
    plans: [plan("weekly"), plan("monthly"), plan("yearly"), plan("old", { archived: true })],
  });
});

describe("paywall plans in the edit pop-up", () => {
  it("offers catalog plans on sale, in the order picked, with what opens picked and the badge", async () => {
    const { plans, user } = setup();
    const list = await screen.findByRole("list", { name: "Plans to offer" });
    // Archived plans aren't offered.
    expect(within(list).queryByRole("checkbox", { name: /Old/ })).toBeNull();
    expect(within(list).getByRole("checkbox", { name: /Yearly/ })).toBeInTheDocument();
    expect(within(list).getByText("Every year")).toBeInTheDocument();
    await user.click(within(list).getByRole("checkbox", { name: /Yearly/ }));
    await user.click(within(list).getByRole("checkbox", { name: /Weekly/ }));
    expect(plans()).toEqual({ ids: ["yearly", "weekly"] });

    await user.click(screen.getByRole("button", { name: "Move “Weekly” up" }));
    await user.selectOptions(
      screen.getByRole("combobox", { name: "Picked when it opens" }),
      "yearly",
    );
    await user.selectOptions(screen.getByRole("combobox", { name: "Highlighted" }), "yearly");
    expect(plans()).toEqual({
      ids: ["weekly", "yearly"],
      preselected: "yearly",
      highlighted: "yearly",
    });

    // Stopping a plan drops it from the picks too; none left sells the /pricing plans.
    await user.click(screen.getByRole("button", { name: "Stop offering “Yearly”" }));
    expect(plans()).toEqual({ ids: ["weekly"] });
    await user.click(within(list).getByRole("checkbox", { name: /Weekly/ }));
    expect(plans()).toBeUndefined();
  });

  it("offers at most four", async () => {
    api.getAdminPlans.mockResolvedValue({
      plans: ["a", "b", "c", "d", "e"].map((id) => plan(id)),
    });
    const { user } = setup({ plans: { ids: ["a", "b", "c", "d"] } });
    const list = await screen.findByRole("list", { name: "Plans to offer" });
    expect(within(list).getByRole("checkbox", { name: /^E/ })).toBeDisabled();
    await user.click(within(list).getByRole("checkbox", { name: /^A/ }));
    expect(within(list).getByRole("checkbox", { name: /^E/ })).toBeEnabled();
  });

  it("says when an offered plan isn't on sale any more", async () => {
    setup({ plans: { ids: ["old"] } });
    const offered = await screen.findByRole("list", { name: "Offered, in order" });
    expect(await within(offered).findByText(/archived: not on sale/)).toBeInTheDocument();
  });
});
