import { z } from "zod";

/** The ranges the funnel insights offer, in days back from now. */
export const FUNNEL_INSIGHTS_DAYS = [7, 30, 90] as const;
export type FunnelInsightsDays = (typeof FUNNEL_INSIGHTS_DAYS)[number];

/** GET /v1/admin/funnels/:slug/insights?days=7|30|90 (30 when left out). */
export const FunnelInsightsQuerySchema = z.strictObject({
  days: z
    .enum(["7", "30", "90"])
    .default("30")
    .transform((days) => Number(days) as FunnelInsightsDays),
});

const CountSchema = z.number().int().min(0);

/** What visitors who took one branch of an A/B split did next. */
export const FunnelSplitBranchResultSchema = z.object({
  /** Sessions that went down this branch. */
  visitors: CountSchema,
  /** …of which signed up (the session was claimed by an account). */
  signups: CountSchema,
  /** …of which bought Pro (that account has a Pro subscription). */
  purchases: CountSchema,
});
export type FunnelSplitBranchResult = z.infer<typeof FunnelSplitBranchResultSchema>;

/**
 * The funnel insights (issue #72): from the wires visitors walked (FunnelHop) since `since`, the
 * sessions that reached each node, that took each wire, and per A/B split branch the visitors,
 * sign-ups and purchases. Every count is distinct sessions. A wire from the start has `from` and
 * `exit` null. Revenue isn't here: the API stores no amounts (Paddle has them).
 */
export const FunnelInsightsResponseSchema = z.object({
  days: z.number().int().positive(),
  since: z.string(),
  /** Sessions that walked any wire of the funnel in the range. */
  sessions: CountSchema,
  nodes: z.record(z.string(), z.object({ sessions: CountSchema })),
  edges: z.array(
    z.object({
      from: z.string().nullable(),
      exit: z.string().nullable(),
      to: z.string(),
      sessions: CountSchema,
    }),
  ),
  /** Every split of the funnel (its draft and what visitors see), by branch id. */
  splits: z.record(z.string(), z.record(z.string(), FunnelSplitBranchResultSchema)),
});
export type FunnelInsightsResponse = z.infer<typeof FunnelInsightsResponseSchema>;
