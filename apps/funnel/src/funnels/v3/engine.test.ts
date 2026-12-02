import { describe, expect, it } from "vitest";
import { actFill, answerKeys, firstId, nextId, optsOf, resolve, stepOf, visible } from "./engine";
import { GAP } from "./gap/flow";
import { MOMENT } from "./moment/flow";
import type { Answers, FunnelDef, SingleStep } from "./types";

const single = (id: string, extra: Partial<SingleStep> = {}): SingleStep =>
  ({
    id,
    act: 1,
    kind: "single",
    key: id,
    title: id,
    opts: [{ v: "a", t: "A" }],
    ...extra,
  }) as SingleStep;

const DEF: FunnelDef = {
  id: "v3-moment",
  acts: ["One", "Two"],
  steps: [
    single("q1"),
    single("q2", { showIf: (a: Answers) => a.q1 === "a" }),
    single("q3", { act: 2 }),
    single("q4", { act: 2 }),
  ],
};

describe("v3 engine", () => {
  it("walks the steps in order and skips hidden ones", () => {
    expect(firstId(DEF)).toBe("q1");
    expect(nextId(DEF, "q1", { q1: "a" })).toBe("q2");
    expect(nextId(DEF, "q1", { q1: "b" })).toBe("q3");
    expect(nextId(DEF, "q4", {})).toBeNull();
    expect(visible(DEF, { q1: "b" }).map((s) => s.id)).toEqual(["q1", "q3", "q4"]);
  });

  it("fills each act's part of the rail by the screens passed in it", () => {
    expect(actFill(DEF, "q1", { q1: "a" })).toEqual([0, 0]);
    expect(actFill(DEF, "q2", { q1: "a" })).toEqual([0.5, 0]);
    expect(actFill(DEF, "q3", { q1: "a" })).toEqual([1, 0]);
    expect(actFill(DEF, "q4", { q1: "a" })).toEqual([1, 0.5]);
  });

  it("resolves copy that depends on the answers", () => {
    expect(resolve("plain", { a: {}, name: "" })).toBe("plain");
    expect(resolve((c) => `Hi ${c.name}`, { a: {}, name: "Tim" })).toBe("Hi Tim");
    expect(
      optsOf(single("x", { opts: (a: Answers) => [{ v: String(a.k), t: "K" }] }), { k: "z" }),
    ).toEqual([{ v: "z", t: "K" }]);
  });

  it("throws on an unknown step, so a typo can't render a blank screen", () => {
    expect(() => stepOf(DEF, "nope")).toThrow();
  });
});

/** Every real flow: structure the screens rely on. */
describe.each([MOMENT, GAP])("flow $id", (def) => {
  it("has unique step ids and answer keys", () => {
    const ids = def.steps.map((s) => s.id);
    expect(new Set(ids).size).toBe(ids.length);
    const keys = def.steps.flatMap(answerKeys);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it("opens on a one-tap question and ends loader → email → result → paywall", () => {
    const first = def.steps[0];
    expect(first.kind).toBe("single");
    expect(first.kind === "single" && first.look).toBe("hero");
    expect(def.steps.slice(-4).map((s) => s.kind)).toEqual([
      "loader",
      "email",
      "result",
      "paywall",
    ]);
  });

  it("names every act it uses, and acts only go up", () => {
    let last = 1;
    for (const s of def.steps) {
      expect(s.act, s.id).toBeGreaterThanOrEqual(last);
      expect(def.acts[s.act - 1], s.id).toBeTruthy();
      last = s.act;
    }
  });

  it("a showIf only reads answers asked earlier", () => {
    const asked = new Set<string>();
    for (const s of def.steps) {
      if (s.showIf) {
        const read = new Set<string>();
        s.showIf(new Proxy({}, { get: (_, k) => (read.add(String(k)), undefined) }) as Answers);
        for (const k of read) expect(asked.has(k), `${s.id} reads ${k}`).toBe(true);
      }
      answerKeys(s).forEach((k) => asked.add(k));
    }
  });

  it("renders all its copy with no answers at all (a skipped question never breaks a later screen)", () => {
    const c = { a: {}, name: "" };
    for (const s of def.steps) {
      for (const [k, v] of Object.entries(s as unknown as Record<string, unknown>)) {
        if (typeof v !== "function" || k === "showIf") continue;
        const arg = k === "read" || k === "note" ? 3 : k === "opts" ? c.a : c;
        const out = (v as (x: unknown) => unknown)(arg);
        expect(JSON.stringify(out) ?? "", `${s.id}.${k}`).not.toMatch(/undefined|NaN/);
      }
    }
  });

  it("uses no emoji", () => {
    const text = JSON.stringify(def.steps, (_, v) => (typeof v === "function" ? String(v) : v));
    expect(text).not.toMatch(/\p{Extended_Pictographic}/u);
  });

  it("never rises twice without a cool-down: every peak is followed by a calmer screen", () => {
    const peak = (s: (typeof def.steps)[number]) => s.kind === "info" && !!s.peak;
    expect(def.steps.filter(peak).length).toBeGreaterThanOrEqual(1);
    def.steps.forEach((s, i) => {
      if (peak(s)) expect(peak(def.steps[i + 1]), s.id).toBe(false);
    });
  });

  it("a peak is always a full-colour screen", () => {
    for (const s of def.steps)
      if (s.kind === "info" && s.peak) expect(s.tone, s.id).not.toBe("light");
  });
});
