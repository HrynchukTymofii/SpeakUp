import { describe, expect, it } from "vitest";
import { EMAIL_DOMAINS, emailSuggestions, fixEmailTypo } from "./email";

describe("emailSuggestions", () => {
  it("is empty before anything is typed", () => {
    expect(emailSuggestions("")).toEqual([]);
    expect(emailSuggestions("   ")).toEqual([]);
  });

  it("offers every domain from the first character, in order", () => {
    expect(emailSuggestions("t")).toEqual(EMAIL_DOMAINS.map((d) => `t@${d}`));
    expect(emailSuggestions("tim.2004")[0]).toBe("tim.2004@gmail.com");
  });

  it("filters by what follows the @", () => {
    expect(emailSuggestions("tim@")).toEqual(EMAIL_DOMAINS.map((d) => `tim@${d}`));
    expect(emailSuggestions("tim@g")).toEqual(["tim@gmail.com"]);
    expect(emailSuggestions("tim@i")).toEqual(["tim@icloud.com"]);
    expect(emailSuggestions("tim@HO")).toEqual(["tim@hotmail.com"]);
  });

  it("hides when the domain matches none, or is already complete", () => {
    expect(emailSuggestions("tim@company.io")).toEqual([]);
    expect(emailSuggestions("tim@gmail.com")).toEqual([]);
  });

  it("hides with no local part or a second @", () => {
    expect(emailSuggestions("@gm")).toEqual([]);
    expect(emailSuggestions("a@b@c")).toEqual([]);
  });

  it("trims spaces", () => {
    expect(emailSuggestions(" tim ")[0]).toBe("tim@gmail.com");
  });
});

describe("fixEmailTypo", () => {
  it("fixes common domain typos", () => {
    expect(fixEmailTypo("tim@gmial.com")).toBe("tim@gmail.com");
    expect(fixEmailTypo("tim@hotmial.com")).toBe("tim@hotmail.com");
  });

  it("leaves good and unknown domains alone", () => {
    expect(fixEmailTypo("tim@gmail.com")).toBe("tim@gmail.com");
    expect(fixEmailTypo("tim@company.io")).toBe("tim@company.io");
    expect(fixEmailTypo("not-an-email")).toBe("not-an-email");
  });
});
