/** v3 path logic: which steps show, what comes next, how full the progress rail is. Pure, tested. */
import type { Answers, Ctx, FunnelDef, Opt, SingleStep, Step, Text } from "./types.ts";

export const visible = (def: FunnelDef, a: Answers): Step[] =>
  def.steps.filter((s) => !s.showIf || s.showIf(a));

export const firstId = (def: FunnelDef): string => def.steps[0].id;

export function stepOf(def: FunnelDef, id: string): Step {
  const s = def.steps.find((x) => x.id === id);
  if (!s) throw new Error(`v3: no step "${id}" in ${def.id}`);
  return s;
}

/** The next step that shows; null at the end. */
export function nextId(def: FunnelDef, cur: string, a: Answers): string | null {
  const from = def.steps.findIndex((s) => s.id === cur);
  return def.steps.slice(from + 1).find((s) => !s.showIf || s.showIf(a))?.id ?? null;
}

/** Per act, the share (0–1) of its visible screens already passed. */
export function actFill(def: FunnelDef, cur: string, a: Answers): number[] {
  const steps = visible(def, a);
  const at = steps.findIndex((s) => s.id === cur);
  return def.acts.map((_, i) => {
    const inAct = steps.filter((s) => s.act === i + 1);
    if (!inAct.length) return at >= 0 && steps[at].act > i + 1 ? 1 : 0;
    const passed = inAct.filter((s) => steps.indexOf(s) < at).length;
    return passed / inAct.length;
  });
}

export const resolve = (t: Text, c: Ctx): string => (typeof t === "function" ? t(c) : t);

export const optsOf = (s: SingleStep, a: Answers): Opt[] =>
  typeof s.opts === "function" ? s.opts(a) : s.opts;

/** The answer keys a step writes. */
export function answerKeys(s: Step): string[] {
  if (s.kind === "rapid") return s.items.map((i) => i.key);
  return "key" in s ? [s.key] : [];
}

/* ---------- Reading answers ---------- */

export const str = (a: Answers, k: string): string => {
  const v = a[k];
  return typeof v === "string" ? v : "";
};
export const list = (a: Answers, k: string): string[] => {
  const v = a[k];
  return Array.isArray(v) ? v : [];
};
export const num = (a: Answers, k: string, fallback: number): number => {
  const v = a[k];
  return typeof v === "number" ? v : fallback;
};

/** "calm", "calm and clear", "calm, clear and warm". */
export function joinAnd(words: string[]): string {
  if (words.length < 2) return words[0] ?? "";
  return `${words.slice(0, -1).join(", ")} and ${words[words.length - 1]}`;
}

export const cap = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);
export const lower = (s: string): string => s.charAt(0).toLowerCase() + s.slice(1);
