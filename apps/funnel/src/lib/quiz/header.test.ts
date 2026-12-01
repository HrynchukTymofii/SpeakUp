import { describe, expect, it } from "vitest";
import { ORDER } from "../../content/quiz.ts";
import { showsLogo } from "./logic.ts";

describe("quiz header", () => {
  it("shows the logo on the first screen only", () => {
    expect(showsLogo("Q1")).toBe(true);
    for (const id of ORDER.slice(1)) expect(showsLogo(id)).toBe(false);
  });
});
