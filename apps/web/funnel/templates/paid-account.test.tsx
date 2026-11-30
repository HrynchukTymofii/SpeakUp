// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useFunnelStore } from "../store";
import { PaidAccount } from "./paid-account";

vi.hoisted(() => {
  process.env.NEXT_PUBLIC_API_URL ??= "http://localhost:4000";
});

const clerk = vi.hoisted(() => ({ isLoaded: true, isSignedIn: false }));
vi.mock("@clerk/nextjs", () => ({
  useAuth: () => clerk,
  SignUp: () => <div>Clerk sign-up form</div>,
}));
const router = vi.hoisted(() => ({ push: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => router }));
const api = vi.hoisted(() => ({ claimFunnel: vi.fn(), getMe: vi.fn() }));
vi.mock("@/lib/use-api", () => ({ useApi: () => api }));
vi.mock("../analytics", () => ({ track: vi.fn() }));

const show = () =>
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <PaidAccount stepId="pay" returnUrl="/f/unmuted/pay?checkout=success" />
    </QueryClientProvider>,
  );

beforeEach(() => {
  vi.clearAllMocks();
  clerk.isSignedIn = false;
  useFunnelStore.setState({ guestToken: "tok", claimed: false });
});

describe("after payment", () => {
  it("asks the buyer to create their account, with Clerk's form", () => {
    show();
    expect(screen.getByRole("heading", { name: /Payment received/ })).toBeVisible();
    expect(screen.getByText("Clerk sign-up form")).toBeVisible();
  });

  it("once signed up, claims the paid session and goes on when the account is Pro", async () => {
    clerk.isSignedIn = true;
    api.claimFunnel.mockResolvedValue({ attemptId: null });
    api.getMe.mockResolvedValue({ entitlements: { plan: "pro" } });
    show();
    await waitFor(() => expect(api.claimFunnel).toHaveBeenCalledWith("tok"));
    await waitFor(() =>
      expect(router.push).toHaveBeenCalledWith(expect.stringContaining("/install?from=purchase")),
    );
  });

  it("waits for the payment to land while the account isn't Pro yet", async () => {
    clerk.isSignedIn = true;
    api.claimFunnel.mockResolvedValue({ attemptId: null });
    api.getMe.mockResolvedValue({ entitlements: { plan: "free" } });
    show();
    expect(await screen.findByText(/Activating your plan/)).toBeVisible();
    expect(router.push).not.toHaveBeenCalled();
  });
});
