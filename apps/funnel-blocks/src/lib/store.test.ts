import { describe, expect, it } from "vitest";
import { PROGRESS_KEY_PREFIX, PURCHASE_TTL_DAYS, RESUME_TTL_DAYS } from "@/config/funnel";
import {
  clearProgress,
  emptyState,
  freshen,
  freshenVisit,
  restart,
  type VisitorState,
} from "./store";

const DAY = 864e5;
const NOW = Date.UTC(2026, 11, 2);

function visitor(over: Partial<VisitorState> = {}): VisitorState {
  return {
    ...emptyState(),
    sessionId: "s-1",
    startedAt: NOW - DAY,
    updatedAt: NOW - DAY,
    ctx: "interview",
    email: "a@b.co",
    leadId: "lead-1",
    marketing: true,
    planId: "w4",
    attribution: {
      fbclid: "x",
      fbc: "fb.1.1.x",
      fbp: "fb.1.1.2",
      utm: { utm_source: "meta" },
      landingUrl: "https://example.test/",
      referrer: null,
    },
    variants: { price: "control" },
    consent: "granted",
    ...over,
  };
}

describe("visitor store", () => {
  it("starting over keeps who the visitor is and clears what they did", () => {
    const s = restart(visitor(), NOW);
    expect(s).toMatchObject({
      sessionId: "s-1",
      ctx: "interview",
      variants: { price: "control" },
      consent: "granted",
      attribution: visitor().attribution,
      email: null,
      leadId: null,
      marketing: null,
      planId: null,
      purchase: null,
      startedAt: NOW,
      updatedAt: NOW,
    });
  });

  it("keeps a recent visit, restarts one untouched for longer than the resume window", () => {
    expect(freshen(visitor(), NOW).email).toBe("a@b.co");
    const stale = visitor({ updatedAt: NOW - (RESUME_TTL_DAYS + 1) * DAY });
    expect(freshen(stale, NOW).email).toBeNull();
    expect(freshen(stale, NOW).sessionId).toBe("s-1");
  });

  it("keeps a purchase past the resume window, forgets it after the purchase window", () => {
    const purchase = {
      subscriptionId: "sub_1",
      planId: "w4" as const,
      amount: 1999,
      currency: "usd",
      email: "a@b.co",
      at: NOW,
    };
    const bought = (days: number) => visitor({ purchase, updatedAt: NOW - days * DAY });
    expect(freshen(bought(RESUME_TTL_DAYS + 1), NOW).purchase).toEqual(purchase);
    expect(freshen(bought(PURCHASE_TTL_DAYS + 1), NOW).purchase).toBeNull();
  });

  it("clears saved funnel progress under the progress prefix and nothing else", () => {
    const data = new Map<string, string>([
      [`${PROGRESS_KEY_PREFIX}unmuted-v1`, "{}"],
      [`${PROGRESS_KEY_PREFIX}other`, "{}"],
      ["unrelated", "keep"],
    ]);
    const storage = {
      get length() {
        return data.size;
      },
      key: (i: number) => [...data.keys()][i] ?? null,
      removeItem: (k: string) => void data.delete(k),
    };
    clearProgress(storage);
    expect([...data.keys()]).toEqual(["unrelated"]);
  });

  it("a visit that starts over also drops the funnel runs it saved; a kept one doesn't", () => {
    const data = new Map<string, string>([[`${PROGRESS_KEY_PREFIX}unmuted-v1`, "{}"]]);
    const storage = {
      get length() {
        return data.size;
      },
      key: (i: number) => [...data.keys()][i] ?? null,
      removeItem: (k: string) => void data.delete(k),
    };
    expect(freshenVisit(visitor(), NOW, storage).email).toBe("a@b.co");
    expect(data.size).toBe(1);
    const stale = visitor({ updatedAt: NOW - (RESUME_TTL_DAYS + 1) * DAY });
    expect(freshenVisit(stale, NOW, storage).email).toBeNull();
    expect(data.size).toBe(0);
  });
});
