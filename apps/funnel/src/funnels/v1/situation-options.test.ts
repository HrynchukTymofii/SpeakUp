import { describe, expect, it } from "vitest";
import { GOAL_PHRASE, GOAL_READY, PLAN_TOPIC, SCREEN } from "./content";
import { optionsFor } from "./logic";

const labels = (gender?: "man" | "woman") => optionsFor("situation", { gender }).map((o) => o.t);

describe("situation options by gender", () => {
  it("men get 'Talking to a girl' right under the job interview", () => {
    const l = labels("man");
    expect(l[l.indexOf("In a job interview") + 1]).toBe("Talking to a girl");
    expect(l).not.toContain("Talking to a guy");
  });

  it("women get 'Talking to a guy' just before 'Other situations'", () => {
    const l = labels("woman");
    expect(l.at(-2)).toBe("Talking to a guy");
    expect(l.at(-1)).toBe("Other situations");
    expect(l).not.toContain("Talking to a girl");
  });

  it("without a gender there is no dating option", () => {
    expect(labels()).toEqual(SCREEN.situation.opts!.map((o) => o.t));
  });

  it("both are the same 'dating' answer, which names the plan", () => {
    for (const g of ["man", "woman"] as const)
      expect(optionsFor("situation", { gender: g }).filter((o) => o.v === "dating")).toHaveLength(
        1,
      );
    expect(PLAN_TOPIC.dating).toBe("Dating");
    expect(GOAL_READY.dating).toBe("Date");
    expect(GOAL_PHRASE.dating).toBe("dates");
  });

  it("leaves other screens' options alone", () => {
    expect(optionsFor("difficulties", { gender: "man" })).toEqual(SCREEN.difficulties.opts);
  });
});
