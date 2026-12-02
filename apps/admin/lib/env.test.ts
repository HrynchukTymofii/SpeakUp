import { describe, expect, it } from "vitest";
import { parseServerEnv } from "./env";

describe("parseServerEnv", () => {
  it("takes the API's URL without a trailing slash", () => {
    expect(parseServerEnv({ API_URL: "https://api.example.com/" }).API_URL).toBe(
      "https://api.example.com",
    );
  });

  it("refuses a missing or non-http API_URL", () => {
    expect(() => parseServerEnv({})).toThrow(/API_URL/);
    expect(() => parseServerEnv({ API_URL: "localhost:4000" })).toThrow(/API_URL/);
    expect(() => parseServerEnv({ API_URL: "ftp://api.example.com" })).toThrow(/API_URL/);
  });

  it("refuses an API_URL with a path, query or credentials", () => {
    expect(() => parseServerEnv({ API_URL: "https://api.example.com/v1" })).toThrow(/API_URL/);
    expect(() => parseServerEnv({ API_URL: "https://u:p@api.example.com" })).toThrow(/API_URL/);
  });
});
