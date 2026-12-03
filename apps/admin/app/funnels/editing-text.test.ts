import { describe, expect, it } from "vitest";
import { editingText } from "./editing-text";

const other = (name: string) => ({ name, isYou: false });
const you = { name: "Me", isYou: true };

describe("editingText", () => {
  it("is null when nobody is editing", () => {
    expect(editingText([])).toBeNull();
  });

  it("names one other admin", () => {
    expect(editingText([other("Tim")])).toBe("Tim is editing");
  });

  it("names two other admins", () => {
    expect(editingText([other("Tim"), other("Ana")])).toBe("Tim and Ana are editing");
  });

  it("names the first and counts the rest from three on", () => {
    expect(editingText([other("Tim"), other("Ana"), other("Bo")])).toBe(
      "Tim and 2 others are editing",
    );
    expect(editingText([other("Tim"), other("Ana"), other("Bo"), other("Cy")])).toBe(
      "Tim and 3 others are editing",
    );
  });

  it("says another tab when only you have it open", () => {
    expect(editingText([you])).toBe("You're editing this in another tab");
    // Several of your tabs are still just you.
    expect(editingText([you, { ...you }])).toBe("You're editing this in another tab");
  });

  it("puts you last after the others", () => {
    expect(editingText([other("Tim"), you])).toBe("Tim and you are editing");
    expect(editingText([you, other("Tim"), other("Ana")])).toBe("Tim, Ana and you are editing");
    expect(editingText([other("Tim"), you, other("Ana"), other("Bo")])).toBe(
      "Tim, 2 others and you are editing",
    );
  });
});
