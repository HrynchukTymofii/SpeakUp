import { readFileSync } from "node:fs";
import { join } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it } from "vitest";
import { SCREEN, SCREENS } from "../content";
import { V2_EMOJI } from "../emoji";
import { bindV1Store, getV1 } from "../state";
import type { ScreenId } from "../types";
import { MultiQ, SingleQ, YesNoQ } from "./Questions";
import { MicroQuestionBody } from "./Special";
import v from "./v1.module.css";

const render = (cur: ScreenId) => {
  const st = { ...getV1(), cur, answers: { gender: "man" as const } };
  const kind = SCREEN[cur].kind;
  const Q = kind === "multi" ? MultiQ : kind === "yesno" ? YesNoQ : SingleQ;
  return renderToStaticMarkup(<Q st={st} next={() => {}} />);
};

const count = (html: string, cls: string) =>
  (html.match(new RegExp(`class="[^"]*\\b${cls}\\b`, "g")) ?? []).length;

describe("v2 option emojis (owner: emojis instead of the object pictures and icons)", () => {
  afterEach(() => bindV1Store("v1"));

  it("cover every option of the screens they're set for", () => {
    for (const [id, map] of Object.entries(V2_EMOJI)) {
      const d = SCREEN[id as ScreenId];
      const values = [...d.opts!.map((o) => o.v), ...(id === "situation" ? ["dating"] : [])];
      expect(Object.keys(map!).sort(), id).toEqual(values.sort());
    }
  });

  it("swap the personality pictures for emojis too, in plain rows (owner, 2026-12-02: 'for now')", () => {
    expect(Object.keys(V2_EMOJI.personality ?? {})).toEqual(["extrovert", "introvert", "both"]);
    bindV1Store("v2");
    const out = render("personality");
    for (const o of SCREEN.personality.opts!) expect(out).not.toContain(o.art!);
    expect(count(out, v.emoji)).toBe(3);
    // No big picture rows: the emoji sits in the normal row like on every other question.
    expect(out).not.toContain(v.artRow);
    expect(out).not.toContain(v.artList);
  });

  it("v1 keeps the personality pictures", () => {
    const out = render("personality");
    for (const o of SCREEN.personality.opts!) expect(out).toContain(`src="${o.art}"`);
    expect(count(out, v.emoji)).toBe(0);
  });

  const withEmoji = SCREENS.filter((s) => V2_EMOJI[s.id]).map((s) => s.id);

  it("replace every picture on an option row (objects and the personality art)", () => {
    const withPictures = SCREENS.filter(
      (s) => s.kind !== "yesno" && s.opts?.some((o) => o.img || o.art),
    );
    expect(withPictures.map((s) => s.id).sort()).toEqual(Object.keys(V2_EMOJI).sort());
  });

  it.each(withEmoji)("v2 %s shows an emoji per option and no picture", (id) => {
    bindV1Store("v2");
    const out = render(id);
    const n = SCREEN[id].opts!.length + (id === "situation" ? 1 : 0);
    expect(count(out, v.emoji)).toBe(n);
    expect(out).not.toContain("/img/objects/");
    expect(out).not.toContain("/img/options/");
    for (const e of Object.values(V2_EMOJI[id]!)) expect(out).toContain(e);
  });

  it.each(withEmoji)("v1 %s keeps its pictures", (id) => {
    const out = render(id);
    expect(count(out, v.emoji)).toBe(0);
    expect(out).toMatch(/\/img\/(objects|options)\//);
  });

  const yesNo = SCREENS.filter((s) => s.kind === "yesno").map((s) => s.id);
  const agree = yesNo.filter((id) => id.startsWith("agree_"));
  const plainYesNo = yesNo.filter((id) => !id.startsWith("agree_"));

  it.each(plainYesNo)(
    "v2 %s keeps the check / cross / dash icons (owner: no emojis on yes / no)",
    (id) => {
      bindV1Store("v2");
      const out = render(id);
      expect(count(out, v.emoji)).toBe(0);
      expect(count(out, v.ynIcon)).toBe(SCREEN[id].opts!.length);
    },
  );

  it.each(agree)(
    "v2 %s: 👎 / 👍 on the 'somewhat' answers, cross / check icons on the 'strongly' ones (owner)",
    (id) => {
      bindV1Store("v2");
      const out = render(id);
      expect(count(out, v.emoji)).toBe(2);
      expect(count(out, v.ynIcon)).toBe(2);
      expect(out.indexOf("👎")).toBeGreaterThan(out.indexOf("Strongly disagree"));
      expect(out.indexOf("👍")).toBeGreaterThan(out.indexOf("Somewhat disagree"));
      expect(out.indexOf("👍")).toBeLessThan(out.indexOf("Strongly agree"));
    },
  );

  it.each(agree)("v1 %s keeps all four icons", (id) => {
    const out = render(id);
    expect(count(out, v.emoji)).toBe(0);
    expect(count(out, v.ynIcon)).toBe(4);
  });
});

describe("v2 loader quick question", () => {
  afterEach(() => bindV1Store("v1"));
  const sheet = () =>
    renderToStaticMarkup(<MicroQuestionBody q="Q?" options={["Yes", "No"]} onPick={() => {}} />);

  it("keeps the check / cross icons on Yes / No, like v2's yes / no screens", () => {
    bindV1Store("v2");
    const out = sheet();
    expect(count(out, v.emoji)).toBe(0);
    expect(count(out, v.ynIcon)).toBe(2);
  });
});

describe("v2 agree scale alignment", () => {
  it("sizes the emoji like the 24px icons on the same screen, so every label starts at the same x", () => {
    const css = readFileSync(join(__dirname, "v1.module.css"), "utf8").split("\r\n").join("\n");
    const at = css.indexOf("\n.yesNoBtn .emoji {");
    expect(at).toBeGreaterThanOrEqual(0);
    const rule = css.slice(at, css.indexOf("}", at));
    expect(rule).toMatch(/width: 24px/);
    expect(rule).toMatch(/height: 24px/);
  });
});
