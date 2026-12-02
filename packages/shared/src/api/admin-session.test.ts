import { describe, expect, it } from "vitest";
import {
  AdminLoginBodySchema,
  AdminLoginResponseSchema,
  AdminSessionResponseSchema,
} from "./admin-session.js";

describe("AdminLoginBodySchema", () => {
  it("trims and lowercases the email so the allowlist check is exact", () => {
    expect(AdminLoginBodySchema.parse({ email: "  Owner@Example.COM ", password: "pw" })).toEqual({
      email: "owner@example.com",
      password: "pw",
    });
  });

  it("refuses unknown fields", () => {
    expect(
      AdminLoginBodySchema.safeParse({ email: "a@b.co", password: "pw", admin: true }).success,
    ).toBe(false);
  });

  it("refuses a password over 200 characters and an empty one", () => {
    expect(
      AdminLoginBodySchema.safeParse({ email: "a@b.co", password: "x".repeat(201) }).success,
    ).toBe(false);
    expect(
      AdminLoginBodySchema.safeParse({ email: "a@b.co", password: "x".repeat(200) }).success,
    ).toBe(true);
    expect(AdminLoginBodySchema.safeParse({ email: "a@b.co", password: "" }).success).toBe(false);
  });

  it("refuses something that is not an email", () => {
    expect(AdminLoginBodySchema.safeParse({ email: "not-an-email", password: "pw" }).success).toBe(
      false,
    );
  });
});

describe("admin session responses", () => {
  const expiresAt = "2026-12-03T10:00:00.000Z";

  it("login response carries the token, email and expiry", () => {
    expect(AdminLoginResponseSchema.parse({ token: "t", email: "a@b.co", expiresAt })).toEqual({
      token: "t",
      email: "a@b.co",
      expiresAt,
    });
  });

  it("session response has no token", () => {
    expect(AdminSessionResponseSchema.parse({ email: "a@b.co", expiresAt, token: "t" })).toEqual({
      email: "a@b.co",
      expiresAt,
    });
  });
});
