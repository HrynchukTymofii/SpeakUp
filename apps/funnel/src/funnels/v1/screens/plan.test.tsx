import { readFileSync } from "node:fs";
import { join } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ARCHETYPES, COPY } from "../content";
import { archetype, planFacts } from "../logic";
import { getV1 } from "../state";
import type { Answers } from "../types";
import { PlanReady } from "./Special";
import v from "./v1.module.css";

const ANSWERS: Answers = {
  gender: "man",
  situation: "work",
  difficulties: ["fast", "nervous", "words"],
  personality: "both",
  voice_goal: ["calm", "clear"],
  minutes_per_day: "10",
};
const cssSrc = readFileSync(join(__dirname, "v1.module.css"), "utf8").split("\r\n").join("\n");
const block = (sel: string) => {
  const at = cssSrc.indexOf(`\n${sel} {`);
  return at < 0 ? "" : cssSrc.slice(at, cssSrc.indexOf("}", at));
};
const html = (answers: Answers = ANSWERS) =>
  renderToStaticMarkup(<PlanReady st={{ ...getV1(), cur: "plan", answers }} next={() => {}} />);

describe("personal plan screen", () => {
  it("opens with the title, then the confidence chart: Now → After 8 weeks", () => {
    const out = html();
    const P = COPY.plan;
    const at = [P.title, P.chartCaption, ">Now<", ">After 8 weeks<", ">Week 1<", ">Week 8<"].map(
      (t) => out.indexOf(t),
    );
    expect(at.every((i) => i >= 0)).toBe(true);
    expect(at[0]).toBeLessThan(at[1]);
  });

  it("shows no weekly plan: the chart is followed directly by the profile", () => {
    const out = html();
    expect(out).not.toContain('aria-label="Plan"');
    // CSS module class names keep the source name (e.g. "_weekCard_x1y2"), so this catches the card class.
    expect(out).not.toContain("weekCard");
    const chart = out.indexOf(">Week 1<");
    const profile = out.indexOf(COPY.plan.profileTitle);
    expect(chart).toBeGreaterThanOrEqual(0);
    expect(chart).toBeLessThan(profile);
    expect(out.slice(chart, profile)).not.toContain("<ol");
  });

  it("then shows the profile card and one card of what the visitor told us, each with a corner visual", () => {
    const out = html();
    expect(out).toContain(ARCHETYPES[archetype(ANSWERS)].name);
    expect(planFacts(ANSWERS)).toEqual([
      {
        label: "Situation",
        value: "At work or in a meeting",
        img: "/img/objects/laptop-call.webp",
      },
      { label: "Hardest part", value: "Speaking too fast · Feeling nervous", icon: "stutter" },
      { label: "Personality", value: "A bit of both", art: "/img/options/kind/ambivert.webp?v=1" },
      { label: "Goal voice", value: "Calm & Clear", icon: "trendUp" },
      { label: "Daily practice", value: "10 min a day", icon: "clock" },
    ]);
    // One card, not six: the facts are cells of a single grid.
    expect(out.match(new RegExp(`class="[^"]*${v.factsCard}`, "g"))).toHaveLength(1);
    for (const f of planFacts(ANSWERS)) {
      expect(out).toContain(`>${f.label}<`);
      expect(out).toContain(`>${f.value.replace(/&/g, "&amp;")}<`);
    }
    expect(out).toContain('src="/img/options/kind/ambivert.webp?v=1"');
    expect(out).not.toContain("/img/leaders/");
  });

  it("puts the habits to change first in the grid's bottom-right cell (owner, 2026-12-02)", () => {
    const out = html();
    const card = out.slice(out.indexOf(v.factsCard));
    expect(card.indexOf(COPY.profile.habits)).toBeGreaterThan(card.indexOf("Daily practice"));
    // A cell of the facts grid (inside the <dl>), pinned to the right column; 5 facts + habits fill 3 rows.
    const dl = card.slice(card.indexOf("<dl"), card.indexOf("</dl>"));
    expect(dl).toContain(`<dt>${COPY.profile.habits}</dt>`);
    expect(dl).toContain(v.factHabitsCell);
    expect(planFacts(ANSWERS)).toHaveLength(5);
    expect(block(".factHabitsCell")).toMatch(/grid-column: 2/);
    for (const h of ARCHETYPES[archetype(ANSWERS)].habits)
      expect(card).toContain(h.replace(/“|”/g, (q) => q));
  });

  it("only lists what was answered", () => {
    expect(planFacts({ minutes_per_day: "5" })).toEqual([
      { label: "Daily practice", value: "5 min a day", icon: "clock" },
    ]);
  });

  it("drops the placeholder rating strip", () => {
    expect(html()).not.toContain("[4.7]");
  });
});

describe("What you told us: label on top, picture and value centred below (owner, 2026-12-02)", () => {
  const cells = () => {
    const out = html();
    const dl = out.slice(out.indexOf("<dl"), out.indexOf("</dl>"));
    return dl.split(`class="${v.fact}`).slice(1);
  };

  it("opens each cell with its label, then the picture, then the value", () => {
    const cell = cells().find((c) => c.includes(">Personality<"))!;
    const label = cell.indexOf(">Personality<");
    expect(label).toBeGreaterThanOrEqual(0);
    expect(cell.indexOf("ambivert.webp")).toBeGreaterThan(label);
    expect(cell.indexOf(">A bit of both<")).toBeGreaterThan(cell.indexOf("ambivert.webp"));
  });

  it("pins the label to the top and centres the picture and value in the space below", () => {
    expect(block(".fact")).toMatch(/flex-direction: column/);
    expect(block(".fact")).toMatch(/justify-content: flex-start/);
    const body = block(".factBody");
    expect(body).toMatch(/flex: 1/);
    expect(body).toMatch(/align-items: center/);
    expect(body).toMatch(/justify-content: center/);
    expect(body).toMatch(/text-align: center/);
  });

  it("from the second row on, sets picture and value side by side under the label (owner); habits stay stacked", () => {
    const by = (label: string) => cells().find((c) => c.includes(`>${label}<`))!;
    for (const l of ["Situation", "Hardest part"]) expect(by(l), l).not.toContain(v.factRow);
    for (const l of ["Personality", "Goal voice", "Daily practice"])
      expect(by(l).startsWith(` ${v.factRow}`), l).toBe(true);
    expect(by(COPY.profile.habits)).not.toContain(v.factRow);
    const row = block(".factRow .factBody");
    expect(row).toMatch(/flex-direction: row/);
    expect(row).toMatch(/justify-content: center/);
  });

  it("lays out the habits cell the same way: label on top, then its two habits", () => {
    const cell = cells().find((c) => c.includes(COPY.profile.habits))!;
    expect(cell.startsWith(` ${v.factHabitsCell}`)).toBe(true);
    expect(cell).toContain(`class="${v.factBody}"`);
    const habits = ARCHETYPES[archetype(ANSWERS)].habits;
    for (const h of habits)
      expect(cell.indexOf(h.replace(/&/g, "&amp;"))).toBeGreaterThan(
        cell.indexOf(COPY.profile.habits),
      );
  });

  it("writes the habits as plain text in the values' style: no pills, number badges or outlines", () => {
    const cell = cells().find((c) => c.includes(COPY.profile.habits))!;
    expect(cell).not.toContain("habitChip");
    expect(cell).not.toContain("habitNum");
    expect(cell).not.toContain("habitOutline");
    expect(cell.match(new RegExp(`class="${v.factValue}"`, "g"))).toHaveLength(2);
    expect(cssSrc).not.toContain(".habitOutline");
  });
});
