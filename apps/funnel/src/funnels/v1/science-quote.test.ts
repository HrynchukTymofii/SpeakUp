import { describe, expect, it } from "vitest";
import { SCIENCE_QUOTES } from "./content";
import { scienceQuote } from "./logic";

describe("screen 5 quote, picked from screen 3 (screen 4 as a fallback)", () => {
  it("holds the owner's seven quotes word for word", () => {
    expect(SCIENCE_QUOTES).toEqual({
      interview: {
        quote: "“Your best ally may be your own voice.”",
        source: "Schroeder & Epley · Harvard, 2015",
      },
      meetings: {
        quote: "“Speaking up – and being heard – in organizations is critical.”",
        source: "Reitz & Edmondson · Harvard, 2024",
      },
      presentations: {
        quote: "“Evaluations focused much more on speech delivery than on speech content.”",
        source: "LeVasseur & Munz · BCCA, 2025",
      },
      small_talk: {
        quote: "“People are often happier when they talk to strangers.”",
        source: "Sandstrom & Boothby · JSPR, 2021",
      },
      words: {
        quote: "“Temporarily unable to retrieve a known word.”",
        source: "Burke et al. · JML, 1991",
      },
      fast: {
        quote:
          "“Faster vocal speed initially increases perceived source confidence and message processing.”",
        source: "Journal of Nonverbal Behavior, 2024",
      },
      pronunciation: {
        quote: "“Having an accent does not mean being unintelligible.”",
        source: "Chau & Huensch · SSLA, 2025",
      },
    });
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

  it("dating / other fall back to the first matching difficulty, then the HBR quote", () => {
    expect(scienceQuote({ situation: "dating", difficulties: ["nervous", "fast"] })).toBe(
      SCIENCE_QUOTES.fast,
    );
    expect(scienceQuote({ situation: "other", difficulties: ["words"] })).toBe(
      SCIENCE_QUOTES.words,
    );
    expect(scienceQuote({ situation: "other", difficulties: ["pronunciation"] })).toBe(
      SCIENCE_QUOTES.pronunciation,
    );
    expect(scienceQuote({ situation: "dating" })).toBe(SCIENCE_QUOTES.interview);
    expect(scienceQuote({})).toBe(SCIENCE_QUOTES.interview);
  });

  it("uses en dashes (–), never em dashes (—), in quotes", () => {
    for (const { quote } of Object.values(SCIENCE_QUOTES)) expect(quote).not.toContain("—");
  });

  it("never lets a line start with a dash: a no-break space sits before each en dash", () => {
    for (const { quote } of Object.values(SCIENCE_QUOTES)) expect(quote).not.toMatch(/ –/);
  });
});
