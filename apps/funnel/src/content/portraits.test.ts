import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// Portraits are served with a 30-day cache (next.config.ts) and get replaced under the same
// names, so every reference must carry a ?v= version or returning visitors keep the old file.
const SRC = join(__dirname, "..");
const files = (dir: string): string[] =>
  readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    if (statSync(p).isDirectory()) return files(p);
    return /\.tsx?$/.test(f) && !f.endsWith(".test.ts") ? [p] : [];
  });

describe("portrait URLs", () => {
  it("are all versioned so a replaced photo busts the browser cache", () => {
    const bare = files(SRC).flatMap((p) =>
      [...readFileSync(p, "utf8").matchAll(/\/img\/people\/[\w-]+\.webp(?!\?v=)/g)].map(
        (m) => `${p}: ${m[0]}`,
      ),
    );
    expect(bare).toEqual([]);
  });
});
