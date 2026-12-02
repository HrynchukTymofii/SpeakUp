import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { testAdminPasswordHash } from "../testing/fakes.js";
import { ADMIN_SESSION_TTL_MS, createAdminSessionTokens } from "./admin-session.js";

const SECRET = "a-test-admin-session-secret-of-32+";
const tokens = createAdminSessionTokens({
  secret: SECRET,
  passwordHash: testAdminPasswordHash("pw-one"),
});
const NOW = new Date("2026-12-01T12:00:00.000Z");

const b64url = (value: string | Buffer) => Buffer.from(value).toString("base64url");

/** A token with any payload, signed with `secret`: what an attacker who knew the key could make. */
function forge(payload: unknown, secret = SECRET) {
  const body = b64url(JSON.stringify(payload));
  return `${body}.${createHmac("sha256", secret).update(body).digest("base64url")}`;
}

describe("admin session tokens", () => {
  it("signs a 24 h token for an email and verifies it", () => {
    const { token, expiresAt } = tokens.sign("owner@example.com", NOW);
    expect(expiresAt.getTime() - NOW.getTime()).toBe(ADMIN_SESSION_TTL_MS);
    expect(ADMIN_SESSION_TTL_MS).toBe(24 * 60 * 60 * 1000);
    expect(tokens.verify(token, NOW)).toEqual({ email: "owner@example.com", expiresAt });
    // The email isn't readable as plain text in the header (base64url JSON), but it's not secret:
    // what matters is that the token can't be changed.
    expect(token).not.toContain("owner@example.com");
  });

  it("refuses an expired token", () => {
    const { token, expiresAt } = tokens.sign("owner@example.com", NOW);
    expect(tokens.verify(token, new Date(expiresAt.getTime() - 1))).not.toBeNull();
    expect(tokens.verify(token, expiresAt)).toBeNull();
  });

  it("refuses a tampered token, one signed with another secret, and garbage, without throwing", () => {
    const { token } = tokens.sign("owner@example.com", NOW);
    const [body, sig] = token.split(".");
    const other = forge(
      { ...JSON.parse(Buffer.from(body ?? "", "base64url").toString()) },
      "x".repeat(40),
    );
    const swapped = `${b64url(
      JSON.stringify({
        ...JSON.parse(Buffer.from(body ?? "", "base64url").toString()),
        sub: "attacker@example.com",
      }),
    )}.${sig}`;
    for (const bad of [
      other,
      swapped,
      `${body}.`,
      `.${sig}`,
      "",
      "a.b.c",
      "Admin x",
      `${token}x`,
    ]) {
      expect(tokens.verify(bad, NOW), bad).toBeNull();
    }
  });

  it("a password change ends every session signed before it", () => {
    const { token } = tokens.sign("owner@example.com", NOW);
    const afterChange = createAdminSessionTokens({
      secret: SECRET,
      passwordHash: testAdminPasswordHash("pw-two"),
    });
    expect(afterChange.verify(token, NOW)).toBeNull();
  });

  it("refuses well-signed payloads of the wrong shape (audience, version, lifetime)", () => {
    const { token } = tokens.sign("owner@example.com", NOW);
    const good = JSON.parse(Buffer.from(token.split(".")[0] ?? "", "base64url").toString());
    const iat = Math.floor(NOW.getTime() / 1000);
    for (const payload of [
      { ...good, aud: "something-else" },
      { ...good, v: 2 },
      { ...good, sub: "not-an-email" },
      { ...good, exp: iat + 48 * 3600 }, // longer than 24 h
      { ...good, extra: true },
    ]) {
      expect(tokens.verify(forge(payload), NOW), JSON.stringify(payload)).toBeNull();
    }
    expect(tokens.verify(forge(good), NOW)).not.toBeNull();
  });
});
