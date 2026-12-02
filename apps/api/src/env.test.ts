import { describe, expect, it } from "vitest";
import {
  DEV_ADMIN_APP_SECRET,
  DEV_ADMIN_SESSION_SECRET,
  parseEnv,
  TURNSTILE_TEST_SECRET,
} from "./env.js";

const valid = {
  DATABASE_URL: "postgresql://u:p@localhost:5433/db",
  REDIS_URL: "redis://localhost:6379",
  CORS_ORIGINS: "http://localhost:3000, https://speakup.example",
  CLERK_SECRET_KEY: "sk_test_abc",
  S3_BUCKET: "speakup-recordings",
};

describe("parseEnv", () => {
  it("parses valid env and applies defaults", () => {
    const env = parseEnv(valid);
    expect(env.NODE_ENV).toBe("development");
    expect(env.API_PORT).toBe(4000);
    expect(env.CORS_ORIGINS).toEqual(["http://localhost:3000", "https://speakup.example"]);
    expect(env.FREE_DAILY_ANALYSES).toBe(3);
    expect(env.PRO_DAILY_ANALYSES).toBe(50);
    expect(env.AWS_REGION).toBe("us-east-1");
    expect(env.S3_ENDPOINT).toBeUndefined();
  });

  it("funnel: dev defaults work locally, but production must set real secrets", () => {
    const dev = parseEnv(valid);
    expect(dev.TURNSTILE_SECRET_KEY).toBe(TURNSTILE_TEST_SECRET);
    expect(dev.FUNNEL_IP_DAILY_LIMIT).toBe(3);

    expect(() => parseEnv({ ...valid, NODE_ENV: "production" })).toThrow(/TURNSTILE_SECRET_KEY/);
    expect(() =>
      parseEnv({ ...valid, NODE_ENV: "production", TURNSTILE_SECRET_KEY: "0x4AAA-real" }),
    ).toThrow(/IP_HASH_SECRET/);
    expect(
      parseEnv({
        ...valid,
        NODE_ENV: "production",
        TURNSTILE_SECRET_KEY: "0x4AAA-real",
        IP_HASH_SECRET: "a-long-random-production-secret",
        PADDLE_API_KEY: "pdl_live_apikey",
        PADDLE_WEBHOOK_SECRET: "pdl_ntfset_secret",
        PADDLE_PRICE_ID_PRO_MONTHLY: "pri_123",
      }).NODE_ENV,
    ).toBe("production");
  });

  it("billing is optional in dev but required in production", () => {
    expect(parseEnv(valid).PADDLE_API_KEY).toBeUndefined();
    expect(parseEnv(valid).PADDLE_ENV).toBe("sandbox");
    expect(() =>
      parseEnv({
        ...valid,
        NODE_ENV: "production",
        TURNSTILE_SECRET_KEY: "0x4AAA-real",
        IP_HASH_SECRET: "a-long-random-production-secret",
      }),
    ).toThrow(/STRIPE_SECRET_KEY/);
  });

  it("Stripe alone is enough billing for production; return links go to the web app", () => {
    const prod = {
      ...valid,
      NODE_ENV: "production",
      TURNSTILE_SECRET_KEY: "0x4AAA-real",
      IP_HASH_SECRET: "a-long-random-production-secret",
    };
    const env = parseEnv({
      ...prod,
      STRIPE_SECRET_KEY: "sk_live_x",
      STRIPE_WEBHOOK_SECRET: "whsec_x",
      WEB_APP_URL: "https://app.example.com",
    });
    expect(env.STRIPE_SECRET_KEY).toBe("sk_live_x");
    expect(env.WEB_APP_URL).toBe("https://app.example.com");
    // Without it, the first CORS origin (the web app) is used.
    expect(parseEnv(valid).WEB_APP_URL).toBe("http://localhost:3000");
    expect(() => parseEnv({ ...valid, STRIPE_SECRET_KEY: "pk_live_x" })).toThrow(
      /STRIPE_SECRET_KEY/,
    );
  });

  it("treats an empty S3_ENDPOINT (`S3_ENDPOINT=` in .env) as unset = real AWS", () => {
    expect(parseEnv({ ...valid, S3_ENDPOINT: "" }).S3_ENDPOINT).toBeUndefined();
    expect(parseEnv({ ...valid, S3_ENDPOINT: "http://localhost:4566" }).S3_ENDPOINT).toBe(
      "http://localhost:4566",
    );
  });

  it("ADMIN_CLERK_USER_IDS: unset or empty = no admins; a list of Clerk user ids otherwise", () => {
    expect(parseEnv(valid).ADMIN_CLERK_USER_IDS).toEqual([]);
    expect(parseEnv({ ...valid, ADMIN_CLERK_USER_IDS: "" }).ADMIN_CLERK_USER_IDS).toEqual([]);
    expect(
      parseEnv({ ...valid, ADMIN_CLERK_USER_IDS: " user_2abc , user_2def," }).ADMIN_CLERK_USER_IDS,
    ).toEqual(["user_2abc", "user_2def"]);
    // An email or a typo would silently lock everyone out: fail at boot instead.
    expect(() => parseEnv({ ...valid, ADMIN_CLERK_USER_IDS: "owner@example.com" })).toThrow(
      /ADMIN_CLERK_USER_IDS/,
    );
  });

  describe("admin login (ADMIN_EMAILS, ADMIN_PASSWORD_HASH, ADMIN_SESSION_SECRET, ADMIN_APP_SECRET)", () => {
    const salt = Buffer.alloc(16, 1).toString("base64");
    const key = Buffer.alloc(32, 2).toString("base64");
    const admin = {
      ADMIN_EMAILS: " Owner@Example.com , ops@example.com,owner@example.com,",
      ADMIN_PASSWORD_HASH: `scrypt$32768$8$1$${salt}$${key}`,
      ADMIN_SESSION_SECRET: "s".repeat(32),
      ADMIN_APP_SECRET: "a".repeat(32),
    };

    it("is off when none is set", () => {
      const env = parseEnv({ ...valid, ADMIN_EMAILS: "", ADMIN_PASSWORD_HASH: "" });
      expect(env.ADMIN_EMAILS).toEqual([]);
      expect(env.ADMIN_PASSWORD_HASH).toBeUndefined();
      expect(env.ADMIN_SESSION_SECRET).toBeUndefined();
      expect(env.ADMIN_APP_SECRET).toBeUndefined();
    });

    it("parses all four: emails lowercased and deduplicated, the hash parsed at boot", () => {
      const env = parseEnv({ ...valid, ...admin });
      expect(env.ADMIN_EMAILS).toEqual(["owner@example.com", "ops@example.com"]);
      expect(env.ADMIN_PASSWORD_HASH).toMatchObject({ N: 32768, r: 8, p: 1 });
      expect(env.ADMIN_SESSION_SECRET).toBe("s".repeat(32));
      expect(env.ADMIN_APP_SECRET).toBe("a".repeat(32));
    });

    it("needs all four or none", () => {
      expect(() => parseEnv({ ...valid, ADMIN_EMAILS: admin.ADMIN_EMAILS })).toThrow(
        /ADMIN_PASSWORD_HASH[\s\S]*ADMIN_SESSION_SECRET[\s\S]*ADMIN_APP_SECRET/,
      );
      const { ADMIN_APP_SECRET: _app, ...withoutAppSecret } = admin;
      expect(() => parseEnv({ ...valid, ...withoutAppSecret })).toThrow(/ADMIN_APP_SECRET/);
      const { ADMIN_EMAILS: _emails, ...withoutEmails } = admin;
      expect(() => parseEnv({ ...valid, ...withoutEmails })).toThrow(/ADMIN_EMAILS/);
    });

    it("refuses a non-email, a malformed or too costly hash, and a short secret", () => {
      expect(() => parseEnv({ ...valid, ...admin, ADMIN_EMAILS: "owner" })).toThrow(/ADMIN_EMAILS/);
      expect(() => parseEnv({ ...valid, ...admin, ADMIN_PASSWORD_HASH: "plain-password" })).toThrow(
        /ADMIN_PASSWORD_HASH/,
      );
      expect(() =>
        parseEnv({
          ...valid,
          ...admin,
          ADMIN_PASSWORD_HASH: `scrypt$${2 ** 20}$8$1$${salt}$${key}`,
        }),
      ).toThrow(/ADMIN_PASSWORD_HASH/);
      expect(() => parseEnv({ ...valid, ...admin, ADMIN_SESSION_SECRET: "s".repeat(31) })).toThrow(
        /ADMIN_SESSION_SECRET/,
      );
      expect(() => parseEnv({ ...valid, ...admin, ADMIN_APP_SECRET: "a".repeat(31) })).toThrow(
        /ADMIN_APP_SECRET/,
      );
    });

    it("production refuses the dev session secret and a reused one", () => {
      const prod = {
        ...valid,
        ...admin,
        NODE_ENV: "production",
        TURNSTILE_SECRET_KEY: "0x4AAA-real",
        IP_HASH_SECRET: "a-long-random-production-secret",
        STRIPE_SECRET_KEY: "sk_live_x",
        STRIPE_WEBHOOK_SECRET: "whsec_x",
      };
      expect(parseEnv(prod).ADMIN_EMAILS).toHaveLength(2);
      expect(
        parseEnv({ ...valid, ...admin, ADMIN_SESSION_SECRET: DEV_ADMIN_SESSION_SECRET }),
      ).toBeTruthy();
      expect(() => parseEnv({ ...prod, ADMIN_SESSION_SECRET: DEV_ADMIN_SESSION_SECRET })).toThrow(
        /ADMIN_SESSION_SECRET/,
      );
      // One leaked secret must not open both the IP hashes and the admin sessions.
      const shared = "a-long-random-production-secret-reused";
      expect(() =>
        parseEnv({ ...prod, ADMIN_SESSION_SECRET: shared, IP_HASH_SECRET: shared }),
      ).toThrow(/ADMIN_SESSION_SECRET/);
      // The admin app's secret is its own too.
      for (const reused of [prod.ADMIN_SESSION_SECRET, prod.IP_HASH_SECRET]) {
        expect(() => parseEnv({ ...prod, ADMIN_APP_SECRET: reused })).toThrow(/ADMIN_APP_SECRET/);
      }
      expect(() => parseEnv({ ...prod, ADMIN_APP_SECRET: DEV_ADMIN_APP_SECRET })).toThrow(
        /ADMIN_APP_SECRET/,
      );
    });
  });

  it("requires S3_BUCKET", () => {
    expect(() => parseEnv({ ...valid, S3_BUCKET: "" })).toThrow(/S3_BUCKET/);
  });

  it("coerces numbers from strings", () => {
    expect(parseEnv({ ...valid, API_PORT: "8080" }).API_PORT).toBe(8080);
  });

  it("fails fast when a required var is missing", () => {
    const { REDIS_URL: _omit, ...withoutRedis } = valid;
    expect(() => parseEnv(withoutRedis)).toThrow(/REDIS_URL/);
  });

  it("rejects a malformed CORS origin", () => {
    expect(() => parseEnv({ ...valid, CORS_ORIGINS: "not-a-url" })).toThrow();
  });

  it("rejects a publishable key where the secret key belongs", () => {
    expect(() => parseEnv({ ...valid, CLERK_SECRET_KEY: "pk_test_abc" })).toThrow(
      /CLERK_SECRET_KEY/,
    );
  });

  it("DB_POOL_MAX is optional and must be positive", () => {
    expect(parseEnv(valid).DB_POOL_MAX).toBeUndefined();
    expect(parseEnv({ ...valid, DB_POOL_MAX: "8" }).DB_POOL_MAX).toBe(8);
    expect(() => parseEnv({ ...valid, DB_POOL_MAX: "0" })).toThrow(/DB_POOL_MAX/);
  });

  it("load-test auth: off by default, needs a long secret, and is refused in production", () => {
    const secret = "x".repeat(32);
    expect(parseEnv(valid).LOAD_TEST_AUTH_SECRET).toBeUndefined();
    expect(parseEnv({ ...valid, LOAD_TEST_AUTH_SECRET: secret }).LOAD_TEST_AUTH_SECRET).toBe(
      secret,
    );
    expect(() => parseEnv({ ...valid, LOAD_TEST_AUTH_SECRET: "short" })).toThrow(
      /LOAD_TEST_AUTH_SECRET/,
    );

    const prod = {
      ...valid,
      NODE_ENV: "production",
      TURNSTILE_SECRET_KEY: "0x4AAA-real",
      IP_HASH_SECRET: "a-long-random-production-secret",
      PADDLE_API_KEY: "pdl_live_apikey",
      PADDLE_WEBHOOK_SECRET: "pdl_ntfset_secret",
      PADDLE_PRICE_ID_PRO_MONTHLY: "pri_123",
      LOAD_TEST_AUTH_SECRET: secret,
    };
    // A second, independent switch: only the throwaway load-test stack sets it.
    expect(() => parseEnv(prod)).toThrow(/LOAD_TEST_AUTH_SECRET/);
    expect(parseEnv({ ...prod, LOAD_TEST_STACK: "true" }).LOAD_TEST_AUTH_SECRET).toBe(secret);
  });
});
