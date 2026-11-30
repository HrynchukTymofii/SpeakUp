import type { DbClient, Prisma } from "@speakup/db";
import {
  ClaimFunnelBodySchema,
  ClaimFunnelResponseSchema,
  CreateAttemptResponseSchema,
  CreateFunnelAttemptBodySchema,
  CreateFunnelSessionBodySchema,
  CreateFunnelSessionResponseSchema,
  ErrorCode,
  ExerciseResponseSchema,
  assignSplits,
  cleanSessionAnswers,
  graphHops,
  FUNNEL_MAX_RECORDING_SEC,
  FunnelAttemptStatusResponseSchema,
  FunnelCheckoutBodySchema,
  FunnelCheckoutResponseSchema,
  FunnelOfferResponseSchema,
  paywallTimerMinutes,
  GENERAL_SPEAKING_CHECK,
  speakingCheckSlug,
  OnboardingAnswersSchema,
  SubmitAttemptBodySchema,
  isSplitNode,
  SessionSplitsSchema,
  toAppAnswers,
  SetFunnelEmailBodySchema,
  UpdateFunnelSessionBodySchema,
  UpdateFunnelSessionResponseSchema,
  type FunnelDefinitionV2,
  type FunnelHop,
  type SessionSplits,
} from "@speakup/shared";
import type { FastifyRequest } from "fastify";
import type { PaymentProvider } from "../services/payments/types.js";
import { guestCheckoutPlan, isMissingColumn } from "../services/plans.js";
import { randomInt } from "node:crypto";
import type { FastifyPluginAsyncZod, ZodTypeProvider } from "fastify-type-provider-zod";
import { currentUser } from "../plugins/auth.js";
import { AppError } from "../plugins/error-handler.js";
import { currentGuest, requireGuest, type GuestSession } from "../plugins/guest-auth.js";
import type { AnalysisQueue } from "../services/analysis-queue.js";
import {
  attemptSelect,
  createAttemptWithUpload,
  stageOf,
  submitAttempt,
  toApiAttempt,
} from "../services/attempt-lifecycle.js";
import type { BotCheck } from "../services/bot-check.js";
import { sessionDefinition } from "../services/funnel-versions.js";
import { createGuestToken, hashGuestToken, hashIp } from "../services/guest-token.js";
import type { RateLimiter } from "../services/rate-limiter.js";
import type { Storage } from "../services/storage.js";
import { startOfUtcDay } from "../services/usage.js";
import { AttemptParamsSchema } from "./attempts.js";
import { exerciseSelect } from "./courses.js";

interface FunnelRoutesOptions {
  db: DbClient;
  storage: Storage;
  queue: AnalysisQueue;
  botCheck: BotCheck;
  rateLimiter: RateLimiter;
  ipDailyLimit: number;
  ipHashSecret: string;
  /** Null when billing isn't configured: guest checkout answers 503. */
  payments: PaymentProvider | null;
  legacyPriceId: string;
  /** The web app's origin: where Stripe sends the buyer back. */
  webAppUrl: string;
}

/**
 * The app's view of a session's stored answers (raw JSON): answers that no longer fit the
 * session's funnel version are dropped, the rest mapped onto the app fields (`savesTo`).
 */
const appAnswersOf = (definition: FunnelDefinitionV2, raw: unknown) =>
  toAppAnswers(definition, cleanSessionAnswers(definition, raw));

/**
 * The funnel's speaking check for this visitor's goal (`check-<goal>`), falling back to the
 * general one. Both the exercise screen and the attempt use this, so they always agree.
 */
async function findSpeakingCheck(
  db: DbClient,
  session: { answers: unknown; funnelId: string | null; funnelVersion: number | null },
) {
  const definition = await sessionDefinition(db, session);
  const slug = speakingCheckSlug(appAnswersOf(definition, session.answers).goal);
  const exercise =
    (await db.exercise.findUnique({ where: { slug }, select: exerciseSelect })) ??
    (await db.exercise.findUnique({
      where: { slug: GENERAL_SPEAKING_CHECK },
      select: exerciseSelect,
    }));
  if (!exercise) throw new Error("Speaking check exercises missing — run `pnpm db:seed`");
  return exercise;
}

const notFound = () => new AppError(404, ErrorCode.NOT_FOUND, "Attempt not found");

const hasSplits = (definition: FunnelDefinitionV2) =>
  Object.values(definition.nodes).some(isSplitNode);

/**
 * The session's A/B split draws for `definition` (the version it plays): the stored ones that
 * still name a branch, plus a fresh weighted draw for every split without one. `crypto.randomInt`
 * so the share each branch gets is the share the admin set.
 */
const drawSplits = (definition: FunnelDefinitionV2, stored: unknown): SessionSplits =>
  assignSplits(definition, SessionSplitsSchema.catch({}).parse(stored), () => randomInt(100));

/**
 * Anonymous funnel routes (SPEC §7, §15): no Clerk account yet. The visitor proves who they are
 * with the guest token from `POST /funnel/sessions`. Results are never returned here — only
 * after sign-up and the claim, to the account owner.
 */
export const funnelGuestRoutes: FastifyPluginAsyncZod<FunnelRoutesOptions> = async (app, opts) => {
  const { db, storage, queue } = opts;

  /**
   * Step 1 of the funnel: create a session. The token is returned once and never stored.
   * The optional body says which funnel (and revision) the guest saw and where they came from;
   * older web builds send no body, so every part of it is optional.
   */
  app.post(
    "/funnel/sessions",
    {
      schema: {
        // nullish, not optional: Fastify passes `null` as the body when the request has none.
        body: CreateFunnelSessionBodySchema.nullish(),
        response: { 201: CreateFunnelSessionResponseSchema },
      },
    },
    async (request, reply) => {
      const { funnel: shown, attribution } = request.body ?? {};
      // An unknown or unpublished slug must not cost us the visitor: the session is still
      // created, just without a funnel link (so it can't skew that funnel's numbers).
      const funnel = shown
        ? await db.funnel.findUnique({
            where: { slug: shown.slug },
            select: { id: true, status: true, version: true },
          })
        : null;
      const live = funnel?.status === "live";
      // The session plays the version the guest was shown, for good (FunnelVersion is immutable).
      // A version that was never published (a stale or forged number) pins the live one instead.
      const pinned =
        live && shown
          ? (await db.funnelVersion.findUnique({
              where: { funnelId_version: { funnelId: funnel.id, version: shown.version } },
              select: { version: true },
            })) !== null
            ? shown.version
            : funnel.version
          : null;

      // Every A/B split of that version is drawn now, so the visitor keeps their branch. `splits`
      // is only written for a version that has splits: until the migration that adds the column
      // has run, funnels without them still get sessions.
      const definition =
        live && pinned !== null
          ? await sessionDefinition(db, { funnelId: funnel.id, funnelVersion: pinned })
          : null;
      const splits = definition && hasSplits(definition) ? drawSplits(definition, {}) : {};

      const { token, tokenHash } = createGuestToken();
      const session = await db.funnelSession.create({
        data: {
          tokenHash,
          ipHash: hashIp(request.ip, opts.ipHashSecret),
          funnelId: live ? funnel.id : null,
          funnelVersion: pinned,
          ...(Object.keys(splits).length > 0 && { splits }),
          utmSource: attribution?.utmSource ?? null,
          utmMedium: attribution?.utmMedium ?? null,
          utmCampaign: attribution?.utmCampaign ?? null,
          utmContent: attribution?.utmContent ?? null,
          utmTerm: attribution?.utmTerm ?? null,
          referrerHost: attribution?.referrerHost ?? null,
        },
        select: { id: true },
      });
      // UTM values are marketing data, not operational: never logged.
      request.log.info(
        { funnelSessionId: session.id, funnelSlug: shown?.slug },
        "funnel session created",
      );
      return reply.code(201).send({ token, splits });
    },
  );

  // Everything below needs the guest token.
  await app.register(async (scope) => {
    // A child scope, so the guest hook applies only to the routes below (not to /sessions).
    // withTypeProvider: nested plugins don't inherit the Zod typing automatically.
    const guest = scope.withTypeProvider<ZodTypeProvider>();
    requireGuest(guest, { db });

    /**
     * Save answers as the visitor moves through the steps (merged, so order doesn't matter). Only
     * answers the session's funnel version asks are stored (its question key, one of its options);
     * the rest is dropped, not refused. The web app sends its whole answers object every time, so
     * one answer this version doesn't know (a client that fell back to another version) must not
     * make every later save fail.
     *
     * Answers with the session's A/B split draws. A split of its version that has no draw yet (a
     * session whose draw couldn't be stored when it started) is drawn here, once, and stored.
     */
    guest.patch(
      "/funnel/sessions/current",
      {
        schema: {
          body: UpdateFunnelSessionBodySchema,
          response: { 200: UpdateFunnelSessionResponseSchema },
        },
      },
      async (request, reply) => {
        const session = currentGuest(request);
        const { answers, currentStep, hops = [] } = request.body;
        const definition = await sessionDefinition(db, session);
        const valid = cleanSessionAnswers(definition, answers);
        const dropped = Object.keys(answers).length - Object.keys(valid).length;
        // The count only: answer values are the visitor's data and never logged.
        if (dropped > 0)
          request.log.warn({ dropped }, "funnel answers dropped: not in this version");

        // Only a version with splits reads or writes the column (see the session's creation).
        await db.funnelSession.update({
          where: { id: session.id },
          data: {
            answers: { ...cleanSessionAnswers(definition, session.answers), ...valid },
            ...(currentStep && { currentStep }),
          },
          select: { id: true },
        });
        // Only a version with splits reads or writes the column (see the session's creation).
        const splits = hasSplits(definition) ? await sessionSplits(session.id, definition) : {};
        await recordHops(request, session, definition, hops, splits);
        return reply.code(200).send({ splits });
      },
    );

    /**
     * The email gate: the visitor's email and newsletter choice, kept on the guest session (no
     * account until payment). Given again, the latest wins. Never logged: it's personal data.
     */
    guest.put(
      "/funnel/sessions/current/email",
      { schema: { body: SetFunnelEmailBodySchema } },
      async (request, reply) => {
        const session = currentGuest(request);
        const { email, marketingOptIn } = request.body;
        await db.funnelSession.update({
          where: { id: session.id },
          data: { email, marketingOptIn, emailAt: new Date() },
          select: { id: true },
        });
        return reply.code(204).send();
      },
    );

    /**
     * The paywall's countdown: started the first time it's asked for (only then, so a reload or
     * a second tab can't restart it), for as long as the funnel's paywall says.
     */
    guest.post(
      "/funnel/sessions/current/offer",
      { schema: { response: { 200: FunnelOfferResponseSchema } } },
      async (request) => {
        const session = currentGuest(request);
        const minutes = paywallTimerMinutes((await sessionDefinition(db, session)).nodes);
        if (minutes === null) return { expiresAt: null };
        // Only a session without a deadline gets one: two requests racing set it once.
        await db.funnelSession.updateMany({
          where: { id: session.id, offerExpiresAt: null },
          data: { offerExpiresAt: new Date(Date.now() + minutes * 60_000) },
        });
        const stored = await db.funnelSession.findUnique({
          where: { id: session.id },
          select: { offerExpiresAt: true },
        });
        return { expiresAt: stored?.offerExpiresAt?.toISOString() ?? null };
      },
    );

    /**
     * Guest checkout (Stripe, Unmuted v1): buy a plan of the funnel's paywall before any account
     * exists. The purchase is tied to this guest session; the buyer creates their account after
     * paying, and the claim moves the subscription to it.
     */
    guest.post(
      "/funnel/checkout",
      {
        schema: {
          body: FunnelCheckoutBodySchema,
          response: { 200: FunnelCheckoutResponseSchema },
        },
      },
      async (request) => {
        const { payments, legacyPriceId, webAppUrl } = opts;
        if (!payments) {
          throw new AppError(
            503,
            ErrorCode.NOT_CONFIGURED,
            "Billing is not configured on this server",
          );
        }
        if (payments.source !== "stripe") {
          throw new AppError(409, ErrorCode.WRONG_STATE, "Buying before sign-up needs Stripe");
        }
        const session = currentGuest(request);
        const { planId, returnPath } = request.body;
        const sale = await guestCheckoutPlan(db, session, planId, legacyPriceId);
        if (!sale) throw new AppError(404, ErrorCode.NOT_FOUND, "This plan isn't on sale here");
        const stored = await db.funnelSession.findUnique({
          where: { id: session.id },
          select: { email: true, offerExpiresAt: true },
        });
        // The paywall's countdown is over: the intro is gone for real, the full price is sold.
        const definition = await sessionDefinition(db, session);
        const offerOver =
          paywallTimerMinutes(definition.nodes) !== null &&
          stored?.offerExpiresAt != null &&
          stored.offerExpiresAt.getTime() < Date.now();
        const back = `${webAppUrl}${returnPath}`;
        const checkout = await payments.createCheckout(
          { userId: null, email: stored?.email ?? null, funnelSessionId: session.id },
          { priceId: sale.priceId, discountId: offerOver ? null : sale.discountId },
          { success: `${back}?checkout=success`, cancel: `${back}?checkout=cancel` },
        );
        if (!("provider" in checkout)) throw new Error("Expected a Stripe checkout");
        request.log.info(
          { funnelSessionId: session.id, planId: sale.id },
          "guest checkout started",
        );
        return checkout;
      },
    );

    /**
     * The session's draws for `definition`. A split without one is drawn and stored, but only if
     * the stored draws are still what was read: two saves racing must not give a visitor two
     * branches, so a draw stored meanwhile wins and is what's answered. Draws already stored are
     * never written again (compared per split, not as JSON text, whose key order may differ).
     */
    async function sessionSplits(
      sessionId: string,
      definition: FunnelDefinitionV2,
    ): Promise<SessionSplits> {
      const read = async () =>
        (await db.funnelSession.findUnique({ where: { id: sessionId }, select: { splits: true } }))
          ?.splits ?? {};
      const raw = await read();
      const stored = SessionSplitsSchema.catch({}).parse(raw);
      const splits = drawSplits(definition, stored);
      if (Object.entries(splits).every(([id, branch]) => stored[id] === branch)) return splits;
      const { count } = await db.funnelSession.updateMany({
        where: { id: sessionId, splits: { equals: raw as Prisma.InputJsonValue } },
        data: { splits },
      });
      if (count === 1) return splits;
      // Another save drew first: keep its draws (any split still missing is drawn next time).
      const current = SessionSplitsSchema.catch({}).parse(await read());
      return Object.fromEntries(
        Object.entries(splits).map(([id, branch]) => [id, current[id] ?? branch]),
      );
    }

    /**
     * Stores the wires the visitor walked (FunnelHop), for the funnel insights. Best effort: a
     * failed insert is logged and the PATCH still succeeds (answers matter more than numbers).
     * Only for a session linked to a funnel version (test runs and older builds aren't), and only
     * wires of that version's graph, and out of a split only through the session's draw; each is
     * stored once per session (the unique key).
     */
    async function recordHops(
      request: FastifyRequest,
      session: GuestSession,
      definition: FunnelDefinitionV2,
      hops: readonly FunnelHop[],
      splits: SessionSplits,
    ) {
      const { funnelId, funnelVersion } = session;
      if (hops.length === 0 || funnelId === null || funnelVersion === null) return;
      // A wire out of a split counts only through the branch this session drew: anything else
      // was never shown to it (an older client that fell back to the first branch, a forged body).
      const valid = graphHops(definition, hops).filter((hop) => {
        const from =
          hop.from !== null && Object.hasOwn(definition.nodes, hop.from)
            ? definition.nodes[hop.from]
            : undefined;
        return !from || !isSplitNode(from) || splits[hop.from ?? ""] === hop.exit;
      });
      if (valid.length < hops.length) {
        request.log.warn({ dropped: hops.length - valid.length }, "funnel hops dropped");
      }
      if (valid.length === 0) return;
      try {
        await db.funnelHop.createMany({
          data: valid.map((hop) => ({
            sessionId: session.id,
            visitId: session.id,
            funnelId,
            funnelVersion,
            from: hop.from ?? "",
            exit: hop.exit ?? "",
            to: hop.to,
          })),
          skipDuplicates: true,
        });
      } catch (err) {
        request.log.warn({ err, count: valid.length }, "funnel hops not stored");
      }
    }

    /** The speaking check for the visitor's goal (an impromptu answer, no script). */
    guest.get(
      "/funnel/exercise",
      { schema: { response: { 200: ExerciseResponseSchema } } },
      async (request) => {
        const exercise = await findSpeakingCheck(db, currentGuest(request));
        // The funnel caps recordings at 45 s even if the exercise allows longer.
        return {
          exercise: {
            ...exercise,
            maxDurationSec: Math.min(exercise.maxDurationSec, FUNNEL_MAX_RECORDING_SEC),
          },
        };
      },
    );

    /**
     * The anonymous baseline recording. The expensive part (STT + LLM) happens later, so this is
     * where abuse is stopped: bot check → one baseline per session → per-IP daily limit.
     */
    guest.post(
      "/funnel/attempts",
      {
        schema: {
          body: CreateFunnelAttemptBodySchema,
          response: { 201: CreateAttemptResponseSchema },
        },
      },
      async (request, reply) => {
        const session = currentGuest(request);
        const { mimeType, turnstileToken } = request.body;

        if (session.userId) {
          throw new AppError(
            409,
            ErrorCode.WRONG_STATE,
            "This session already belongs to an account",
          );
        }
        if (!(await opts.botCheck.verify(turnstileToken, request.ip))) {
          throw new AppError(
            403,
            ErrorCode.BOT_CHECK_FAILED,
            "Bot check failed. Please try again.",
          );
        }

        const existing = await db.attempt.findFirst({
          where: { funnelSessionId: session.id },
          select: { id: true, status: true },
        });
        if (existing && existing.status !== "awaiting_upload") {
          throw new AppError(409, ErrorCode.WRONG_STATE, "The baseline was already recorded");
        }

        // Count only NEW analyses against the IP (a re-take before submitting isn't a new one).
        if (!existing) {
          const day = startOfUtcDay(new Date()).toISOString().slice(0, 10);
          const ipHash = hashIp(request.ip, opts.ipHashSecret);
          const allowed = await opts.rateLimiter.hit(
            `funnel-analyses:${ipHash}:${day}`,
            opts.ipDailyLimit,
            24 * 60 * 60,
          );
          if (!allowed) {
            throw new AppError(
              429,
              ErrorCode.RATE_LIMITED,
              "Too many speaking checks from this network today. Please try again tomorrow.",
            );
          }
        }

        const check = await findSpeakingCheck(db, session);

        // Re-take before submit: drop the unsubmitted attempt and start a fresh one (new key,
        // possibly new format). Its S3 object, if any, still has the "pending" tag → auto-deleted.
        if (existing) await db.attempt.delete({ where: { id: existing.id } });

        const created = await createAttemptWithUpload(
          { db, storage },
          {
            owner: { funnelSessionId: session.id },
            exerciseId: check.id,
            mimeType,
            keyPrefix: `recordings/funnel/${session.id}`,
          },
        );
        request.log.info(
          { attemptId: created.attempt.id, funnelSessionId: session.id },
          "funnel attempt created",
        );
        return reply.code(201).send(created);
      },
    );

    /** Loads an attempt only if it belongs to this guest session (else 404, no existence leak). */
    async function findSessionAttempt(id: string, sessionId: string) {
      const attempt = await db.attempt.findUnique({
        where: { id },
        select: {
          ...attemptSelect,
          funnelSessionId: true,
          audioKey: true,
          exercise: { select: { maxDurationSec: true } },
          transcript: { select: { id: true } },
        },
      });
      if (!attempt || attempt.funnelSessionId !== sessionId) throw notFound();
      return attempt;
    }

    guest.post(
      "/funnel/attempts/:id/submit",
      {
        schema: {
          params: AttemptParamsSchema,
          body: SubmitAttemptBodySchema,
          response: { 202: FunnelAttemptStatusResponseSchema },
        },
      },
      async (request, reply) => {
        const session = currentGuest(request);
        const attempt = await findSessionAttempt(request.params.id, session.id);
        const fresh = await submitAttempt(
          { db, storage, queue, log: request.log, requestId: request.id },
          attempt,
          {
            durationMs: request.body.durationMs,
            maxDurationSec: Math.min(attempt.exercise.maxDurationSec, FUNNEL_MAX_RECORDING_SEC),
          },
        );
        return reply.code(202).send({
          attempt: { id: fresh.id, status: fresh.status, stage: stageOf(fresh.status, false) },
        });
      },
    );

    /** Progress for the "your analysis is being prepared" line. Never the result itself. */
    guest.get(
      "/funnel/attempts/:id",
      {
        schema: {
          params: AttemptParamsSchema,
          response: { 200: FunnelAttemptStatusResponseSchema },
        },
      },
      async (request) => {
        const attempt = await findSessionAttempt(request.params.id, currentGuest(request).id);
        const { id, status } = toApiAttempt(attempt);
        return { attempt: { id, status, stage: stageOf(status, attempt.transcript !== null) } };
      },
    );
  });
};

/**
 * `POST /funnel/claim` — signed-in user + guest token (in the body). Attaches the session and its
 * baseline attempt to the account and copies the answers into `User.onboarding`.
 * Idempotent: claiming twice (double click, page reload) is fine; claiming someone else's
 * session is not. Must be registered inside a `requireAuth` scope.
 */
export const funnelClaimRoutes: FastifyPluginAsyncZod<{ db: DbClient }> = async (app, { db }) => {
  app.post(
    "/funnel/claim",
    { schema: { body: ClaimFunnelBodySchema, response: { 200: ClaimFunnelResponseSchema } } },
    async (request) => {
      const user = currentUser(request);
      const session = await db.funnelSession.findUnique({
        where: { tokenHash: hashGuestToken(request.body.guestToken) },
        select: {
          id: true,
          userId: true,
          answers: true,
          claimedAt: true,
          funnelId: true,
          funnelVersion: true,
        },
      });
      if (!session) throw new AppError(404, ErrorCode.NOT_FOUND, "Funnel session not found");
      if (session.userId && session.userId !== user.id) {
        throw new AppError(409, ErrorCode.WRONG_STATE, "This session belongs to another account");
      }

      // Only answers saved to app fields (mapped to app values) fill in / refresh the onboarding
      // answers; the rest stays funnel data. Anything else already in the profile stays.
      const existing = OnboardingAnswersSchema.safeParse(user.onboarding);
      const kept = existing.success ? existing.data : {};
      const definition = await sessionDefinition(db, session);
      const merged = OnboardingAnswersSchema.safeParse({
        ...kept,
        ...appAnswersOf(definition, session.answers),
      });
      const onboarding = merged.success ? merged.data : kept;

      // One transaction: either the session, its attempts and the profile all move, or nothing.
      await db.$transaction([
        db.funnelSession.update({
          where: { id: session.id },
          data: { userId: user.id, claimedAt: session.claimedAt ?? new Date() },
          // Never RETURNING every column: this runs before and after new columns exist.
          select: { id: true },
        }),
        db.attempt.updateMany({
          where: { funnelSessionId: session.id, userId: null },
          data: { userId: user.id },
        }),
        db.user.update({ where: { id: user.id }, data: { onboarding } }),
      ]);

      // A purchase made in this session before sign-up (Stripe guest checkout) is now theirs.
      // Apart from the transaction: before the migration that adds the column, claiming still works.
      try {
        await db.subscription.updateMany({
          where: { funnelSessionId: session.id, userId: null },
          data: { userId: user.id },
        });
      } catch (err) {
        if (!isMissingColumn(err)) throw err;
      }

      const attempt = await db.attempt.findFirst({
        where: { funnelSessionId: session.id },
        orderBy: { createdAt: "desc" },
        select: { id: true },
      });
      request.log.info({ funnelSessionId: session.id, attemptId: attempt?.id }, "funnel claimed");
      return { attemptId: attempt?.id ?? null };
    },
  );
};
