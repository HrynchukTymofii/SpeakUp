import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { COPY, SCREEN } from "../content";
import { nextId } from "../logic";
import { getV1 } from "../state";
import type { ScreenId } from "../types";
import { YesNoQ } from "./Questions";
import { Honest } from "./Reflections";
import v from "./v1.module.css";

const off = { voiceCheck: false };
const STATEMENTS = ["agree_arguments", "agree_career", "agree_achieve"] as const;

describe("agree / disagree statements about speaking (owner, 2026-12-02)", () => {
  it("replace the own-voice screen: quote 3 → three statements → thanks → group talk", () => {
    expect(Object.keys(SCREEN)).not.toContain("own_voice");
    const path: ScreenId[] = ["q_fillers", ...STATEMENTS, "honest", "group"];
    for (let i = 0; i < path.length - 1; i++) expect(nextId(path[i], {}, off)).toBe(path[i + 1]);
  });

  it("are about speaking well, not charisma", () => {
    expect(STATEMENTS.map((id) => SCREEN[id].title)).toEqual([
      "I often lose arguments to people who speak more confidently than me.",
      "People who speak well seem to climb the career ladder faster.",
      "If I spoke better, I would achieve more in life.",
    ]);
    for (const id of STATEMENTS) expect(SCREEN[id].title).not.toMatch(/charism/i);
  });

  it.each(STATEMENTS)(
    "%s asks with four answers, from strongly disagree to strongly agree",
    (id) => {
      const d = SCREEN[id];
      expect(d).toMatchObject({ kind: "yesno", plain: true, key: id, section: 2 });
      expect(d.sub).toBe("Do you agree with the statement above?");
      expect(d.opts!.map((o) => o.t)).toEqual([
        "Strongly disagree",
        "Somewhat disagree",
        "Somewhat agree",
        "Strongly agree",
      ]);
    },
  );

  it("draws a line icon per answer: cross, thumb down, thumb up, check (no emoji)", () => {
    const out = renderToStaticMarkup(
      <YesNoQ st={{ ...getV1(), cur: "agree_career" }} next={() => {}} />,
    );
    expect([...out.matchAll(/data-icon="(\w+)"/g)].map((m) => m[1])).toEqual([
      "close",
      "thumbDown",
      "thumbUp",
      "check",
    ]);
    expect(out).toContain("Do you agree with the statement above?");
    expect(out).not.toContain("Is this you?");
  });
});

describe("thanks for being honest (navy reflection)", () => {
  it("is a navy screen with the thanks and a Continue", () => {
    const out = renderToStaticMarkup(<Honest st={{ ...getV1(), cur: "honest" }} next={() => {}} />);
    expect(out).toContain(v.dark);
    expect(out).toContain(COPY.honest.title);
    expect(COPY.honest.title).toBe("Thanks for being honest!");
    expect(out).toContain(`>${COPY.continue}<`);
  });
});
