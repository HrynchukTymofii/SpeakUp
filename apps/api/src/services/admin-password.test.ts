import { describe, expect, it } from "vitest";
import {
  hashAdminPassword,
  parseAdminPasswordHash,
  verifyAdminPassword,
} from "./admin-password.js";

describe("admin password hash", () => {
  it("verifies the password it hashed and rejects any other", async () => {
    const hash = parseAdminPasswordHash(await hashAdminPassword("correct horse battery"));
    await expect(verifyAdminPassword("correct horse battery", hash)).resolves.toBe(true);
    await expect(verifyAdminPassword("correct horse batterY", hash)).resolves.toBe(false);
    await expect(verifyAdminPassword("", hash)).resolves.toBe(false);
  });

  it("writes scrypt$N$r$p$salt$key with a 16-byte salt and a 32-byte key", async () => {
    const text = await hashAdminPassword("pw");
    const [scheme, n, r, p, salt, key] = text.split("$");
    expect([scheme, n, r, p]).toEqual(["scrypt", String(2 ** 15), "8", "1"]);
    expect(Buffer.from(salt ?? "", "base64")).toHaveLength(16);
    expect(Buffer.from(key ?? "", "base64")).toHaveLength(32);
    // A fresh salt every time.
    expect(await hashAdminPassword("pw")).not.toBe(text);
  });

  it("a stored key of another length never matches, and doesn't throw", async () => {
    const real = (await hashAdminPassword("pw")).split("$");
    const shortKey = Buffer.from(real[5] ?? "", "base64").subarray(0, 16);
    const hash = parseAdminPasswordHash(
      [...real.slice(0, 5), shortKey.toString("base64")].join("$"),
    );
    await expect(verifyAdminPassword("pw", hash)).resolves.toBe(false);
  });

  it("refuses malformed hashes and costs above the caps", () => {
    const salt = Buffer.alloc(16, 1).toString("base64");
    const key = Buffer.alloc(32, 2).toString("base64");
    const ok = `scrypt$32768$8$1$${salt}$${key}`;
    expect(parseAdminPasswordHash(ok).N).toBe(32768);
    for (const bad of [
      "",
      "plain-password",
      `bcrypt$32768$8$1$${salt}$${key}`,
      `scrypt$32768$8$1$${salt}`,
      `scrypt$30000$8$1$${salt}$${key}`, // N not a power of two
      `scrypt$${2 ** 18}$8$1$${salt}$${key}`, // N over 2^17
      `scrypt$32768$17$1$${salt}$${key}`, // r over 16
      `scrypt$32768$8$5$${salt}$${key}`, // p over 4
      `scrypt$32768$8$1$${Buffer.alloc(4).toString("base64")}$${key}`, // salt too short
      `scrypt$32768$8$1$${salt}$not*base64`,
    ]) {
      expect(() => parseAdminPasswordHash(bad), bad).toThrow();
    }
  });
});
