/**
 * React Query key for who is editing which funnel. The list polls it; the editor refreshes it once
 * its leave has landed, so going back to the list never shows the tab you just left (issue #66).
 */
export const FUNNEL_PRESENCE_QUERY_KEY = ["admin-funnel-presence"] as const;
