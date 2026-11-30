// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from "vitest";
import { useFunnelStore } from "./store";

const STORAGE_KEY = "speakup-funnel";
const state = () => useFunnelStore.getState();

/** A visitor halfway through a funnel: answers, a guest token, a submitted attempt. */
function fillProgress() {
  state().setAnswers({ goal: "meetings" });
  state().markCompleted("lesson");
  state().setGuestToken("guest-token");
  state().setAttemptId("attempt-1");
  state().setClaimed();
  state().setResultSummary({ topIssues: ["pace"], score: 70 });
}

beforeEach(() => {
  localStorage.clear();
  state().reset();
});

describe("useFunnelStore", () => {
  it("entering a different funnel starts fresh (no answers or guest token carried over)", () => {
    state().enterFunnel("main", 1);
    fillProgress();
    state().captureAttribution({ utmSource: "google" });

    state().enterFunnel("spring-promo", 3);

    expect(state()).toMatchObject({
      funnelSlug: "spring-promo",
      funnelVersion: 3,
      answers: {},
      completed: [],
      guestToken: null,
      attemptId: null,
      claimed: false,
      topIssues: [],
      baselineScore: null,
      attribution: null,
    });
  });

  it("re-entering the same funnel keeps progress and the version its session started on", () => {
    state().enterFunnel("main", 1);
    fillProgress();
    state().setPath(["goal", "lesson"]);

    // Version 2 was published meanwhile: this visitor's session keeps playing version 1.
    state().enterFunnel("main", 2);

    expect(state()).toMatchObject({
      funnelSlug: "main",
      funnelVersion: 1,
      answers: { goal: "meetings" },
      completed: ["lesson"],
      path: ["goal", "lesson"],
      guestToken: "guest-token",
      attemptId: "attempt-1",
    });
  });

  it("before a session exists, re-entering takes the newer version", () => {
    state().enterFunnel("main", 1);
    state().setAnswers({ goal: "meetings" });
    state().enterFunnel("main", 2);
    expect(state()).toMatchObject({ funnelVersion: 2, answers: { goal: "meetings" } });
  });

  it("migrates a v1 saved state to funnelSlug main", async () => {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        version: 1,
        state: {
          answers: { goal: "meetings" },
          completed: ["lesson"],
          guestToken: "guest-token",
          attemptId: null,
          claimed: false,
          topIssues: [],
          baselineScore: null,
        },
      }),
    );

    await useFunnelStore.persist.rehydrate();

    expect(state()).toMatchObject({
      funnelSlug: "main",
      funnelVersion: null,
      attribution: null,
      answers: { goal: "meetings" },
      guestToken: "guest-token",
    });
    // The v1 visitor continues on /start or /f/main without losing anything.
    state().enterFunnel("main", 1);
    expect(state().guestToken).toBe("guest-token");
  });

  it("attribution is first-touch: a later visit with other UTMs doesn't overwrite it", () => {
    state().enterFunnel("main", 1);
    state().captureAttribution(null);
    expect(state().attribution).toBeNull();

    state().captureAttribution({ utmSource: "google", utmCampaign: "spring" });
    state().captureAttribution({ utmSource: "facebook" });

    expect(state().attribution).toEqual({ utmSource: "google", utmCampaign: "spring" });
  });
});

describe("wires queued for the funnel insights", () => {
  it("queues each wire once per session and drops what the API took", () => {
    const store = useFunnelStore.getState();
    store.reset();
    const start = { from: null, exit: null, to: "goal" };
    const next = { from: "goal", exit: "next", to: "route" };
    store.queueHops([start, next]);
    store.queueHops([start]); // walked again: not sent again
    expect(useFunnelStore.getState().hops).toEqual([start, next]);
    useFunnelStore.getState().hopsSent([start]);
    expect(useFunnelStore.getState().hops).toEqual([next]);
    useFunnelStore.getState().queueHops([start]);
    expect(useFunnelStore.getState().hops).toEqual([next]);
  });

  it("a different funnel starts with no wires and its draws not known yet", () => {
    const store = useFunnelStore.getState();
    store.enterFunnel("one", 1);
    store.setSplits({ test: "b" });
    store.queueHops([{ from: null, exit: null, to: "goal" }]);
    useFunnelStore.getState().enterFunnel("two", 1);
    expect(useFunnelStore.getState()).toMatchObject({ splits: null, hops: [], hopKeys: [] });
  });
});
