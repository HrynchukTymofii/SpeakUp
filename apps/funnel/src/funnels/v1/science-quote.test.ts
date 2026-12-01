import { describe, expect, it } from "vitest";
import { SCIENCE_QUOTES } from "./content";
import { scienceQuote } from "./logic";

describe("screen 5 quote, picked from screen 3 (screen 4 as a fallback)", () => {
  it("holds the owner's eight lines word for word, each with the research it's based on", () => {
    expect(SCIENCE_QUOTES).toEqual({
      interview: {
        quote: "The right words can make all the difference in an interview.",
        source: "Schroeder & Epley · Harvard, 2015",
      },
      meetings: {
        quote: "Your ideas deserve to be heard clearly in every meeting.",
        source: "Reitz & Edmondson · Harvard, 2024",
      },
      presentations: {
        quote: "Great ideas matter. So does how you deliver them.",
        source: "LeVasseur & Munz · BCCA, 2025",
      },
      small_talk: {
        quote: "Good conversations start with expressing yourself naturally.",
        source: "Sandstrom & Boothby · JSPR, 2021",
      },
      words: {
        quote: "You shouldn’t have to struggle to express what you already know.",
        source: "Burke et al. · JML, 1991",
      },
      fast: {
        quote: "Being understood matters just as much as having something to say.",
        source: "Journal of Nonverbal Behavior, 2024",
      },
      pronunciation: {
        quote: "Your accent doesn’t define your ability to communicate clearly.",
        source: "Chau & Huensch · SSLA, 2025",
      },
      dating: {
        quote:
          "Talking to someone you like changes your voice. Practice keeps it sounding like you.",
        source: "Hughes, Farley & Rhodes · Journal of Nonverbal Behavior, 2010",
      },
    });
  });

  it("are our own lines, not quotes: no quotation marks around them", () => {
    for (const { quote } of Object.values(SCIENCE_QUOTES)) expect(quote).not.toMatch(/[“”"]/);
  });

  it.each([
    ["work", "meetings"],
    ["presentation", "presentations"],
    ["interview", "interview"],
    ["new_people", "small_talk"],
    ["casual", "small_talk"],
    ["english", "pronunciation"],
  ])("situation %s → %s", (situation, key) => {
    expect(scienceQuote({ situation })).toBe(SCIENCE_QUOTES[key]);
  });

  it("talking to a girl / guy gets the dating line", () => {
    expect(scienceQuote({ situation: "dating", difficulties: ["fast"] })).toBe(
      SCIENCE_QUOTES.dating,
    );
  });

  it("'other' falls back to the first matching difficulty, then the interview line", () => {
    expect(scienceQuote({ situation: "other", difficulties: ["nervous", "fast"] })).toBe(
      SCIENCE_QUOTES.fast,
    );
    expect(scienceQuote({ situation: "other", difficulties: ["words"] })).toBe(
      SCIENCE_QUOTES.words,
    );
    expect(scienceQuote({ situation: "other" })).toBe(SCIENCE_QUOTES.interview);
    expect(scienceQuote({})).toBe(SCIENCE_QUOTES.interview);
  });

  it("uses en dashes (–), never em dashes (—), in quotes", () => {
    for (const { quote } of Object.values(SCIENCE_QUOTES)) expect(quote).not.toContain("—");
  });

  it("never lets a line start with a dash: a no-break space sits before each en dash", () => {
    for (const { quote } of Object.values(SCIENCE_QUOTES)) expect(quote).not.toMatch(/ –/);
  });
});
