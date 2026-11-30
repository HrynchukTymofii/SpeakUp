import type { FunnelInsightsResponse, FunnelSplitBranchResult } from "@speakup/shared";

/**
 * The numbers the editor's Insights overlay draws (issue #72), worked out from the API's counts
 * (`GET /v1/admin/funnels/:slug/insights`): every count is distinct sessions in the range.
 */

/** A share as the overlay writes it: "42%", "—" when there's nothing to divide by. */
export function percent(part: number, whole: number): string {
  return whole > 0 ? `${Math.round((part / whole) * 100)}%` : "—";
}

/**
 * Sessions that reached a node, and its drop-off: the share of them that took none of its wires.
 * `dropOff` is null for a node with no wire out (the end of the funnel, the paywall): leaving
 * there is the goal, not a drop. A visitor who went back and took two wires counts once at the
 * node but on both wires, so those who went on are capped at those who arrived.
 */
export function nodeStats(
  insights: FunnelInsightsResponse,
  id: string,
): { sessions: number; dropOff: string | null } {
  const sessions = insights.nodes[id]?.sessions ?? 0;
  const out = insights.edges.filter((edge) => edge.from === id);
  if (out.length === 0) return { sessions, dropOff: null };
  const wentOn = Math.min(
    sessions,
    out.reduce((sum, edge) => sum + edge.sessions, 0),
  );
  return { sessions, dropOff: percent(sessions - wentOn, sessions) };
}

/**
 * Sessions that took a wire, and their share of the sessions that reached the node it leaves
 * (what the overlay writes on the wire).
 */
export function edgeStats(
  insights: FunnelInsightsResponse,
  from: string,
  exit: string,
): { sessions: number; share: string } {
  const sessions = insights.edges
    .filter((edge) => edge.from === from && edge.exit === exit)
    .reduce((sum, edge) => sum + edge.sessions, 0);
  return { sessions, share: percent(sessions, insights.nodes[from]?.sessions ?? 0) };
}

/** One branch of a split: its results, zeros when nobody went that way yet. */
export function branchResult(
  insights: FunnelInsightsResponse,
  splitId: string,
  branchId: string,
): FunnelSplitBranchResult {
  return insights.splits[splitId]?.[branchId] ?? { visitors: 0, signups: 0, purchases: 0 };
}
