// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { FUNNEL_DEFINITION, FUNNEL_STEPS } from "./config";
import { FunnelPreviewScope } from "./funnel-context";
import { FunnelScreen } from "./templates";
import type { FunnelStep } from "./types";

vi.hoisted(() => {
  process.env.NEXT_PUBLIC_API_URL ??= "http://localhost:4000";
});
vi.mock("./analytics", () => ({ track: vi.fn(), setUserProperties: vi.fn() }));
vi.mock("./api", () => ({ funnelApi: {} }));
vi.mock("@/lib/use-api", () => ({
  useApi: () => ({
    getBillingPlans: async () => ({
      plans: [
        { id: "pro_monthly", name: "SpeakUp Pro", label: null, priceId: "pri_1", discountId: null },
      ],
    }),
  }),
}));
vi.mock("@/lib/paddle", () => ({ getPaddle: async () => null }));
vi.mock("@clerk/nextjs", () => ({
  useAuth: () => ({ isLoaded: true, isSignedIn: false }),
  SignUp: () => <p>Clerk form</p>,
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }) }));
vi.mock("@/lib/use-me", () => ({ useMe: () => ({ data: undefined }) }));
vi.mock("@/components/upgrade-button", () => ({ UpgradeButton: () => <button>Upgrade</button> }));
vi.mock("@/components/checkout-terms", () => ({ CheckoutTerms: () => null }));

function renderScreen(step: FunnelStep) {
  return render(
    <QueryClientProvider client={new QueryClient()}>
      <FunnelPreviewScope slug="main" steps={FUNNEL_DEFINITION.steps}>
        <FunnelScreen
          step={step}
          ctx={{
            answers: { goal: "pitching", symptoms: ["fillers"] },
            questionAnswers: {},
            topIssues: [],
          }}
          onNext={() => {}}
        />
      </FunnelPreviewScope>
    </QueryClientProvider>,
  );
}

/**
 * The default funnel renders exactly as it did before screens became templates: each screen's
 * first render (preview mode: sample data, nothing acts) is pinned by a snapshot taken on the
 * old per-type components.
 */
describe("the default funnel through the template registry", () => {
  for (const step of FUNNEL_STEPS) {
    it(`renders "${step.id}" as before`, () => {
      const { container } = renderScreen(step);
      expect(container.innerHTML).toMatchSnapshot();
      cleanup();
    });
  }
});
