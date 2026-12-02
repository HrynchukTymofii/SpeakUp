import { readFileSync } from "node:fs";
import { join } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { PRICE_SETS } from "@/config/funnel";
import { FUNNELS, funnelAt } from "../../registry";
import { PlansProvider } from "../../v1/plans";
import { PW2 } from "../../v1/paywall-v2";
import { GAP } from "../gap/flow";
import { V3_STORAGE_KEYS, v3Theme } from "../keys";
import { MOMENT } from "../moment/flow";
import { getV3, restorable, type V3State } from "../state";
import { V3_FUNNELS, type Answers, type FunnelDef, type PaywallStep } from "../types";
import { V3App } from "../V3App";
import { cleanName } from "./Beats";
import { Paywall } from "./Paywall";
import { toggle } from "./Questions";

const html = (def: FunnelDef, answers: Answers = {}, name = "", showReviews = false) => {
  const st: V3State = { ...getV3(), answers, name, cur: "paywall" };
  const step = def.steps.find((x) => x.kind === "paywall") as PaywallStep;
  return renderToStaticMarkup(
    <PlansProvider plans={PRICE_SETS.control}>
      <Paywall
        st={st}
        def={def}
        step={step}
        c={{ a: answers, name }}
        next={() => {}}
        showReviews={showReviews}
      />
    </PlansProvider>,
  );
};
const count = (text: string, part: string) => text.split(part).length - 1;

describe("v3 funnels in the app", () => {
  it("each have their own address, saved run, look and switcher entry", () => {
    expect(new Set(Object.values(V3_STORAGE_KEYS)).size).toBe(V3_FUNNELS.length);
    for (const f of V3_FUNNELS) {
      expect(funnelAt(`/${f}`).id).toBe(f);
      expect(FUNNELS.find((x) => x.id === f)?.storageKey).toBe(V3_STORAGE_KEYS[f]);
      const page = readFileSync(join(__dirname, `../../../app/${f}/page.tsx`), "utf8");
      expect(page).toContain(`funnel="${f}"`);
      const theme = readFileSync(join(__dirname, `../../../styles/${v3Theme(f)}.css`), "utf8");
      expect(theme).toContain(`html.${v3Theme(f)}`);
    }
    // Their headline fonts load only where used (no preload on every page).
    const layout = readFileSync(join(__dirname, "../../../app/layout.tsx"), "utf8");
    expect(layout).toMatch(/Red_Hat_Display\(\{[^}]*variable: "--font-redhat"[^}]*preload: false/s);
    expect(layout).toMatch(/Lexend\(\{[^}]*variable: "--font-lexend"[^}]*preload: false/s);
    expect(layout).toContain("${redHat.variable} ${lexend.variable}");
    // The older funnels keep their addresses.
    expect(funnelAt("/v2").id).toBe("v2");
    expect(funnelAt("/").id).toBe("quiz");
  });

  it("open on their first question, server-rendered", () => {
    const moment = renderToStaticMarkup(<V3App funnel="v3-moment" />);
    expect(moment).toContain("When did that last happen to you?");
    const gap = renderToStaticMarkup(<V3App funnel="v3-gap" />);
    expect(gap).toContain("Where does speaking matter most to you right now?");
    expect(gap).toContain("What they hear");
    // The Moment opens on a picture.
    expect(moment).toContain("/img/scenes/call-man-neg.webp");
  });

  it("keep both looks on the app's own colours", () => {
    for (const f of V3_FUNNELS) {
      const theme = readFileSync(join(__dirname, `../../../styles/${v3Theme(f)}.css`), "utf8");
      // The first v3 palettes (highlighter yellow, amber) are gone.
      expect(theme).not.toMatch(/#ffe14d|#ffc857/i);
    }
    // The Moment re-maps none of the app's colours; it only adds its own marks.
    const moment = readFileSync(join(__dirname, "../../../styles/theme-v3-moment.css"), "utf8");
    expect(moment).not.toMatch(/^\s*--(bg|surface|ink|cobalt|navy):/m);
  });

  it("resume a saved run only while every screen in it still exists and it is fresh", () => {
    const now = Date.now();
    const run = { version: 1, cur: "where", hist: ["last_when"], updatedAt: now };
    expect(restorable(MOMENT, run, now)).toBe(true);
    expect(restorable(MOMENT, { ...run, hist: ["removed_step"] }, now)).toBe(false);
    expect(restorable(MOMENT, { ...run, updatedAt: now - 8 * 864e5 }, now)).toBe(false);
    expect(restorable(GAP, run, now)).toBe(false);
    expect(restorable(MOMENT, null, now)).toBe(false);
  });
});

describe("v3 answers", () => {
  it("multi-select: 'none' clears the rest, any other pick clears 'none', a max drops the oldest", () => {
    expect(toggle(["a"], "b", {})).toEqual(["a", "b"]);
    expect(toggle(["a", "b"], "a", {})).toEqual(["b"]);
    expect(toggle(["a", "b"], "none", { none: "none" })).toEqual(["none"]);
    expect(toggle(["none"], "a", { none: "none" })).toEqual(["a"]);
    expect(toggle(["a", "b"], "c", { max: 2 })).toEqual(["b", "c"]);
  });

  it("tidies a typed first name", () => {
    expect(cleanName("  tim  ")).toBe("Tim");
    expect(cleanName("anne-marie o’neil")).toBe("Anne-marie o’neil");
    expect(cleanName("<b>x</b> 42")).toBe("Bxb");
    expect(cleanName("!!!")).toBe("");
    expect(cleanName("a".repeat(60))).toHaveLength(24);
  });
});

describe("v3 paywalls", () => {
  const RUN: Answers = {
    where: "meeting",
    happened: ["blank"],
    next: "interview",
    next_when: "two",
    sound: ["calm"],
    minutes: "15",
  };

  it("The Moment: speaks to the visitor by name about their own moment", () => {
    const out = html(MOMENT, RUN, "Tim");
    expect(out).toContain("Tim, this is the plan for your interview.");
    expect(out).toContain("In the meeting, your mind went blank.");
    expect(out).toContain("You say it once, calm.");
    expect(out).toContain("“My mind went blank”");
    // The scene as it went and the one ahead, from the answers.
    expect(out).toContain("/img/scenes/meeting-neg.webp");
    expect(out).toContain("/img/scenes/call-man-pos.webp");
    expect(html(MOMENT, {}, "")).toContain("This is the plan for the moments that matter.");
  });

  it("The Gap: shows the score, the target and the weeks", () => {
    const out = html(GAP, { ...RUN, share: 10, interrupt: "stopped" });
    expect(out).toContain("Your plan to close the gap.");
    expect(out).toContain("heard today");
    expect(out).toContain("/img/scenes/meeting-pos.webp");
    expect(out).toContain("Week 4");
    expect(out).toContain("Presence");
  });

  it.each([MOMENT, GAP])("$id: the plans show twice, in weeks, with the renewal terms", (def) => {
    const out = html(def, RUN);
    expect(count(out, 'role="radiogroup"')).toBe(2);
    expect(count(out, "12 weeks")).toBeGreaterThanOrEqual(2);
    expect(out).not.toMatch(/months?|free trial|-day trial/i);
    expect(out).toContain("renews at");
    expect(out).toContain("Most popular");
    expect(out).toContain(PW2.moneyBack.title);
  });

  it.each([MOMENT, GAP])("$id: draft reviews stay off unless demo tools are on", (def) => {
    expect(html(def, RUN, "", false)).not.toContain(PW2.reviews[0].who);
    const demo = html(def, RUN, "", true);
    expect(demo).toContain(PW2.reviews[0].who);
    expect(demo).toContain(PW2.draftNote);
  });

  it.each([MOMENT, GAP])("$id: no emoji, no invented ratings or user counts", (def) => {
    const out = html(def, RUN, "Tim", true);
    expect(out).not.toMatch(/\p{Emoji_Presentation}/u);
    expect(out).not.toMatch(
      /★|out of 5|\d[\d,.]*\s*(k|m|million|thousand)?\+?\s*(users|people|downloads)/i,
    );
  });
});
