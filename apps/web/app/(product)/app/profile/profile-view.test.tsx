// @vitest-environment jsdom
import {
  PATH_UNITS,
  type AttemptSummary,
  type CoursesResponse,
  type MeResponse,
  type PathResponse,
} from "@speakup/shared";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiClientError } from "@/lib/api";
import { ProfileView } from "./profile-view";

// `lib/env` validates the public env at import; the API client is replaced below.
vi.hoisted(() => {
  process.env.NEXT_PUBLIC_API_URL ??= "http://localhost:4000";
});

const api = vi.hoisted(() => ({
  getMe: vi.fn(),
  getCourses: vi.fn(),
  getAttempts: vi.fn(),
  getPath: vi.fn(),
  saveDailyGoal: vi.fn(),
  saveOnboarding: vi.fn(),
}));
vi.mock("@/lib/use-api", () => ({ useApi: () => api }));

function me(plan: MeResponse["entitlements"]["plan"] = "pro"): MeResponse {
  return {
    user: {
      id: "u1",
      email: "ada@example.com",
      createdAt: "2026-01-05T10:00:00.000Z",
      onboarding: null,
    },
    entitlements: { plan, dailyAnalysesLimit: plan === "pro" ? 50 : 3 },
    usage: { analysesToday: 1 },
    subscription: null,
  };
}

/** Every Path lesson seeded, so the Path is `ready`. */
function courses(): CoursesResponse {
  return {
    courses: PATH_UNITS.map((unit) => ({
      slug: unit.courseSlug,
      title: unit.title,
      summary: "",
      lessons: [...unit.lessons.map((lesson) => lesson.slug), unit.big.slug].map((slug, index) => ({
        slug,
        title: slug,
        order: index + 1,
        isFree: unit.number === 1,
        locked: false,
        exerciseSlugs: [`${slug}-take`],
      })),
    })),
  };
}

function path(overrides: Partial<PathResponse> = {}): PathResponse {
  return {
    dailyGoal: { minutes: 10, chosen: true },
    today: { minutes: 6, goalMet: false },
    streakDays: 4,
    completedExerciseSlugs: [],
    bigExercises: PATH_UNITS.map((unit) => ({
      unit: unit.number,
      exerciseSlug: unit.big.exerciseSlug,
      passed: false,
      tries: 0,
      best: null,
    })),
    ...overrides,
  };
}

/** A completed recording on each of the last `days` days: the old device-side streak. */
function attemptsOnLastDays(days: number): AttemptSummary[] {
  return Array.from({ length: days }, (_, i): AttemptSummary => ({
    id: `a${i}`,
    exerciseSlug: "drill-pace",
    status: "completed",
    createdAt: new Date(Date.now() - i * 24 * 60 * 60 * 1000).toISOString(),
    overallScore: 70,
    problems: [],
    subscores: [],
  }));
}

function renderProfile() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <ProfileView />
    </QueryClientProvider>,
  );
}

const goalCard = () => screen.findByRole("region", { name: "Daily goal" });
const goalButton = (card: HTMLElement, minutes: number) =>
  within(card).getByRole("button", { name: `${minutes} min` });

beforeEach(() => {
  vi.resetAllMocks();
  api.getMe.mockResolvedValue(me());
  api.getCourses.mockResolvedValue(courses());
  api.getAttempts.mockResolvedValue({ attempts: [] });
  api.getPath.mockResolvedValue(path());
  Element.prototype.scrollIntoView = vi.fn();
  window.location.hash = "";
});

describe("ProfileView: daily goal", () => {
  it("the current goal is pressed; choosing 15 calls saveDailyGoal(15)", async () => {
    // The server answers later, so the screen must already show 15 from the optimistic update.
    let answer: (response: PathResponse) => void = () => {};
    api.saveDailyGoal.mockReturnValue(
      new Promise<PathResponse>((resolve) => {
        answer = resolve;
      }),
    );
    renderProfile();

    const card = await goalCard();
    expect(card).toHaveAttribute("id", "daily-goal");
    expect(goalButton(card, 5)).toHaveAttribute("aria-pressed", "false");
    expect(goalButton(card, 10)).toHaveAttribute("aria-pressed", "true");
    expect(goalButton(card, 15)).toHaveAttribute("aria-pressed", "false");

    await userEvent.click(goalButton(card, 15));

    expect(api.saveDailyGoal).toHaveBeenCalledTimes(1);
    expect(api.saveDailyGoal.mock.calls[0]?.[0]).toBe(15);
    expect(goalButton(card, 15)).toHaveAttribute("aria-pressed", "true");
    expect(goalButton(card, 10)).toHaveAttribute("aria-pressed", "false");

    // The server's answer replaces the guess: the streak under the new goal is shorter.
    answer(path({ dailyGoal: { minutes: 15, chosen: true }, streakDays: 1 }));
    expect(await screen.findByText("1 day streak")).toBeInTheDocument();
    expect(goalButton(card, 15)).toHaveAttribute("aria-pressed", "true");
  });

  it("the chosen goal is marked with more than colour", async () => {
    renderProfile();

    const card = await goalCard();
    expect(goalButton(card, 10).querySelector("svg")).not.toBeNull();
    expect(goalButton(card, 5).querySelector("svg")).toBeNull();
  });

  it("a failed save says so", async () => {
    api.saveDailyGoal.mockRejectedValue(new ApiClientError(500, "internal", "boom"));
    renderProfile();

    const card = await goalCard();
    await userEvent.click(goalButton(card, 5));

    expect(await within(card).findByRole("alert")).toHaveTextContent(
      "Couldn’t save your daily goal",
    );
    // The guess is taken back.
    expect(goalButton(card, 10)).toHaveAttribute("aria-pressed", "true");
    expect(goalButton(card, 5)).toHaveAttribute("aria-pressed", "false");
  });

  it("tapping the goal already chosen saves nothing", async () => {
    renderProfile();

    const card = await goalCard();
    await userEvent.click(goalButton(card, 10));

    expect(api.saveDailyGoal).not.toHaveBeenCalled();
  });

  it("Free users are told that 3 analyses a day is about 6 minutes", async () => {
    api.getMe.mockResolvedValue(me("free"));
    api.getPath.mockResolvedValue(path({ dailyGoal: { minutes: 5, chosen: false } }));
    renderProfile();

    const card = await goalCard();
    expect(card).toHaveTextContent("3 analyses a day, about 6 minutes");
  });

  it("Pro users don't get the Free line", async () => {
    renderProfile();

    expect(await goalCard()).not.toHaveTextContent("3 analyses a day");
  });

  it("is hidden while the API doesn't serve the Path", async () => {
    api.getPath.mockRejectedValue(new ApiClientError(404, "not_found", "Not found"));
    renderProfile();

    expect(await screen.findByRole("heading", { level: 1, name: "Profile" })).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Daily goal" })).not.toBeInTheDocument();
    expect(screen.getByText("Day streak not available")).toBeInTheDocument();
  });

  it("opened from the Path's top bar (#daily-goal), brings the card into view", async () => {
    window.location.hash = "#daily-goal";
    renderProfile();

    const card = await goalCard();
    expect(Element.prototype.scrollIntoView).toHaveBeenCalledTimes(1);
    expect(vi.mocked(Element.prototype.scrollIntoView).mock.contexts[0]).toBe(card);
  });
});

describe("ProfileView: stats", () => {
  it("the streak tile shows the server's streak", async () => {
    // Seven days of recordings on this device, but the server counts days at the goal: 4.
    api.getAttempts.mockResolvedValue({ attempts: attemptsOnLastDays(7) });
    renderProfile();

    expect(await screen.findByText("4 day streak")).toBeInTheDocument();
    expect(screen.queryByText("7 day streak")).not.toBeInTheDocument();
  });

  it('"See the lessons that fix these" opens the Library', async () => {
    api.getAttempts.mockResolvedValue({
      attempts: attemptsOnLastDays(1).map((a) => ({ ...a, problems: ["too-fast" as const] })),
    });
    renderProfile();

    expect(
      await screen.findByRole("link", { name: /See the lessons that fix these/ }),
    ).toHaveAttribute("href", "/app/library");
  });
});
