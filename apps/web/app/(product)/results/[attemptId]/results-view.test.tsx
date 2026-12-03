// @vitest-environment jsdom
import type { AttemptDetailResponse, Feedback } from "@speakup/shared";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ResultsView } from "./results-view";

// `lib/env` validates the public env at import; the view only needs a valid API URL to load.
vi.hoisted(() => {
  process.env.NEXT_PUBLIC_API_URL ??= "http://localhost:4000";
});

const api = vi.hoisted(() => ({ getAttempt: vi.fn(), getCourses: vi.fn() }));
vi.mock("@/lib/use-api", () => ({ useApi: () => api }));
vi.mock("@/funnel/analytics", () => ({ track: vi.fn() }));

const BIG_LESSON = "/app/lessons/big-introduce-yourself";

/** A finished take of unit 1's big exercise (pace + pauses, bar 60). */
function attempt(
  subscores: NonNullable<Feedback["subscores"]>,
  stage: AttemptDetailResponse["stage"] = "completed",
): AttemptDetailResponse {
  const feedback: Feedback = {
    overallScore: 70,
    summary: "A steady take.",
    strengths: ["Clear opening line"],
    issues: [
      {
        category: "pauses",
        severity: "medium",
        evidence: "You ran three sentences together.",
        tip: "Stop for one beat at every full stop.",
      },
    ],
    nextStep: "Record it again.",
    subscores,
  };
  return {
    stage,
    attempt: { id: "a1", topic: null, errorCode: null },
    exercise: { slug: "big-introduce-yourself-take", prompt: "Introduce yourself." },
    result:
      stage === "completed"
        ? {
            overallScore: 70,
            feedback,
            transcript: { text: "Hello", words: [] },
            metrics: {
              durationSec: 50,
              totalSec: 55,
              wordCount: 120,
              wpm: 148,
              wpmTarget: { min: 130, max: 160 },
              pauses: { count: 3, longCount: 0, longestSec: 0.8, list: [] },
              fillers: { count: 0, perMinute: 0, list: [] },
              lowConfidenceWords: [],
              readAloud: null,
              voice: null,
              language: null,
            },
          }
        : null,
  } as unknown as AttemptDetailResponse;
}

const passed = attempt([
  { skill: "pace", score: 80 },
  { skill: "pauses", score: 70 },
]);
const missed = attempt([
  { skill: "pace", score: 70 },
  { skill: "pauses", score: 40 },
]);

beforeEach(() => {
  api.getCourses.mockResolvedValue({ courses: [] });
});

afterEach(() => {
  vi.resetAllMocks();
});

function renderView(next?: string) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const invalidate = vi.spyOn(client, "invalidateQueries");
  const view = render(
    <QueryClientProvider client={client}>
      <ResultsView attemptId="a1" next={next} />
    </QueryClientProvider>,
  );
  return { ...view, invalidate };
}

describe("ResultsView: a unit's big exercise", () => {
  it("a pass opens on Unit 1 complete, with the report one tap away under a single h1", async () => {
    api.getAttempt.mockResolvedValue(passed);
    renderView(`${BIG_LESSON}?step=3`);

    expect(await screen.findByRole("heading", { level: 1 })).toHaveTextContent("Unit 1 complete");
    expect(screen.getByRole("link", { name: "Continue to Unit 2" })).toHaveAttribute(
      "href",
      "/app",
    );
    // The big-exercise buttons replace the report's own bottom button.
    expect(screen.queryByRole("link", { name: "Continue lesson" })).toBeNull();
    expect(screen.queryByText("A steady take.")).toBeNull();

    await userEvent.click(screen.getByRole("button", { name: "See details" }));
    expect(screen.getByText("A steady take.")).toBeVisible();
    expect(screen.getByRole("heading", { level: 2, name: "Your result" })).toBeInTheDocument();
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
  });

  it("a miss opens on Not yet, with Try again back on the exercise step", async () => {
    api.getAttempt.mockResolvedValue(missed);
    renderView(`${BIG_LESSON}?step=3`);

    expect(await screen.findByRole("heading", { level: 1 })).toHaveTextContent("Not yet");
    expect(screen.getByText("Pauses: 40 out of 100")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Try again" })).toHaveAttribute(
      "href",
      `${BIG_LESSON}?step=2`,
    );
  });

  it("refreshes the path and the history once the attempt has an outcome", async () => {
    api.getAttempt.mockResolvedValue(passed);
    const { invalidate } = renderView();

    await screen.findByRole("heading", { level: 1, name: "Unit 1 complete" });
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ["path"] });
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ["attempts"] });
    expect(invalidate).toHaveBeenCalledTimes(2);
  });

  it("refreshes nothing while the analysis is still running", async () => {
    api.getAttempt.mockResolvedValue(attempt([], "analyzing"));
    const { invalidate, unmount } = renderView();

    await screen.findByRole("heading", { name: /Analyzing your recording/ });
    expect(invalidate).not.toHaveBeenCalled();
    // Stop the page's polling before the next test.
    unmount();
  });
});
