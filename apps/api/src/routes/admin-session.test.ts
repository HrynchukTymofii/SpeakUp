import { createHash } from "node:crypto";
import { Writable } from "node:stream";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as adminPassword from "../services/admin-password.js";
import { createAdminSessionTokens } from "../services/admin-session.js";
import {
  adminHeaders,
  adminLoginEnv,
  buildTestServer,
  FakeRateLimiter,
  TEST_ADMIN_APP_SECRET,
  TEST_ADMIN_PASSWORD,
  testAdminPasswordHash,
} from "../testing/fakes.js";

// Counts scrypt runs, so the tests can see that a rate-limited login never reaches it.
vi.mock("../services/admin-password.js", async (importOriginal) => {
  const real = await importOriginal<typeof adminPassword>();
  return { ...real, verifyAdminPassword: vi.fn(real.verifyAdminPassword) };
});
const verifySpy = vi.mocked(adminPassword.verifyAdminPassword);

const EMAIL = "owner@example.com";
const env = adminLoginEnv([EMAIL, "ops@example.com"]);

const ADMIN_IP = "203.0.113.7";

/** A sign-in as the admin app's server sends it: with the app secret and the visitor's IP. */
const login = (
  body: Record<string, unknown>,
  opts: { ip?: string | null; secret?: string | null } = {},
) => {
  const ip = opts.ip === undefined ? ADMIN_IP : opts.ip;
  const secret = opts.secret === undefined ? TEST_ADMIN_APP_SECRET : opts.secret;
  return {
    method: "POST" as const,
    url: "/v1/admin/session",
    payload: body,
    headers: {
      ...(secret !== null && { "x-admin-app-secret": secret }),
      ...(ip !== null && { "x-admin-client-ip": ip }),
    },
  };
};

const sha256 = (value: string) => createHash("sha256").update(value).digest("hex");

beforeEach(() => {
  verifySpy.mockClear();
});

describe("POST /v1/admin/session", () => {
  it("signs an allowed email in with the shared password: a 24 h token, never cached", async () => {
    const app = await buildTestServer({ env });
    const before = Date.now();
    const res = await app.inject(
      login({ email: "  Owner@Example.com ", password: TEST_ADMIN_PASSWORD }),
    );
    expect(res.statusCode).toBe(200);
    expect(res.headers["cache-control"]).toBe("no-store");
    const body = res.json();
    expect(body.email).toBe(EMAIL);
    const lifetime = Date.parse(body.expiresAt) - before;
    expect(lifetime).toBeGreaterThan(24 * 3600_000 - 60_000);
    expect(lifetime).toBeLessThanOrEqual(24 * 3600_000 + 1000);

    // The token opens the admin routes and says who is signed in.
    const headers = { authorization: `Admin ${body.token}` };
    const session = await app.inject({ method: "GET", url: "/v1/admin/session", headers });
    expect(session.statusCode).toBe(200);
    expect(session.json()).toEqual({ email: EMAIL, expiresAt: body.expiresAt });
    expect(
      (await app.inject({ method: "GET", url: "/v1/admin/funnels", headers })).statusCode,
    ).toBe(200);
  });

  it("answers an unknown email and a wrong password the same way, and runs scrypt for both", async () => {
    const app = await buildTestServer({ env });
    const unknown = await app.inject(
      login({ email: "who@example.com", password: TEST_ADMIN_PASSWORD }),
    );
    const wrong = await app.inject(login({ email: EMAIL, password: "not-the-password" }));
    for (const res of [unknown, wrong]) {
      expect(res.statusCode).toBe(401);
      expect(res.json().error).toMatchObject({
        code: "UNAUTHENTICATED",
        message: "Wrong email or password",
      });
    }
    expect(verifySpy).toHaveBeenCalledTimes(2);
  });

  it("refuses extra fields and an over-long password before any work (400)", async () => {
    const app = await buildTestServer({ env });
    for (const body of [
      { email: EMAIL, password: TEST_ADMIN_PASSWORD, admin: true },
      { email: EMAIL, password: "x".repeat(201) },
      { email: "not-an-email", password: "x" },
    ]) {
      expect((await app.inject(login(body))).statusCode).toBe(400);
    }
    expect(verifySpy).not.toHaveBeenCalled();
  });

  it("the 6th try for one email from one IP is refused (429) without scrypt, for that IP only", async () => {
    const rateLimiter = new FakeRateLimiter();
    const app = await buildTestServer({ env, rateLimiter });
    for (let i = 0; i < 5; i++) {
      expect((await app.inject(login({ email: EMAIL, password: `wrong-${i}` }))).statusCode).toBe(
        401,
      );
    }
    verifySpy.mockClear();
    const sixth = await app.inject(login({ email: EMAIL, password: TEST_ADMIN_PASSWORD }));
    expect(sixth.statusCode).toBe(429);
    expect(sixth.json().error.code).toBe("RATE_LIMITED");
    expect(verifySpy).not.toHaveBeenCalled();
    // The counter key is a hash: the email itself isn't stored in Redis.
    expect([...rateLimiter.counts.keys()].join(" ")).not.toContain(EMAIL);
    // Another admin can still sign in.
    const other = await app.inject(
      login({ email: "ops@example.com", password: TEST_ADMIN_PASSWORD }),
    );
    expect(other.statusCode).toBe(200);
    // And so can the owner, from another IP: one IP can't lock an email for everyone.
    const owner = await app.inject(
      login({ email: EMAIL, password: TEST_ADMIN_PASSWORD }, { ip: "198.51.100.200" }),
    );
    expect(owner.statusCode).toBe(200);
  });

  it("30 tries for one email across IPs lock that email everywhere", async () => {
    const app = await buildTestServer({ env });
    for (let i = 0; i < 6; i++) {
      for (let j = 0; j < 5; j++) {
        const res = await app.inject(
          login({ email: EMAIL, password: "x" }, { ip: `198.51.100.${i}` }),
        );
        expect(res.statusCode).toBe(401);
      }
    }
    verifySpy.mockClear();
    const res = await app.inject(
      login({ email: EMAIL, password: TEST_ADMIN_PASSWORD }, { ip: "198.51.100.99" }),
    );
    expect(res.statusCode).toBe(429);
    expect(verifySpy).not.toHaveBeenCalled();
  });

  it("caps one IP at 10 tries, without counting its blocked tries against the emails it names", async () => {
    const rateLimiter = new FakeRateLimiter();
    const app = await buildTestServer({ env, rateLimiter });
    const attacker = "192.0.2.66";
    for (let i = 0; i < 10; i++) {
      const res = await app.inject(
        login({ email: `guess${i}@example.com`, password: "x" }, { ip: attacker }),
      );
      expect(res.statusCode).toBe(401);
    }
    verifySpy.mockClear();
    for (let i = 0; i < 20; i++) {
      const res = await app.inject(login({ email: EMAIL, password: "x" }, { ip: attacker }));
      expect(res.statusCode).toBe(429);
    }
    expect(verifySpy).not.toHaveBeenCalled();
    // Blocked at the IP: the owner's own counter never moved, and the IP is stored hashed.
    expect(rateLimiter.counts.has(`admin-login:email:${sha256(EMAIL)}`)).toBe(false);
    expect([...rateLimiter.counts.keys()].join(" ")).not.toContain(attacker);
    // The owner, from another IP, signs in.
    const owner = await app.inject(login({ email: EMAIL, password: TEST_ADMIN_PASSWORD }));
    expect(owner.statusCode).toBe(200);
  });

  it("sign-ins without a usable client IP share one bucket", async () => {
    const rateLimiter = new FakeRateLimiter();
    const app = await buildTestServer({ env, rateLimiter });
    await app.inject(login({ email: "a@example.com", password: "x" }, { ip: null }));
    await app.inject(login({ email: "b@example.com", password: "x" }, { ip: "not an ip" }));
    expect(rateLimiter.counts.get("admin-login:ip:unknown")).toBe(2);
  });

  it("at most 200 tries in 15 minutes overall, as a backstop", async () => {
    const app = await buildTestServer({ env });
    for (let i = 0; i < 200; i++) {
      const ip = `198.51.100.${Math.floor(i / 10)}`;
      await app.inject(login({ email: `guess${i}@example.com`, password: "x" }, { ip }));
    }
    verifySpy.mockClear();
    const res = await app.inject(login({ email: EMAIL, password: TEST_ADMIN_PASSWORD }));
    expect(res.statusCode).toBe(429);
    expect(verifySpy).not.toHaveBeenCalled();
  });

  it("without the admin app's secret: 401 before any counter or scrypt, so outsiders can't lock admins out", async () => {
    const rateLimiter = new FakeRateLimiter();
    const hits = vi.spyOn(rateLimiter, "hit");
    const app = await buildTestServer({ env, rateLimiter });
    const reference = await app.inject(login({ email: EMAIL, password: "wrong" }));
    hits.mockClear();
    verifySpy.mockClear();
    for (let i = 0; i < 300; i++) {
      const secret = i % 2 === 0 ? null : `${TEST_ADMIN_APP_SECRET.slice(0, -1)}x`;
      const res = await app.inject(login({ email: EMAIL, password: "x" }, { secret }));
      expect(res.statusCode).toBe(401);
      // The same answer as a wrong password: the secret's existence isn't advertised.
      expect(res.json().error.message).toBe(reference.json().error.message);
    }
    // Even an invalid body is refused for the secret first.
    expect((await app.inject(login({ nonsense: true }, { secret: null }))).statusCode).toBe(401);
    expect(hits).not.toHaveBeenCalled();
    expect(verifySpy).not.toHaveBeenCalled();
    const owner = await app.inject(login({ email: EMAIL, password: TEST_ADMIN_PASSWORD }));
    expect(owner.statusCode).toBe(200);
  });

  it("503 when the admin login isn't configured", async () => {
    const app = await buildTestServer();
    const res = await app.inject(login({ email: EMAIL, password: TEST_ADMIN_PASSWORD }));
    expect(res.statusCode).toBe(503);
    expect(res.json().error.code).toBe("NOT_CONFIGURED");
  });

  it("never writes the password, the token, the email, the app secret or the IP to the logs", async () => {
    const lines: string[] = [];
    const logStream = new Writable({
      write(chunk, _enc, done) {
        lines.push(String(chunk));
        done();
      },
    });
    const app = await buildTestServer({ env, logStream });
    const ok = await app.inject(login({ email: EMAIL, password: TEST_ADMIN_PASSWORD }));
    await app.inject(login({ email: EMAIL, password: "a-wrong-secret-guess" }));
    const token = ok.json().token as string;
    await app.inject({
      method: "GET",
      url: "/v1/admin/session",
      headers: { authorization: `Admin ${token}` },
    });
    const text = lines.join("");
    expect(text).toContain("/v1/admin/session");
    for (const secret of [
      TEST_ADMIN_PASSWORD,
      "a-wrong-secret-guess",
      token,
      EMAIL,
      TEST_ADMIN_APP_SECRET,
      "198.51.100.42",
    ]) {
      expect(text).not.toContain(secret);
    }
  });
});

describe("admin token on the admin routes", () => {
  const funnels = (headers: Record<string, string>) => ({
    method: "GET" as const,
    url: "/v1/admin/funnels",
    headers,
  });

  it("stops working once the email is taken off ADMIN_EMAILS (checked on every request)", async () => {
    const headers = adminHeaders("ops@example.com", env);
    const before = await buildTestServer({ env });
    expect((await before.inject(funnels(headers))).statusCode).toBe(200);
    const after = await buildTestServer({ env: { ...env, ADMIN_EMAILS: [EMAIL] } });
    expect((await after.inject(funnels(headers))).statusCode).toBe(401);
  });

  it("401 for an expired, tampered or foreign token", async () => {
    const app = await buildTestServer({ env });
    const tokens = createAdminSessionTokens({
      secret: env.ADMIN_SESSION_SECRET,
      passwordHash: env.ADMIN_PASSWORD_HASH,
    });
    const expired = tokens.sign(EMAIL, new Date(Date.now() - 25 * 3600_000)).token;
    const good = tokens.sign(EMAIL).token;
    const tampered = `${good.slice(0, 10)}${good[10] === "A" ? "B" : "A"}${good.slice(11)}`;
    const foreign = createAdminSessionTokens({
      secret: "another-secret-also-at-least-32-chars",
      passwordHash: env.ADMIN_PASSWORD_HASH,
    }).sign(EMAIL).token;
    for (const token of [expired, tampered, foreign, "", "garbage"]) {
      const res = await app.inject(funnels({ authorization: `Admin ${token}` }));
      expect(res.statusCode, token).toBe(401);
    }
  });

  it("a token from before a password change no longer works", async () => {
    const headers = adminHeaders(EMAIL, env);
    const app = await buildTestServer({
      env: { ...env, ADMIN_PASSWORD_HASH: testAdminPasswordHash("a-new-shared-password") },
    });
    expect((await app.inject(funnels(headers))).statusCode).toBe(401);
  });

  it("401 for an admin token when the admin login isn't configured", async () => {
    const app = await buildTestServer({ env: { ADMIN_CLERK_USER_IDS: ["user_admin"] } });
    expect((await app.inject(funnels(adminHeaders(EMAIL, env)))).statusCode).toBe(401);
  });

  it("Clerk admins still get in alongside, and GET /admin/session has nothing for them", async () => {
    const app = await buildTestServer({ env: { ...env, ADMIN_CLERK_USER_IDS: ["user_admin"] } });
    const clerk = { authorization: "Bearer valid:user_admin" };
    expect((await app.inject(funnels(clerk))).statusCode).toBe(200);
    expect((await app.inject(funnels({ authorization: "Bearer valid:user_x" }))).statusCode).toBe(
      403,
    );
    expect(
      (await app.inject({ method: "GET", url: "/v1/admin/session", headers: clerk })).statusCode,
    ).toBe(404);
  });
});
