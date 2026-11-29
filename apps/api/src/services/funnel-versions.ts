import type { DbClient } from "@speakup/db";
import {
  DEFAULT_FUNNEL_DEFINITION,
  FunnelDefinitionV2Schema,
  StoredFunnelDefinitionSchema,
  toV2,
  type FunnelDefinitionV2,
} from "@speakup/shared";

/**
 * A stored definition (v1 list or v2 graph, raw JSON) as the v2 graph visitors play, or null when
 * it no longer passes today's rules (served definitions must parse as v1 or v2, then as v2).
 */
export function servableDefinition(stored: unknown): FunnelDefinitionV2 | null {
  const parsed = StoredFunnelDefinitionSchema.safeParse(stored);
  if (!parsed.success) return null;
  const graph = FunnelDefinitionV2Schema.safeParse(toV2(parsed.data));
  return graph.success ? graph.data : null;
}

/**
 * What a session's answers are checked against before a funnel is linked: the bundled default,
 * which asks every app field with every value. So sessions from older web builds, unknown slugs
 * and admin test runs (all unlinked) accept exactly the 10 app answers, as before open answers.
 */
const UNLINKED_DEFINITION = toV2(DEFAULT_FUNNEL_DEFINITION);

/**
 * The definition a funnel session plays: the immutable version it was pinned to when it started
 * (`FunnelSession.funnelId` + `funnelVersion`). A session without one, or whose version row is
 * missing or no longer valid, falls back to the unlinked definition above.
 */
export async function sessionDefinition(
  db: DbClient,
  session: { funnelId: string | null; funnelVersion: number | null },
): Promise<FunnelDefinitionV2> {
  const { funnelId, funnelVersion } = session;
  if (!funnelId || funnelVersion === null) return UNLINKED_DEFINITION;
  const row = await db.funnelVersion.findUnique({
    where: { funnelId_version: { funnelId, version: funnelVersion } },
    select: { definition: true },
  });
  return (row && servableDefinition(row.definition)) ?? UNLINKED_DEFINITION;
}
