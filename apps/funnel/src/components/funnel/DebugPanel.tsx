"use client";

import { useState, useSyncExternalStore } from "react";
import { DEMO_TOOLS } from "@/config/funnel";
import { ORDER } from "@/content/quiz";
import { consentRequired, setConsent } from "@/lib/consent";
import { jumpTo, sampleAnswers } from "@/lib/devtools";
import { gap, planHeadline, planType, ranking, topHabits } from "@/lib/quiz/logic";
import type { ScreenId } from "@/lib/quiz/types";
import { getState, resetQuiz, update, useFunnel, useHydrated } from "@/lib/store";
import { getDevLog, onDevLog } from "@/services/devlog";
import d from "./DebugPanel.module.css";

/**
 * QA panel: open the funnel with ?debug=1 (remembered for the session). Shows answers, scores, profile, gap, plan,
 * experiments, consent, and everything the mocks "sent" (Pixel, CAPI, Stripe, API, analytics, monitoring).
 * Jump to any screen with the design's sample answers. Off on production unless NEXT_PUBLIC_DEMO_TOOLS=1.
 */
let enabled: boolean | null = null;
/** ?debug=1 turns the panel on for this browser session, ?debug=0 off. Read once per page load. */
function debugEnabled(): boolean {
  if (enabled !== null) return enabled;
  const q = new URLSearchParams(location.search).get("debug");
  try {
    if (q === "1") sessionStorage.setItem("funnel:debug", "1");
    if (q === "0") sessionStorage.removeItem("funnel:debug");
    enabled = sessionStorage.getItem("funnel:debug") === "1";
  } catch {
    enabled = q === "1";
  }
  return enabled;
}

export function DebugPanel() {
  const st = useFunnel();
  const hydrated = useHydrated();
  const [open, setOpen] = useState(false);
  useSyncExternalStore(
    onDevLog,
    () => getDevLog().length,
    () => 0,
  );

  if (!hydrated || !DEMO_TOOLS || !debugEnabled()) return null;
  if (!open)
    return (
      <button type="button" className={d.toggle} onClick={() => setOpen(true)}>
        Debug · {st.cur}
      </button>
    );

  const path = [...st.hist, st.cur];
  const r = ranking(st.answers, path);
  const info = {
    screen: st.cur,
    path,
    primary: r.primary,
    secondary: r.secondary,
    scores: r.sc,
    gap: gap(st.answers, path),
    habits: topHabits(st.answers, path),
    plan: [planType(st.answers), planHeadline(st.answers)],
    variants: st.variants,
    consent: consentRequired() ? (st.consent ?? "undecided") : "not required",
    answers: st.answers,
  };
  return (
    <div className={d.panel}>
      <div className={d.row}>
        <select value={st.cur} onChange={(e) => jumpTo(e.target.value as ScreenId)}>
          {ORDER.map((id) => (
            <option key={id}>{id}</option>
          ))}
        </select>
        <button type="button" onClick={() => update((x) => ({ ...x, answers: sampleAnswers() }))}>
          Sample answers
        </button>
        <a href="/plan">Paywall</a>
        {consentRequired() && (
          <button
            type="button"
            onClick={() => setConsent(getState().consent === "granted" ? "denied" : "granted")}
          >
            Consent: {st.consent ?? "–"}
          </button>
        )}
        <button
          type="button"
          onClick={() => {
            resetQuiz();
            // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- full reload clears in-memory state
            location.href = "/";
          }}
        >
          Restart
        </button>
        <button type="button" className={d.close} onClick={() => setOpen(false)}>
          Close
        </button>
      </div>
      <pre className={d.json}>{JSON.stringify(info, null, 1)}</pre>
      <b>Calls (newest first)</b>
      {getDevLog()
        .slice()
        .reverse()
        .slice(0, 40)
        .map((e, i) => (
          <details key={i}>
            <summary>
              [{e.channel}] {e.name}
            </summary>
            <pre className={d.payload}>{JSON.stringify(e.payload, null, 1)}</pre>
          </details>
        ))}
    </div>
  );
}
