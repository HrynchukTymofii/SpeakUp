import { existsSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { LEADERS } from "./content";

const PUBLIC = join(__dirname, "../../../public");

describe("leaders grid", () => {
  it("shows the nine people the owner supplied photos for", () => {
    expect(LEADERS.map((l) => l.v)).toEqual([
      "jobs",
      "obama",
      "brown",
      "hart",
      "rowling",
      "mcconaughey",
      "robbins",
      "williams",
      "nadella",
    ]);
  });

  it("gives every leader but Nadella a versioned photo that exists in public/", () => {
    // Nadella shows initials until the owner supplies his photo (the file given was someone else).
    expect(LEADERS.filter((l) => !l.img).map((l) => l.v)).toEqual(["nadella"]);
    for (const l of LEADERS.filter((x) => x.img)) {
      expect(l.img, l.v).toMatch(/^\/img\/leaders\/[a-z]+\.webp\?v=\d+$/);
      expect(existsSync(join(PUBLIC, l.img!.split("?")[0])), l.img).toBe(true);
    }
  });
});
