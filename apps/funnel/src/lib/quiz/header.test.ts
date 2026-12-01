import { describe, expect, it } from "vitest";
import { ORDER } from "../../content/quiz.ts";
import { showsWordmark } from "./logic.ts";

describe("quiz header", () => {
  it("shows the wordmark on the first screen only", () => {
    expect(showsWordmark("Q1")).toBe(true);
    for (const id of ORDER.slice(1)) expect(showsWordmark(id)).toBe(false);
  });
});
