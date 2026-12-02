import type { Node } from "constructs";

/**
 * Deploy-time settings. They live in cdk.json → "context" (edit them there) and can be
 * overridden per command: `pnpm cdk synth -c speakup:webOrigins=https://speakup.app`.
 * Secrets never go here: they live in Secrets Manager (see app-secrets.example.json).
 */
export interface SpeakUpConfig {
  /** Absolute path of the monorepo root (the Docker build context). */
  repoRoot: string;
  /** Web app origins: CORS on the API and on the recordings bucket, and Clerk's authorized parties. */
  webOrigins: string[];
  /**
   * Origin of the admin app (e.g. https://admin.speakup.fibipals.com). Added to the recordings
   * bucket's CORS only, because admins upload funnel media there straight from the browser with
   * presigned POSTs. Not added to the API's CORS: the admin app calls the API from its own server.
   * Empty = no admin uploads from another origin.
   */
  adminOrigin?: string;
  /** ACM certificate for the API's domain (same region as the stack). Empty = HTTP only. */
  certificateArn?: string;
  paddleEnv: "sandbox" | "production";
  /** Name of the Secrets Manager secret that holds the app's API keys (created by hand, once). */
  appSecretName: string;
  anthropicModel: string;
  /**
   * Sentry DSN for the API's and worker's error reports (public by design: it only allows
   * sending events, so it lives here, not in Secrets Manager). Empty = error tracking off.
   */
  sentryDsn?: string;
  /**
   * Clerk user ids allowed into the funnel admin (`ADMIN_CLERK_USER_IDS` on the API). Not
   * secret: an id alone grants nothing without that user's Clerk session. Empty = no admins.
   */
  adminClerkUserIds: string[];
  /**
   * `-c speakup:loadTest=true`: a separate, throwaway `SpeakUp-LoadTest` stack for load tests
   * (docs/load-testing.md). Simulated Deepgram/Claude, its own generated secrets, load-test
   * auth on, nothing retained on delete. Never set it for the production stack.
   */
  loadTest: boolean;
  /**
   * Upper bound for worker autoscaling (each task = 4 concurrent analyses ≈ 55 recordings/min,
   * docs/scaling.md). Default 10 fits a db.t4g.micro's connection limit.
   */
  workerMaxTasks: number;
  /** RDS size within the burstable Graviton class (t4g). "small"+ for workerMaxTasks > 10. */
  dbInstanceSize: "micro" | "small" | "medium" | "large";
  /**
   * Where alarm notifications go (an SNS email subscription; AWS sends a confirmation email
   * first). Empty = alarms still exist and show on the dashboard, but nobody is notified.
   * Ignored on the load-test stack.
   */
  alarmEmail?: string;
  /**
   * Monthly AWS budget in USD for the whole account. Emails the alarm topic when the month's
   * forecast passes 80% of it and when actual spend passes it. Not created on the load-test stack.
   */
  monthlyBudgetUsd: number;
}

/** Scheme and host (and port), nothing after: what browsers send in the Origin header. */
const ORIGIN = /^https?:\/\/[^/]+$/;

export function readConfig(node: Node, repoRoot: string): SpeakUpConfig {
  const get = (key: string): string => {
    const value: unknown = node.tryGetContext(`speakup:${key}`);
    return typeof value === "string" ? value.trim() : "";
  };

  const webOrigins = get("webOrigins")
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean);
  for (const origin of webOrigins) {
    if (!ORIGIN.test(origin)) {
      throw new Error(`speakup:webOrigins: "${origin}" must be an origin like https://speakup.app`);
    }
  }
  if (webOrigins.length === 0) throw new Error("speakup:webOrigins is required");

  const adminOrigin = get("adminOrigin") || undefined;
  if (adminOrigin && !ORIGIN.test(adminOrigin)) {
    throw new Error(
      `speakup:adminOrigin: "${adminOrigin}" must be an origin like https://admin.speakup.app`,
    );
  }

  const paddleEnv = get("paddleEnv") || "sandbox";
  if (paddleEnv !== "sandbox" && paddleEnv !== "production") {
    throw new Error('speakup:paddleEnv must be "sandbox" or "production"');
  }

  return {
    repoRoot,
    webOrigins,
    adminOrigin,
    certificateArn: get("certificateArn") || undefined,
    paddleEnv,
    appSecretName: get("appSecretName") || "speakup/app",
    anthropicModel: get("anthropicModel") || "claude-sonnet-5-5",
    sentryDsn: readSentryDsn(get("sentryDsn")),
    adminClerkUserIds: readAdminClerkUserIds(get("adminClerkUserIds")),
    loadTest: get("loadTest") === "true",
    workerMaxTasks: readWorkerMaxTasks(get("workerMaxTasks")),
    dbInstanceSize: readDbInstanceSize(get("dbInstanceSize")),
    alarmEmail: readAlarmEmail(get("alarmEmail")),
    monthlyBudgetUsd: readMonthlyBudget(get("monthlyBudgetUsd")),
  };
}

function readAdminClerkUserIds(value: string): string[] {
  const ids = value
    .split(",")
    .map((id) => id.trim())
    .filter(Boolean);
  for (const id of ids) {
    if (!/^user_[A-Za-z0-9]+$/.test(id)) {
      throw new Error(`speakup:adminClerkUserIds: "${id}" is not a Clerk user id (user_…)`);
    }
  }
  return ids;
}

function readSentryDsn(value: string): string | undefined {
  if (!value) return undefined;
  if (!URL.canParse(value) || !value.startsWith("https://")) {
    throw new Error(`speakup:sentryDsn: "${value}" is not a Sentry DSN (https://…)`);
  }
  return value;
}

function readAlarmEmail(value: string): string | undefined {
  if (!value) return undefined;
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) {
    throw new Error(`speakup:alarmEmail: "${value}" is not an email address`);
  }
  return value;
}

function readMonthlyBudget(value: string): number {
  if (!value) return 100;
  const n = Number(value);
  if (!Number.isInteger(n) || n < 1) {
    throw new Error("speakup:monthlyBudgetUsd must be a whole number of dollars, at least 1");
  }
  return n;
}

function readWorkerMaxTasks(value: string): number {
  if (!value) return 10;
  const n = Number(value);
  if (!Number.isInteger(n) || n < 1 || n > 100) {
    throw new Error("speakup:workerMaxTasks must be a whole number from 1 to 100");
  }
  return n;
}

const DB_SIZES = ["micro", "small", "medium", "large"] as const;
function readDbInstanceSize(value: string): SpeakUpConfig["dbInstanceSize"] {
  if (!value) return "micro";
  const size = DB_SIZES.find((s) => s === value);
  if (!size) throw new Error(`speakup:dbInstanceSize must be one of ${DB_SIZES.join(", ")}`);
  return size;
}
