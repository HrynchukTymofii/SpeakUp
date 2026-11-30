// @vitest-environment jsdom
import { FUNNEL_OPTIONS, type FunnelDefinition, type FunnelDefinitionV2 } from "@speakup/shared";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiClientError } from "@/lib/api";
import { track } from "./analytics";
import { funnelApi } from "./api";
import { FunnelProvider } from "./funnel-context";
import { FunnelShell } from "./funnel-shell";
import { AuthStep } from "./templates/auth-step";
import { useFunnelStore } from "./store";

/**
 * The shell is shared by every funnel URL (`/start`, `/f/<slug>`): it must take its steps and
 * its URLs from the FunnelProvider, never from the bundled default.
 */

vi.hoisted(() => {
  process.env.NEXT_PUBLIC_API_URL ??= "http://localhost:4000";
});

const router = vi.hoisted(() => ({ push: vi.fn(), replace: vi.fn() }));
vi.mock("./analytics", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./analytics")>()),
  track: vi.fn(),
}));
vi.mock("next/navigation", () => ({ useRouter: () => router }));

vi.mock("./api", () => ({
  funnelApi: {
    createSession: vi.fn(() => Promise.resolve({ token: "guest-token" })),
    updateSession: vi.fn(() => Promise.resolve(null)),
    getAttemptStatus: vi.fn(() => new Promise(() => {})),
  },
}));

// Clerk's sign-up form is a black box here: expose the redirect it was given.
vi.mock("@clerk/nextjs", () => ({
  useAuth: () => ({ isLoaded: true, isSignedIn: false }),
  SignUp: (props: { forceRedirectUrl: string; signInForceRedirectUrl: string }) => (
    <div
      data-testid="sign-up"
      data-redirect={props.forceRedirectUrl}
      data-sign-in-redirect={props.signInForceRedirectUrl}
    />
  ),
}));
vi.mock("@/lib/use-api", () => ({ useApi: () => ({ claimFunnel: vi.fn() }) }));

/** A two-step funnel that shares no step ids with the bundled default. */
const definition: FunnelDefinition = {
  version: 1,
  steps: [
    {
      id: "pick-goal",
      type: "single_choice",
      answerKey: "goal",
      title: "Test goal question",
      options: [...FUNNEL_OPTIONS.goal],
    },
    {
      id: "pick-language",
      type: "single_choice",
      answerKey: "language",
      title: "Test language question",
      options: [...FUNNEL_OPTIONS.language],
    },
  ],
};

function inFunnel(children: ReactNode) {
  return (
    <QueryClientProvider client={new QueryClient()}>
      <FunnelProvider slug="test" version={4} definition={definition} basePath="/f/test">
        {children}
      </FunnelProvider>
    </QueryClientProvider>
  );
}

beforeEach(() => {
  localStorage.clear();
  useFunnelStore.getState().reset();
  window.history.replaceState(null, "", "/f/test/pick-goal?utm_source=ad&utm_campaign=spring");
});

afterEach(() => vi.clearAllMocks());

describe("FunnelShell", () => {
  it("navigates within its basePath and uses the provider's steps", async () => {
    render(inFunnel(<FunnelShell stepId="pick-goal" />));

    expect(await screen.findByRole("heading", { name: "Test goal question" })).toBeInTheDocument();
    const firstGoal = FUNNEL_OPTIONS.goal[0]?.label ?? "";
    await userEvent.click(screen.getByRole("button", { name: firstGoal }));

    expect(router.push).toHaveBeenCalledWith("/f/test/pick-language");
    expect(useFunnelStore.getState()).toMatchObject({ funnelSlug: "test", funnelVersion: 4 });
  });

  it("creates the guest session with the funnel shown and first-touch UTM", async () => {
    render(inFunnel(<FunnelShell stepId="pick-goal" />));

    await waitFor(() => expect(funnelApi.createSession).toHaveBeenCalledTimes(1));
    expect(funnelApi.createSession).toHaveBeenCalledWith({
      funnel: { slug: "test", version: 4 },
      attribution: { utmSource: "ad", utmCampaign: "spring" },
    });
  });

  it("in an admin's test run, creates a session linked to no funnel and no traffic source", async () => {
    render(
      <QueryClientProvider client={new QueryClient()}>
        <FunnelProvider
          slug="test"
          version={4}
          definition={definition}
          basePath="/admin/funnels/test/try"
          testRun
        >
          <FunnelShell stepId="pick-goal" />
        </FunnelProvider>
      </QueryClientProvider>,
    );

    await waitFor(() => expect(funnelApi.createSession).toHaveBeenCalledTimes(1));
    expect(funnelApi.createSession).toHaveBeenCalledWith({});
  });

  it("after the last screen of a funnel without a paywall, goes to the install screen", async () => {
    const { rerender } = render(inFunnel(<FunnelShell stepId="pick-goal" />));
    const firstGoal = FUNNEL_OPTIONS.goal[0]?.label ?? "";
    await userEvent.click(await screen.findByRole("button", { name: firstGoal }));
    rerender(inFunnel(<FunnelShell stepId="pick-language" />));

    expect(
      await screen.findByRole("heading", { name: "Test language question" }),
    ).toBeInTheDocument();
    const firstLanguage = FUNNEL_OPTIONS.language[0]?.label ?? "";
    await userEvent.click(screen.getByRole("button", { name: firstLanguage }));

    // The same exit as the paywall's "Continue with the free plan".
    expect(router.push).toHaveBeenCalledWith("/install?from=funnel&next=%2Fapp");
  });

  it("redirects an unknown step to the first step under its basePath", async () => {
    render(inFunnel(<FunnelShell stepId="goal" />));

    await waitFor(() => expect(router.replace).toHaveBeenCalledWith("/f/test/pick-goal"));
  });
});

describe("content variants", () => {
  /** `tip` has other copy for pitchers: the goal is asked on `pick-goal`, before it. */
  const withVariant: FunnelDefinitionV2 = {
    version: 2,
    start: "pick-goal",
    nodes: {
      "pick-goal": {
        template: "single_choice",
        content: {
          heading: "Test goal question",
          question: { key: "goal", savesTo: { field: "goal" } },
          options: FUNNEL_OPTIONS.goal.map((o) => ({ id: o.value, ...o })),
        },
      },
      tip: {
        template: "statement",
        content: { heading: "Practice helps", body: "A little every day." },
        variants: [
          {
            id: "pitchers",
            when: { answer: "goal", op: "equals", value: "pitching" },
            content: { heading: "Pitches are rehearsed" },
          },
        ],
      },
    },
    edges: [{ from: "pick-goal", exit: "next", to: "tip" }],
  };

  function renderTip(goal: string, definition = withVariant) {
    useFunnelStore.setState({
      funnelSlug: "test",
      funnelVersion: 4,
      answers: { goal },
      path: ["pick-goal"],
    });
    render(
      <QueryClientProvider client={new QueryClient()}>
        <FunnelProvider slug="test" version={4} definition={definition} basePath="/f/test">
          <FunnelShell stepId="tip" />
        </FunnelProvider>
      </QueryClientProvider>,
    );
  }

  it("shows the variant the earlier answers match, and reports it on the screen view", async () => {
    renderTip("pitching");
    expect(
      await screen.findByRole("heading", { name: "Pitches are rehearsed" }),
    ).toBeInTheDocument();
    expect(screen.getByText("A little every day.")).toBeInTheDocument();
    expect(track).toHaveBeenCalledWith("funnel_step_viewed", {
      step: "tip",
      index: 1,
      variant_id: "pitchers",
    });
  });

  it("shows the variation the visitor's wire points at, over a matching rule", async () => {
    const tip = withVariant.nodes.tip;
    if (!tip || tip.template !== "statement") throw new Error("fixture");
    renderTip("pitching", {
      ...withVariant,
      nodes: {
        ...withVariant.nodes,
        tip: {
          ...tip,
          variants: [
            ...(tip.variants ?? []),
            { id: "wired", content: { heading: "Straight from the wire" } },
          ],
        },
      },
      edges: [{ from: "pick-goal", exit: "next", to: "tip", variant: "wired" }],
    });
    expect(
      await screen.findByRole("heading", { name: "Straight from the wire" }),
    ).toBeInTheDocument();
    expect(track).toHaveBeenCalledWith("funnel_step_viewed", {
      step: "tip",
      index: 1,
      variant_id: "wired",
    });
  });

  it("reports the screen's section and name, and the start of the funnel on its first screen", async () => {
    renderTip("meetings", {
      ...withVariant,
      nodes: {
        ...withVariant.nodes,
        tip: { ...withVariant.nodes.tip, section: "You", name: "Practice tip" },
      },
    } as FunnelDefinitionV2);
    expect(await screen.findByRole("heading", { name: "Practice helps" })).toBeInTheDocument();
    expect(track).toHaveBeenCalledWith("funnel_step_viewed", {
      step: "tip",
      index: 1,
      section: "You",
      screen_name: "Practice tip",
    });
    // Not the first screen: the funnel started earlier.
    expect(track).not.toHaveBeenCalledWith("funnel_started", expect.anything());
  });

  it("shows the base content, with no variant_id, when no variant matches", async () => {
    renderTip("meetings");
    expect(await screen.findByRole("heading", { name: "Practice helps" })).toBeInTheDocument();
    expect(track).toHaveBeenCalledWith("funnel_step_viewed", { step: "tip", index: 1 });
  });
});

describe("AuthStep", () => {
  it("returns to <basePath>/auth after sign-up", async () => {
    render(
      inFunnel(
        <AuthStep
          step={{ id: "auth", template: "auth_gate", content: {} }}
          content={{}}
          ctx={{ answers: {}, questionAnswers: {}, topIssues: [] }}
          onNext={vi.fn()}
        />,
      ),
    );

    const signUp = await screen.findByTestId("sign-up");
    expect(signUp).toHaveAttribute("data-redirect", "/f/test/auth");
    expect(signUp).toHaveAttribute("data-sign-in-redirect", "/f/test/auth");
  });
});

describe("A/B splits and the wires walked", () => {
  /** pick-goal → test (a split) → a | b. */
  const graph: FunnelDefinitionV2 = {
    version: 2,
    start: "pick-goal",
    nodes: {
      "pick-goal": {
        template: "single_choice",
        content: {
          heading: "Test goal question",
          question: { key: "goal", savesTo: { field: "goal" } },
          options: FUNNEL_OPTIONS.goal.map((o) => ({ id: o.value, ...o })),
        },
      },
      test: {
        template: "split",
        content: {
          branches: [
            { id: "a", label: "A", weight: 50 },
            { id: "b", label: "B", weight: 50 },
          ],
        },
      },
      "copy-a": { template: "statement", content: { heading: "A", body: "A" } },
      "copy-b": { template: "statement", content: { heading: "B", body: "B" } },
    },
    edges: [
      { from: "pick-goal", exit: "next", to: "test" },
      { from: "test", exit: "a", to: "copy-a" },
      { from: "test", exit: "b", to: "copy-b" },
    ],
  };

  const renderGoal = () =>
    render(
      <QueryClientProvider client={new QueryClient()}>
        <FunnelProvider slug="test" version={4} definition={graph} basePath="/f/test">
          <FunnelShell stepId="pick-goal" />
        </FunnelProvider>
      </QueryClientProvider>,
    );

  const pickFirstGoal = async () => {
    await screen.findByRole("heading", { name: "Test goal question" });
    await userEvent.click(
      screen.getByRole("button", { name: FUNNEL_OPTIONS.goal[0]?.label ?? "" }),
    );
  };

  it("follows the branch the API drew for the session, and reports every wire walked", async () => {
    vi.mocked(funnelApi.createSession).mockResolvedValueOnce({
      token: "guest-token",
      splits: { test: "b" },
    });
    renderGoal();
    await waitFor(() => expect(useFunnelStore.getState().splits).toEqual({ test: "b" }));
    await pickFirstGoal();

    expect(router.push).toHaveBeenCalledWith("/f/test/copy-b");
    await waitFor(() =>
      expect(funnelApi.updateSession).toHaveBeenCalledWith(
        "guest-token",
        expect.objectContaining({
          hops: [
            { from: null, exit: null, to: "pick-goal" },
            { from: "pick-goal", exit: "next", to: "test" },
            { from: "test", exit: "b", to: "copy-b" },
          ],
        }),
      ),
    );
    await waitFor(() => expect(useFunnelStore.getState().hops).toEqual([]));
  });

  /** createSession answers only when the test says so. */
  function deferSession() {
    let answer: (value: { token: string; splits?: Record<string, string> }) => void = () => {};
    vi.mocked(funnelApi.createSession).mockImplementationOnce(
      () => new Promise((resolve) => (answer = resolve)),
    );
    return (splits: Record<string, string>) => answer({ token: "guest-token", splits });
  }

  it("waits for the session's draws when the visitor answers first, then takes their branch", async () => {
    const draws = deferSession();
    renderGoal();
    await pickFirstGoal();
    expect(router.push).not.toHaveBeenCalled();
    expect(
      screen.getByRole("heading", { name: "Test goal question" }).closest("[aria-busy]"),
    ).not.toBeNull();

    draws({ test: "b" });
    await waitFor(() => expect(router.push).toHaveBeenCalledWith("/f/test/copy-b"));
    expect(router.push).not.toHaveBeenCalledWith("/f/test/copy-a");
    await waitFor(() =>
      expect(funnelApi.updateSession).toHaveBeenCalledWith(
        "guest-token",
        expect.objectContaining({
          hops: expect.arrayContaining([{ from: "test", exit: "b", to: "copy-b" }]),
        }),
      ),
    );
    const sent = vi
      .mocked(funnelApi.updateSession)
      .mock.calls.flatMap(([, body]) => body.hops ?? []);
    expect(sent).not.toContainEqual({ from: "test", exit: "a", to: "copy-a" });
  });

  it("with a split at the start, shows nothing until the draws are known", async () => {
    const draws = deferSession();
    const atStart: FunnelDefinitionV2 = {
      ...graph,
      start: "test",
      edges: graph.edges.filter((e) => e.from !== "pick-goal"),
    };
    render(
      <QueryClientProvider client={new QueryClient()}>
        <FunnelProvider slug="test" version={4} definition={atStart} basePath="/f/test">
          <FunnelShell stepId="copy-a" />
        </FunnelProvider>
      </QueryClientProvider>,
    );
    await waitFor(() => expect(funnelApi.createSession).toHaveBeenCalled());
    expect(screen.queryByRole("heading")).not.toBeInTheDocument();
    expect(router.replace).not.toHaveBeenCalled();
    draws({ test: "b" });
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith("/f/test/copy-b"));
  });

  it("in a test run, doesn't wait: a split takes its first branch", async () => {
    const draws = deferSession();
    render(
      <QueryClientProvider client={new QueryClient()}>
        <FunnelProvider
          slug="test"
          version={4}
          definition={graph}
          basePath="/admin/funnels/test/try"
          testRun
        >
          <FunnelShell stepId="pick-goal" />
        </FunnelProvider>
      </QueryClientProvider>,
    );
    await pickFirstGoal();
    expect(router.push).toHaveBeenCalledWith("/admin/funnels/test/try/copy-a");
    // The test run keeps the branches the admin picks: the API's answer doesn't replace them.
    useFunnelStore.getState().setSplits({ test: "b" });
    draws({});
    await waitFor(() => expect(useFunnelStore.getState().guestToken).toBe("guest-token"));
    expect(useFunnelStore.getState().splits).toEqual({ test: "b" });
  });

  it("takes the draws a PATCH answers with", async () => {
    vi.mocked(funnelApi.updateSession).mockResolvedValue({ splits: { test: "a" } });
    renderGoal();
    await pickFirstGoal();
    await waitFor(() => expect(useFunnelStore.getState().splits).toEqual({ test: "a" }));
  });

  it("against an API older than hops (400), saves the answers without them", async () => {
    vi.mocked(funnelApi.updateSession)
      .mockRejectedValueOnce(new ApiClientError(400, "VALIDATION", "Unrecognized key: hops"))
      .mockResolvedValue(null);
    renderGoal();
    // The first save carries the start's wire; refused, it's sent again without it.
    await waitFor(() => expect(funnelApi.updateSession).toHaveBeenCalledTimes(2));
    const [[, first], [, retry]] = vi.mocked(funnelApi.updateSession).mock.calls as [
      [string, object],
      [string, object],
    ];
    expect(first).toMatchObject({ hops: [{ from: null, exit: null, to: "pick-goal" }] });
    expect(retry).toEqual({ answers: {}, currentStep: "pick-goal" });
    await waitFor(() => expect(useFunnelStore.getState().hops).toEqual([]));
  });
});

describe("FunnelProgressBar with sections", () => {
  it("draws one bar per section and names the current one", async () => {
    const { FunnelProgressBar } = await import("./funnel-shell");
    render(
      <FunnelProgressBar
        value={0.4}
        sections={{ sections: ["You", "How you sound", "Your plan"], index: 1, value: 0.5 }}
        canGoBack
        onBack={() => {}}
      />,
    );
    const bars = screen.getAllByRole("progressbar");
    expect(bars).toHaveLength(3);
    expect(bars.map((bar) => bar.getAttribute("aria-valuenow"))).toEqual(["100", "50", "0"]);
    expect(bars[1]).toHaveAccessibleName("How you sound");
    expect(screen.getByText("How you sound")).toBeVisible();
  });
});
