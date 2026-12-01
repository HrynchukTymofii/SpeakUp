import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Shared keyframes (f-rise, f-pop, …) live in globals.css. CSS modules rename every animation name they mention
 * (f-rise → ui-module__x__f-rise), which then matches no @keyframes, so the animation silently doesn't run.
 * Modules must reach them through a custom property instead: `animation: var(--f-rise) …`.
 */
const SRC = join(__dirname, "..");
const read = (p: string) => readFileSync(p, "utf8").split("\r\n").join("\n");
const globals = read(join(__dirname, "globals.css"));
const GLOBAL_KEYFRAMES = [...globals.matchAll(/@keyframes ([\w-]+)/g)].map((m) => m[1]);

const modules = (dir: string): string[] =>
  readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    if (statSync(p).isDirectory()) return modules(p);
    return f.endsWith(".module.css") ? [p] : [];
  });

describe("global keyframes used from CSS modules", () => {
  it("are referenced through var(--name), never by bare name (it would be renamed and break)", () => {
    const bare = modules(SRC).flatMap((p) => {
      const css = read(p);
      // Keyframes a module defines itself are fine to use by name.
      const local = new Set([...css.matchAll(/@keyframes ([\w-]+)/g)].map((m) => m[1]));
      return [...css.matchAll(/animation(?:-name)?:([^;]*);/g)].flatMap((m) =>
        GLOBAL_KEYFRAMES.filter(
          (k) => !local.has(k) && new RegExp(`(^|[\\s,])${k}([\\s,]|$)`).test(m[1]),
        ).map((k) => `${p.slice(SRC.length)}: ${k}`),
      );
    });
    expect(bare).toEqual([]);
  });

  it("each have a --name variable in globals.css that points at the keyframes", () => {
    for (const k of GLOBAL_KEYFRAMES) expect(globals, k).toContain(`--${k}: ${k};`);
  });
});
