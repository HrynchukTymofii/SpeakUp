import { existsSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { ARENA_SCENE, NEXT_SCENE, WHERE_SCENE, sceneAhead, scenes } from "./art.ts";
import { optsOf } from "./engine.ts";
import { GAP } from "./gap/flow.ts";
import { MOMENT } from "./moment/flow.ts";
import type { Art, FunnelDef, InfoStep, Step } from "./types.ts";

const IMG = join(__dirname, "../../../public/img");
const PUBLIC = join(__dirname, "../../../public");
const scene = (name: string) => existsSync(join(IMG, "scenes", `${name}.webp`));
const object = (name: string) => existsSync(join(IMG, "objects", `${name}.webp`));

/** Every answer a step's copy might read, so each picture a step can ask for gets checked. */
const RUNS = [
  {},
  { where: "meeting", count: 6, arena: "work" },
  { where: "english", count: 20, arena: "dating" },
  { where: "friends", count: 0, arena: "study" },
];

function artOf(step: Step): Art[] {
  if (step.kind === "single" && step.art) return [step.art];
  if (step.kind !== "info" || !step.art) return [];
  return RUNS.map((a) => step.art!({ a, name: "" })).filter((x): x is Art => !!x);
}

describe("v3 pictures", () => {
  it("every scene an answer maps to is a real file", () => {
    for (const pair of [...Object.values(WHERE_SCENE), ...Object.values(ARENA_SCENE)]) {
      expect(scene(pair.neg), pair.neg).toBe(true);
      expect(scene(pair.pos), pair.pos).toBe(true);
    }
    for (const name of Object.values(NEXT_SCENE)) expect(scene(name), name).toBe(true);
  });

  it("the before / after pair follows the answers, with a fallback when a question was skipped", () => {
    expect(scenes({ where: "interview" })).toEqual({ neg: "call-man-neg", pos: "call-man-pos" });
    expect(scenes({ arena: "dating" }).neg).toBe("coffee-neg");
    expect(scenes({})).toEqual({ neg: "meeting-neg", pos: "meeting-pos" });
    // The moment ahead wins over the place it went wrong.
    expect(sceneAhead({ where: "meeting", next: "date" })).toBe("coffee-pos");
    expect(sceneAhead({ where: "english", next: "none" })).toBe("phone-woman-pos");
  });

  it.each([MOMENT, GAP])("$id: every picture a screen asks for exists", (def: FunnelDef) => {
    for (const step of def.steps) {
      for (const art of artOf(step)) {
        if (art.kind === "scene") expect(scene(art.name), `${step.id} ${art.name}`).toBe(true);
        if (art.kind === "object") expect(object(art.name), `${step.id} ${art.name}`).toBe(true);
        if (art.kind === "video") expect(existsSync(join(PUBLIC, art.src)), art.src).toBe(true);
      }
    }
  });

  it.each([MOMENT, GAP])("$id: every picture card has its picture", (def: FunnelDef) => {
    const cards = def.steps.filter((s) => s.kind === "single" && s.look === "cards");
    expect(cards.length).toBeGreaterThanOrEqual(1);
    for (const step of cards) {
      if (step.kind !== "single") continue;
      for (const o of optsOf(step, {})) {
        expect(o.pic, `${step.id} ${o.v}`).toBeTruthy();
        expect(object(o.pic!), `${step.id} ${o.pic}`).toBe(true);
      }
    }
  });

  it.each([MOMENT, GAP])("$id: no two reflections share a tone and a shape", (def: FunnelDef) => {
    const infos = def.steps.filter((s): s is InfoStep => s.kind === "info");
    const shape = (s: InfoStep) => {
      const art = s.art?.({ a: RUNS[1], name: "" })?.kind;
      return [s.tone, art, s.linesAs, s.readings && "readings", s.sequence && "sequence"]
        .filter(Boolean)
        .join("+");
    };
    const shapes = infos.map(shape);
    expect(new Set(shapes).size, shapes.join(" | ")).toBe(infos.length);
    // And every reflection shows something: a picture, the readings or a timeline.
    for (const s of infos) expect(shape(s), s.id).toMatch(/\+/);
  });
});
