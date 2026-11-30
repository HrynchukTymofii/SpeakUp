// @vitest-environment jsdom
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { funnelApi } from "../api";
import { useFunnelStore } from "../store";
import type { FunnelContext, FunnelStep } from "../types";
import { emailSuggestion } from "./email-gate-step";
import { FunnelScreen } from "./index";

vi.hoisted(() => {
  process.env.NEXT_PUBLIC_API_URL ??= "http://localhost:4000";
});
vi.mock("../analytics", () => ({ track: vi.fn() }));
vi.mock("../api", () => ({ funnelApi: { setEmail: vi.fn() } }));

beforeEach(() => {
  useFunnelStore.setState({ guestToken: "tok" });
  vi.mocked(funnelApi.setEmail).mockResolvedValue(undefined);
});
afterEach(() => vi.clearAllMocks());

const show = (step: object, questionAnswers: FunnelContext["questionAnswers"] = {}) => {
  const onNext = vi.fn();
  const ctx: FunnelContext = {
    answers: {},
    questionAnswers,
    topIssues: [],
    labels: {
      "voice-now": { fast: "Fast", quiet: "Quiet" },
      "voice-goal": { calm: "Calm", clear: "Clear" },
    },
  };
  render(<FunnelScreen step={{ id: "s", ...step } as FunnelStep} ctx={ctx} onNext={onNext} />);
  return onNext;
};

describe("email gate", () => {
  it("suggests a fix for a mistyped domain", () => {
    expect(emailSuggestion("anna@gmial.com")).toBe("anna@gmail.com");
    expect(emailSuggestion("anna@gmail.con")).toBe("anna@gmail.com");
    expect(emailSuggestion("anna@gmail.com")).toBeNull();
    expect(emailSuggestion("anna")).toBeNull();
  });

  it("completes the address from a domain chip, saves it with the opt-in and moves on", async () => {
    const onNext = show({
      template: "email_gate",
      content: { optInLabel: "Send me 1 short speaking tip a week" },
    });
    const field = screen.getByLabelText("Email");
    await userEvent.type(field, "anna");
    await userEvent.click(screen.getByRole("button", { name: "@gmail.com" }));
    expect(field).toHaveValue("anna@gmail.com");
    await userEvent.click(screen.getByRole("checkbox", { name: /speaking tip/ }));
    await userEvent.click(screen.getByRole("button", { name: "Show my plan" }));
    await waitFor(() => expect(onNext).toHaveBeenCalledWith());
    expect(funnelApi.setEmail).toHaveBeenCalledWith("tok", {
      email: "anna@gmail.com",
      marketingOptIn: true,
    });
  });

  it("offers the fix for a typo", async () => {
    show({ template: "email_gate", content: {} });
    await userEvent.type(screen.getByLabelText("Email"), "anna@gmial.com");
    await userEvent.click(screen.getByRole("button", { name: /anna@gmail\.com/ }));
    expect(screen.getByLabelText("Email")).toHaveValue("anna@gmail.com");
  });

  it("won't go on without a real address, nor when saving fails", async () => {
    const onNext = show({ template: "email_gate", content: {} });
    const go = screen.getByRole("button", { name: "Show my plan" });
    expect(go).toBeDisabled();
    vi.mocked(funnelApi.setEmail).mockRejectedValue(new Error("down"));
    await userEvent.type(screen.getByLabelText("Email"), "anna@x.co");
    await userEvent.click(go);
    expect(await screen.findByRole("alert")).toBeVisible();
    expect(onNext).not.toHaveBeenCalled();
  });
});

describe("profile", () => {
  const archetype = (id: string, name: string, answer: string, values: string[]) => ({
    id,
    name,
    tagline: `${name} tagline`,
    habits: [`${name} habit`],
    signs: [{ answer, values }],
  });

  it("reveals the archetype with most signs and saves it", async () => {
    const onNext = show(
      {
        template: "profile",
        content: {
          question: { key: "archetype" },
          archetypes: [
            archetype("quiet-expert", "The Quiet Expert", "talked-over", ["stop"]),
            archetype("rusher", "The Rusher", "voice-now", ["fast"]),
          ],
        },
      },
      { "voice-now": ["fast"] },
    );
    expect(screen.getByRole("heading", { name: "You're The Rusher." })).toBeVisible();
    expect(screen.getByText("The Rusher tagline")).toBeVisible();
    expect(screen.getByText(/1 of 2/)).toBeVisible();
    expect(screen.getByText("The Rusher habit")).toBeVisible();
    await userEvent.click(screen.getByRole("button", { name: "Continue" }));
    expect(onNext).toHaveBeenCalledWith({ archetype: "rusher" });
  });
});

describe("plan ready", () => {
  it("shows now and goal, the steps and a plan number", () => {
    show(
      {
        template: "plan_ready",
        content: {
          heading: "Ready in {{days}} days",
          now: "voice-now",
          goal: "voice-goal",
          calendar: { answer: "when", days: { week: 7 }, fallbackDays: 28 },
          steps: [{ title: "Slowing down and pausing", days: "Days 1–3" }],
        },
      },
      { "voice-now": ["fast", "quiet"], "voice-goal": ["calm"], when: "week" },
    );
    expect(screen.getByRole("heading", { name: "Ready in 7 days" })).toBeVisible();
    const chart = screen.getByRole("figure", { name: /Now: Fast, Quiet. Goal: Calm/ });
    expect(chart).toBeVisible();
    expect(screen.getByText("Slowing down and pausing")).toBeVisible();
    expect(screen.getByText(/^Plan #UM-\d{4}$/)).toBeVisible();
  });
});

describe("loader extras", () => {
  it("shows the research card and the first review", () => {
    show({
      template: "loader_with_questions",
      content: {
        heading: "Building your plan…",
        checklist: ["Checking your speaking habits"],
        durationMs: 9000,
        fact: "Practising out loud beats reading tips.",
        reviews: [{ quote: "I finally stopped rushing.", author: "Anna, 31" }],
        questions: [],
      },
    });
    expect(screen.getByText("Practising out loud beats reading tips.")).toBeVisible();
    expect(screen.getByText(/I finally stopped rushing/)).toBeVisible();
  });
});

describe("optional voice check", () => {
  it("skip saves the choice and moves on", async () => {
    const onNext = show({ template: "mic_permission", content: { skipLabel: "Skip for now" } });
    await userEvent.click(screen.getByRole("button", { name: "Skip for now" }));
    expect(onNext).toHaveBeenCalledWith({ "voice-check": "skipped" });
  });
});
