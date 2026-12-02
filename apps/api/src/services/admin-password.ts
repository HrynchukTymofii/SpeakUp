import { randomBytes, scrypt, timingSafeEqual, type ScryptOptions } from "node:crypto";

/**
 * The admin app's shared password, stored only as an scrypt hash (ADMIN_PASSWORD_HASH):
 * `scrypt$<N>$<r>$<p>$<saltB64>$<keyB64>`. The cost travels with the hash, so it can be raised
 * later without a code change; the caps stop a bad value from making every login burn
 * hundreds of MB and seconds of CPU.
 */
export interface AdminPasswordHash {
  N: number;
  r: number;
  p: number;
  salt: Buffer;
  key: Buffer;
}

const MAX_N = 2 ** 17;
const MAX_R = 16;
const MAX_P = 4;
const SALT_BYTES = 16;
const KEY_BYTES = 32;
// New hashes: OWASP's scrypt minimum is N=2^17,r=8; 2^15 keeps a login under ~100 ms on a
// small ECS task. Online guessing is stopped by the login rate limits, not by cost alone.
const DEFAULT_COST = { N: 2 ** 15, r: 8, p: 1 };

const BASE64 = /^[A-Za-z0-9+/]+={0,2}$/;

function decodeBase64(value: string, what: string, minBytes: number): Buffer {
  if (!BASE64.test(value)) throw new Error(`${what} is not base64`);
  const bytes = Buffer.from(value, "base64");
  if (bytes.length < minBytes || bytes.length > 64) {
    throw new Error(`${what} must be ${minBytes}–64 bytes`);
  }
  return bytes;
}

function costParam(value: string | undefined, name: string, min: number, max: number): number {
  const n = /^\d{1,7}$/.test(value ?? "") ? Number(value) : NaN;
  if (!(n >= min && n <= max)) throw new Error(`${name} must be ${min}–${max}`);
  return n;
}

/** Parses (and caps) a stored hash. Throws with a readable reason; never echoes the hash. */
export function parseAdminPasswordHash(text: string): AdminPasswordHash {
  const parts = text.split("$");
  if (parts.length !== 6 || parts[0] !== "scrypt") {
    throw new Error(
      "must look like scrypt$N$r$p$salt$key (pnpm --filter @speakup/api admin:hash-password)",
    );
  }
  const N = costParam(parts[1], "N", 2, MAX_N);
  if ((N & (N - 1)) !== 0) throw new Error("N must be a power of two");
  return {
    N,
    r: costParam(parts[2], "r", 1, MAX_R),
    p: costParam(parts[3], "p", 1, MAX_P),
    salt: decodeBase64(parts[4] ?? "", "salt", SALT_BYTES),
    key: decodeBase64(parts[5] ?? "", "key", 16),
  };
}

function deriveKey(password: string, salt: Buffer, cost: ScryptOptions & { N: number; r: number }) {
  return new Promise<Buffer>((resolve, reject) => {
    // Node's default maxmem (32 MiB) is just under what N=2^15,r=8 needs (128·N·r plus a little).
    const maxmem = 256 * cost.N * cost.r;
    scrypt(password, salt, KEY_BYTES, { ...cost, maxmem }, (err, key) =>
      err ? reject(err) : resolve(key),
    );
  });
}

/** A new hash for ADMIN_PASSWORD_HASH, with a fresh random salt. */
export async function hashAdminPassword(password: string): Promise<string> {
  const salt = randomBytes(SALT_BYTES);
  const key = await deriveKey(password, salt, DEFAULT_COST);
  const { N, r, p } = DEFAULT_COST;
  return ["scrypt", N, r, p, salt.toString("base64"), key.toString("base64")].join("$");
}

/**
 * True if `password` matches. Async scrypt keeps the event loop free; the comparison is
 * constant-time. A stored key of another length simply doesn't match.
 */
export async function verifyAdminPassword(
  password: string,
  hash: AdminPasswordHash,
): Promise<boolean> {
  const key = await deriveKey(password, hash.salt, { N: hash.N, r: hash.r, p: hash.p });
  return key.length === hash.key.length && timingSafeEqual(key, hash.key);
}
