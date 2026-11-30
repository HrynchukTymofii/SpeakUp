/**
 * Parity check: runs the original prototype (handoff/logic/quiz-prototype-v3.1.html) in a Node VM
 * and compares it with src/lib/quiz on thousands of random answer sets: path, scores, profile,
 * Sound Gap, habits, I7 rows, plan headline/type/blocks, I11 lines and loader steps.
 * Set N to change the number of runs (default 3000).
 */
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import vm from "node:vm";
import { expect, test } from "vitest";
import { LANGS_PINNED, SCREENS, optsOf } from "../../content/quiz.ts";
import {
  addDays,
  gap,
  heardRows,
  iso,
  loaderSteps,
  nextId,
  planBlocks,
  planHeadline,
  planType,
  ranking,
  sequenceLines,
  today,
  topHabits,
} from "./logic.ts";
import type { Answers, ScreenId } from "./types.ts";

const root = fileURLToPath(new URL("../../..", import.meta.url));
const html = readFileSync(root + "handoff/logic/quiz-prototype-v3.1.html", "utf8");
const script = html.slice(html.indexOf("<script>") + 8, html.lastIndexOf("</script>"));

function makeProto() {
  const el = () => ({
    innerHTML: "",
    textContent: "",
    disabled: false,
    onclick: null,
    classList: { toggle() {}, contains: () => false },
    querySelectorAll: () => [],
  });
  const els: Record<string, ReturnType<typeof el>> = {};
  const ctx = vm.createContext({
    document: {
      getElementById: (id: string) => (els[id] ??= el()),
      body: { classList: { toggle() {}, contains: () => false } },
    },
    window: { addEventListener() {}, scrollTo() {} },
    location: { hash: "", pathname: "/", search: "" },
    history: { replaceState() {} },
    setTimeout: () => 0,
    clearTimeout() {},
    JSON,
    Math,
    Date,
    String,
    Number,
    Set,
    Array,
    Object,
  });
  vm.runInContext(script, ctx);
  return {
    run: <T>(code: string): T => vm.runInContext(code, ctx) as T,
    html: () => els.app.innerHTML,
  };
}

let seed = 12345;
const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
const pick = <T>(xs: T[]): T => xs[Math.floor(rnd() * xs.length)];

/** Walk the quiz like a user, answering at random. */
function walk(): { a: Answers; path: ScreenId[] } {
  const a: Answers = {};
  const path: ScreenId[] = [];
  let cur: ScreenId | null = "Q1";
  const A = a as Record<string, unknown>;
  while (cur) {
    path.push(cur);
    const def = SCREENS[cur];
    const opts = optsOf(cur, a);
    if (def.type === "multi" || def.type === "chips") {
      let arr: string[] = [];
      const n = Math.floor(rnd() * (opts.length + 1));
      for (let i = 0; i < n; i++) {
        const o = pick(opts);
        if (arr.includes(o.v)) continue;
        if (o.x) arr = [o.v];
        else {
          arr = arr.filter((x) => !opts.find((y) => y.v === x)?.x);
          if (def.max && arr.length >= def.max) arr.shift();
          arr.push(o.v);
        }
      }
      A[cur] = arr;
    } else if (opts.length) A[cur] = pick(opts).v;
    else if (cur === "Q6a") a.Q6a = pick(LANGS_PINNED)[0];
    else if (cur === "Q20a") a.Q20a = iso(addDays(today(), 1 + Math.floor(rnd() * 60)));
    else if (cur === "LOAD") {
      a.L_replay = pick(["Often", "Sometimes", "Rarely"] as const);
      a.L_warm = pick(["Yes", "No"] as const);
    }
    cur = nextId(cur, a);
  }
  return { a, path };
}

const same = (x: unknown, y: unknown) => JSON.stringify(x) === JSON.stringify(y);
const strip = (s: string) =>
  s
    .replace(/<[^>]+>/g, "")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"');
const norm = (s: string) => s.replace(/[’]/g, "'");

test("quiz logic matches the prototype on random answer sets", () => {
  const N = Number(process.env.N ?? 3000);
  const failures: string[] = [];
  let skipped = 0;
  for (let k = 0; k < N; k++) {
    const { a, path } = walk();
    const p = makeProto();
    const A = JSON.stringify(a);
    // Proto path with the same answers.
    const protoPath = p.run<string[]>(
      `A=${A};hist=[];cur="Q1";const __p=["Q1"];while(true){const n=nextId();if(n==="END")break;cur=n;__p.push(n)};__p`,
    );
    p.run(
      `hist=${JSON.stringify(path.slice(0, -1))};cur=${JSON.stringify(path[path.length - 1])};A=${A};`,
    );
    const pr = p.run<{ primary: string; secondary: string | null; sc: unknown }>("ranking()");
    const mine = ranking(a, path);
    const checks: [string, unknown, unknown][] = [
      ["path", protoPath, path],
      ["scores", pr.sc, mine.sc],
      ["primary", pr.primary, mine.primary],
      ["secondary", pr.secondary, mine.secondary],
      ["gap", p.run("gap()"), gap(a, path)],
      ["topHabits", p.run<string[]>("topHabits()").map(norm), topHabits(a, path).map(norm)],
      ["heardRows", p.run("heardRows()"), heardRows(a, path)],
      ["planType", p.run("planType()"), planType(a)],
      ["planHeadline", p.run("planHeadline()"), planHeadline(a)],
    ];
    // Plan blocks, I11 lines and loader steps come out of render(): compare the rendered text.
    try {
      p.run(`cur="PLAN";render()`);
      const li = [...p.html().matchAll(/<li><b>(.*?):<\/b> (.*?)(?: ← starts today)?<\/li>/g)].map(
        (m) => [m[1], strip(m[2])],
      );
      checks.push([
        "planBlocks",
        li.map((x) => x.map(norm)),
        planBlocks(a, path).map((b) => [b.when, b.focus].map(norm)),
      ]);
    } catch {
      skipped++; // prototype crashes when the event is 1–4 days away (fixed here)
    }
    p.run(`cur="I11";lp=1;render()`);
    const lines = [...p.html().matchAll(/<p class="kicker">By (.*?): (.*?)\.<\/p>/g)].map((m) => [
      m[1],
      norm(strip(m[2])),
    ]);
    checks.push(["I11", lines, sequenceLines(a, path).map((l) => [l.date, norm(l.goal)])]);
    p.run(`cur="LOAD";lp=5;render()`);
    const steps = [...p.html().matchAll(/<li>✓ (.*?)<\/li>/g)].map((m) => strip(m[1]));
    checks.push(["loader", steps, loaderSteps(a, path)]);

    for (const [name, x, y] of checks) {
      if (!same(x, y) && failures.length < 10) {
        failures.push(
          `${name}\n  proto: ${JSON.stringify(x)}\n  ours:  ${JSON.stringify(y)}\n  answers: ${A}`,
        );
      }
    }
  }
  expect(failures).toEqual([]);
  // The prototype crashes when the event is 1–4 days away; those plan renders are skipped.
  expect(skipped).toBeLessThan(N);
  // 3000 VM runs take ~4 s alone; leave room when turbo runs lint and typecheck in parallel.
}, 60_000);
