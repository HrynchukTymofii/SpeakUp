import { describe, expect, it } from "vitest";
import { parseServerEnv } from "./env";

const SECRET = "s".repeat(32);

describe("parseServerEnv", () => {
  it("takes the API's URL without a trailing slash", () => {
    expect(
      parseServerEnv({ API_URL: "https://api.example.com/", ADMIN_APP_SECRET: SECRET }).API_URL,
    ).toBe("https://api.example.com");
  });

  it("refuses a missing or non-http API_URL", () => {
    expect(() => parseServerEnv({ ADMIN_APP_SECRET: SECRET })).toThrow(/API_URL/);
    for (const API_URL of ["localhost:4000", "ftp://api.example.com"]) {
      expect(() => parseServerEnv({ API_URL, ADMIN_APP_SECRET: SECRET })).toThrow(/API_URL/);
    }
  });

  it("refuses an API_URL with a path, query or credentials", () => {
    for (const API_URL of ["https://api.example.com/v1", "https://u:p@api.example.com"]) {
      expect(() => parseServerEnv({ API_URL, ADMIN_APP_SECRET: SECRET })).toThrow(/API_URL/);
    }
  });

  it("in production, needs https for the API (the admin token travels in every call)", () => {
    const prod = (API_URL: string) =>
      parseServerEnv({ API_URL, ADMIN_APP_SECRET: SECRET, NODE_ENV: "production" });
    expect(() => prod("http://api.example.com")).toThrow(/API_URL/);
    expect(prod("https://api.example.com").API_URL).toBe("https://api.example.com");
    // A local production build (next start) against a local API is fine.
    for (const local of ["http://localhost:4000", "http://127.0.0.1:4000", "http://[::1]:4000"]) {
      expect(prod(local).API_URL).toBe(local);
    }
    // Development allows plain http anywhere (e.g. an API on another machine in the LAN).
    expect(
      parseServerEnv({ API_URL: "http://192.168.1.5:4000", ADMIN_APP_SECRET: SECRET }).API_URL,
    ).toBe("http://192.168.1.5:4000");
  });

  it("needs the API's ADMIN_APP_SECRET, 32+ characters", () => {
    expect(() => parseServerEnv({ API_URL: "http://localhost:4000" })).toThrow(/ADMIN_APP_SECRET/);
    expect(() =>
      parseServerEnv({ API_URL: "http://localhost:4000", ADMIN_APP_SECRET: "s".repeat(31) }),
    ).toThrow(/ADMIN_APP_SECRET/);
    expect(
      parseServerEnv({ API_URL: "http://localhost:4000", ADMIN_APP_SECRET: SECRET })
        .ADMIN_APP_SECRET,
    ).toBe(SECRET);
  });
});
