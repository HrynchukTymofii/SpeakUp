import { Writable } from "node:stream";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as adminPassword from "../services/admin-password.js";
import { createAdminSessionTokens } from "../services/admin-session.js";
import {
  adminHeaders,
  adminLoginEnv,
  buildTestServer,
  FakeRateLimiter,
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

const login = (body: Record<string, unknown>) => ({
  method: "POST" as const,
  url: "/v1/admin/session",
  payload: body,
});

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

  it("the 6th try for one email in 15 minutes is refused (429) without running scrypt", async () => {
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
  });

  it("at most 50 tries in 15 minutes across all emails", async () => {
    const app = await buildTestServer({ env });
    for (let i = 0; i < 50; i++) {
      await app.inject(login({ email: `guess${i}@example.com`, password: "x" }));
    }
    verifySpy.mockClear();
    const res = await app.inject(login({ email: EMAIL, password: TEST_ADMIN_PASSWORD }));
    expect(res.statusCode).toBe(429);
    expect(verifySpy).not.toHaveBeenCalled();
  });

  it("503 when the admin login isn't configured", async () => {
    const app = await buildTestServer();
    const res = await app.inject(login({ email: EMAIL, password: TEST_ADMIN_PASSWORD }));
    expect(res.statusCode).toBe(503);
    expect(res.json().error.code).toBe("NOT_CONFIGURED");
  });

  it("never writes the password, the token or the email to the logs", async () => {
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
    for (const secret of [TEST_ADMIN_PASSWORD, "a-wrong-secret-guess", token, EMAIL]) {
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
