import { EXPERIMENTS, type ExperimentId, type Variants } from "@/funnel/quiz/config/funnel";

/**
 * Sticky experiment assignment.
 *  1. ?v=price:b,default_plan:w4 in the URL forces variants (QA links, or one ad per variant).
 *  2. Otherwise a variant already stored for this visitor is kept.
 *  3. Otherwise the visitor id is hashed into the weights (same visitor → same variant on every device load).
 * Unknown experiments or variants in the URL are ignored.
 */

function hash(s: string): number {
  // FNV-1a, 32 bit: tiny, stable, well spread for bucketing.
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0) / 0xffffffff;
}

function pick(id: ExperimentId, visitor: string): string {
  const entries = Object.entries(EXPERIMENTS[id].variants as Record<string, number>);
  const total = entries.reduce((s, [, w]) => s + w, 0);
  if (total <= 0) return entries[0]![0];
  let r = hash(`${id}:${visitor}`) * total;
  for (const [v, w] of entries) {
    if ((r -= w) < 0) return v;
  }
  return entries[entries.length - 1]![0];
}

export function parseForced(search: string): Variants {
  const out: Variants = {};
  const raw = new URLSearchParams(search).get("v");
  if (!raw) return out;
  for (const part of raw.split(",")) {
    const [k, v] = part.split(":").map((x) => x.trim());
    if (
      k &&
      k in EXPERIMENTS &&
      v &&
      v in (EXPERIMENTS[k as ExperimentId].variants as Record<string, number>)
    )
      out[k as ExperimentId] = v;
  }
  return out;
}

export function assignVariants(current: Variants, visitor: string, search: string): Variants {
  const forced = parseForced(search);
  const out: Variants = {};
  for (const id of Object.keys(EXPERIMENTS) as ExperimentId[]) {
    const keep = current[id];
    const valid = keep && keep in (EXPERIMENTS[id].variants as Record<string, number>);
    out[id] = forced[id] ?? (valid ? keep : pick(id, visitor));
  }
  return out;
}
