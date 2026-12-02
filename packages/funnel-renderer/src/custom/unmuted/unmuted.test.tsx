// @vitest-environment jsdom
import type { FunnelSessionAnswers } from "@speakup/shared";
import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { PlayerSession } from "../index";
import { CommitSlides, COMMIT_TIMING } from "./CommitSlides";
import { ConsentBanner, ConsentContext, type ConsentAdapter } from "./ConsentBanner";
import { ARCHETYPES, SCIENCE_QUOTES } from "./content";
import { FriendSays } from "./FriendSays";
import { MinutesDials } from "./MinutesDials";
import { OwnVoiceFigure } from "./OwnVoiceFigure";
import { PlanSummary } from "./PlanSummary";
import { PredictSummary } from "./PredictSummary";
import { QuietCostCounter } from "./QuietCostCounter";
import { ScienceQuote } from "./ScienceQuote";

const session = (answers: FunnelSessionAnswers = {}): PlayerSession => ({
  answers,
  setAnswer: vi.fn(),
  next: vi.fn(),
  sessionId: "session-1",
  onEvent: vi.fn(),
});

/** jsdom has no matchMedia: report reduced motion on or off. */
function reducedMotion(on: boolean) {
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: on && query.includes("prefers-reduced-motion"),
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
  }));
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("science_quote", () => {
  it("shows the line for the situation, with the research it's based on", () => {
    render(
      <ScienceQuote
        {...session({ sit: "work" })}
        blockId="q"
        props={{ from: "sit", fallback: "hard" }}
      />,
    );
    const quote = SCIENCE_QUOTES.meetings;
    // The line is the science screen's title (v1 draws it as the h1).
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(quote?.quote ?? "missing");
    expect(screen.getByText(`Based on: ${quote?.source ?? "missing"}`)).toBeInTheDocument();
  });

  it("falls back to the difficulties named by `fallback`", () => {
    render(
      <ScienceQuote
        {...session({ sit: "other", hard: ["nervous", "words"] })}
        blockId="q"
        props={{ from: "sit", fallback: "hard" }}
      />,
    );
    expect(screen.getByText(SCIENCE_QUOTES.words?.quote ?? "missing")).toBeInTheDocument();
  });
});

describe("own_voice_figure", () => {
  it("is one described picture: what you hear vs what they hear", () => {
    render(<OwnVoiceFigure {...session()} blockId="f" props={{}} />);
    const figure = screen.getByRole("img", { name: /deeper and fuller than what others hear/ });
    expect(within(figure).getByText("What you hear")).toBeInTheDocument();
    expect(within(figure).getByText("What they hear")).toBeInTheDocument();
  });
});

describe("quiet_cost_counter", () => {
  it("counts the yearly times from the monthly answer, readable as one number", () => {
    reducedMotion(true);
    const { container } = render(
      <QuietCostCounter {...session({ quiet: "4-10" })} blockId="c" props={{ answer: "quiet" }} />,
    );
    expect(screen.getByText("84 times a year")).toBeInTheDocument();
    // The big number and one dot per time are decoration for the sentence above.
    expect(container.querySelectorAll("[aria-hidden='true'] i")).toHaveLength(84);
  });

  it("lands on the final number even while animating", async () => {
    reducedMotion(false);
    vi.useFakeTimers();
    render(
      <QuietCostCounter {...session({ quiet: "lots" })} blockId="c" props={{ answer: "quiet" }} />,
    );
    await act(async () => {
      vi.advanceTimersByTime(3000);
    });
    expect(screen.getByTestId("quiet-count")).toHaveTextContent("144");
  });
});

describe("friend_says", () => {
  it("fills the friend's line with the picked words", () => {
    render(
      <FriendSays {...session({ now: ["quiet", "fast"] })} blockId="f" props={{ answer: "now" }} />,
    );
    expect(screen.getByText(/I’d say…/)).toHaveTextContent("quiet and fast");
    expect(
      screen.getByRole("img", { name: "A friend thinking about how you sound" }),
    ).toBeVisible();
  });

  it("trails off before anything is picked", () => {
    render(<FriendSays {...session()} blockId="f" props={{ answer: "now" }} />);
    expect(screen.getByText(/I’d say…/).querySelector("em")).toHaveTextContent("…");
  });
});

describe("minutes_dials", () => {
  const props = { question: { key: "minutes" }, minutes: [5, 10, 15, 20] };

  it("asks with one radio per dial, each named by its minutes", () => {
    render(<MinutesDials {...session({ minutes: "10" })} blockId="m" props={props} />);
    const radios = screen.getAllByRole("radio");
    expect(radios).toHaveLength(4);
    expect(screen.getByRole("radio", { name: "10 minutes a day, Normal" })).toHaveAttribute(
      "aria-checked",
      "true",
    );
    expect(screen.getByRole("radio", { name: "5 minutes a day, Easy" })).toHaveAttribute(
      "aria-checked",
      "false",
    );
  });

  it("saves the picked minutes as the question's answer", async () => {
    const s = session();
    render(<MinutesDials {...s} blockId="m" props={props} />);
    await userEvent.click(screen.getByRole("radio", { name: /^15 minutes/ }));
    expect(s.setAnswer).toHaveBeenCalledWith("minutes", "15");
  });
});

describe("predict_summary", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 11, 1, 12));
  });

  it("predicts the date from the minutes chosen and draws the plan length", () => {
    render(
      <PredictSummary {...session({ mins: "5" })} blockId="p" props={{ minutesKey: "mins" }} />,
    );
    expect(
      screen.getByText("Speak clearly and confidently by Feb 23 with the Unmuted plan"),
    ).toBeInTheDocument();
    for (const t of ["Now", "New skill", "Today", "12 weeks"]) {
      expect(screen.getByText(t)).toBeInTheDocument();
    }
    expect(screen.getByText("Based on 5 minutes of practice a day.")).toBeInTheDocument();
  });
});

describe("plan_summary", () => {
  const answers: FunnelSessionAnswers = {
    gender: "man",
    situation: "work",
    difficulties: ["fast", "nervous", "words"],
    personality: "both",
    "role-model": "jobs",
    goal: ["calm", "clear"],
    minutes: "10",
  };

  it("draws the confidence chart, the profile, then what the visitor told us", () => {
    const { container } = render(
      <PlanSummary {...session(answers)} blockId="p" props={{ goalKey: "goal" }} />,
    );
    const text = container.textContent ?? "";
    const order = [
      "Your confidence level",
      "After 8 weeks",
      "Your speaking profile",
      ARCHETYPES.rusher.name,
      "What you told us",
      "Calm & Clear",
      "Habits to change first",
    ].map((t) => text.indexOf(t));
    expect(order.every((i) => i >= 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    for (const t of ["Week 1", "Week 3", "Week 5", "Week 8"]) {
      expect(screen.getByText(t)).toBeInTheDocument();
    }
  });

  it("lists the facts as terms and the habits as the card's last row", () => {
    render(<PlanSummary {...session(answers)} blockId="p" props={{ goalKey: "goal" }} />);
    const card = screen.getByRole("region", { name: "What you told us" });
    expect(within(card).getByText("Inspired by").tagName).toBe("DT");
    expect(within(card).getByText("Steve Jobs").tagName).toBe("DD");
    const habits = within(card).getByText("Habits to change first");
    for (const h of ARCHETYPES.rusher.habits) {
      const habit = within(card).getByText(h);
      expect(habits.compareDocumentPosition(habit) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    }
  });
});

describe("commit_slides", () => {
  const props = {
    slides: [
      "By {{date}} **Pause** *when it matters.*",
      "By {{date}} **Say it once.** *Be understood.*",
      "**Let’s go!**",
    ],
  };

  beforeEach(() => {
    reducedMotion(false);
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 1, 12));
  });

  it("starts blank, lands each slide with its date, then moves on after the last", async () => {
    const s = session({ minutes: "10" });
    const { container } = render(<CommitSlides {...s} blockId="c" props={props} />);
    expect(container.textContent).toBe("");
    const T = COMMIT_TIMING;
    await act(async () => vi.advanceTimersByTime(T.blank));
    expect(container).toHaveTextContent("By January 17 Pause when it matters.");
    await act(async () => vi.advanceTimersByTime(T.land + T.hold));
    await act(async () => vi.advanceTimersByTime(T.leave));
    expect(container).toHaveTextContent("By January 26 Say it once. Be understood.");
    await act(async () => vi.advanceTimersByTime(T.land + T.hold));
    await act(async () => vi.advanceTimersByTime(T.leave));
    expect(container).toHaveTextContent("Let’s go!");
    expect(s.next).not.toHaveBeenCalled();
    await act(async () => vi.advanceTimersByTime(T.land + T.last));
    expect(s.next).toHaveBeenCalledTimes(1);
    expect(s.next).toHaveBeenCalledWith();
  });

  it("never fills the date into the markup: an answer can't become a link", async () => {
    const s = session({ minutes: "10" });
    const { container } = render(
      <CommitSlides {...s} blockId="c" props={{ slides: ["[x](/y) {{date}}", "b"] }} />,
    );
    await act(async () => vi.advanceTimersByTime(COMMIT_TIMING.blank));
    expect(container.querySelector("a")).toHaveAttribute("href", "/y");
    expect(container).toHaveTextContent("x January 26");
  });
});

describe("consent_banner", () => {
  const props = { termsHref: "/legal/terms", privacyHref: "/legal/privacy" };
  const adapter = (over: Partial<ConsentAdapter> = {}): ConsentAdapter => ({
    required: true,
    consent: null,
    decide: vi.fn(),
    ...over,
  });
  const draw = (value: ConsentAdapter | null) =>
    render(
      <ConsentContext.Provider value={value}>
        <ConsentBanner {...session()} blockId="c" props={props} />
      </ConsentContext.Provider>,
    );

  it("asks an undecided visitor who must be asked, with links to the terms and privacy", () => {
    draw(adapter());
    const banner = screen.getByRole("region", { name: "Cookies for measurement" });
    expect(within(banner).getByRole("link", { name: "Terms" })).toHaveAttribute(
      "href",
      "/legal/terms",
    );
    expect(within(banner).getByRole("link", { name: "Privacy" })).toHaveAttribute(
      "href",
      "/legal/privacy",
    );
  });

  it("offers Accept and Decline as equal buttons and reports the choice", async () => {
    const a = adapter();
    draw(a);
    const accept = screen.getByRole("button", { name: "Accept" });
    const decline = screen.getByRole("button", { name: "Decline" });
    expect(accept.parentElement).toBe(decline.parentElement);
    await userEvent.click(decline);
    expect(a.decide).toHaveBeenCalledWith("denied");
    await userEvent.click(accept);
    expect(a.decide).toHaveBeenCalledWith("granted");
  });

  it("stays hidden without an adapter, where consent isn't needed, or once decided", () => {
    for (const value of [
      null,
      adapter({ required: false }),
      adapter({ consent: "granted" }),
      adapter({ consent: "denied" }),
    ]) {
      const { container, unmount } = draw(value);
      expect(container).toBeEmptyDOMElement();
      unmount();
    }
  });
});
