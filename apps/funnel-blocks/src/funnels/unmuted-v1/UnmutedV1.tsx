"use client";

import { Player } from "@speakup/funnel-renderer";
import { ConsentContext, customBlocks, type ConsentAdapter } from "@speakup/funnel-renderer/custom";
import { useMemo, useState } from "react";
import { DEMO_TOOLS, PROGRESS_KEY_PREFIX, RESUME_TTL_DAYS } from "@/config/funnel";
import { consentRequired, setConsent } from "@/lib/consent";
import { splitOverrides } from "@/lib/split";
import { useFunnel, useHydrated } from "@/lib/store";
import { services, type PricePlan } from "@/services";
import { PlansProvider, systemScreens } from "@/system";
import { UNMUTED_V1 } from "./definition";
import { onLead, onPlayerEvent } from "./events";

/** Where the player saves this funnel's run: under the app's prefix, so "start over" clears it. */
export const UNMUTED_V1_STORAGE_KEY = `${PROGRESS_KEY_PREFIX}unmuted-v1`;
/** An unfinished run untouched this long starts over, as the visitor record does (and as v1). */
export const UNMUTED_V1_MAX_AGE_MS = RESUME_TTL_DAYS * 864e5;

/** The renderer's consent banner, backed by this app's consent (lib/consent.ts, the visitor store). */
function useConsent(): ConsentAdapter {
  const { consent } = useFunnel();
  const hydrated = useHydrated();
  return useMemo(
    () => ({
      // Asked only after hydration: the time zone that decides it is the browser's.
      required: hydrated && consentRequired(),
      consent,
      decide: (value) => {
        setConsent(value);
        services.tracking.event("cookie_consent", { value });
      },
    }),
    [consent, hydrated],
  );
}

const logo = (
  <img
    src="/img/brand/unmuted-logo.webp"
    alt="Unmuted"
    width={353}
    height={72}
    style={{ height: 24, width: "auto" }}
  />
);

/** The Unmuted v1 funnel, played from its block definition. */
export function UnmutedV1({ plans }: { plans: PricePlan[] }) {
  const consent = useConsent();
  // Read once, as the player reads its overrides once (its store is made on the first render).
  const [splits] = useState(() =>
    typeof window === "undefined" ? undefined : splitOverrides(window.location.search, DEMO_TOOLS),
  );
  return (
    <PlansProvider plans={plans}>
      <ConsentContext.Provider value={consent}>
        <Player
          definition={UNMUTED_V1}
          storageKey={UNMUTED_V1_STORAGE_KEY}
          maxAgeMs={UNMUTED_V1_MAX_AGE_MS}
          splitOverrides={splits}
          custom={customBlocks}
          system={systemScreens}
          onEvent={onPlayerEvent}
          onLead={onLead}
          logo={logo}
        />
      </ConsentContext.Provider>
    </PlansProvider>
  );
}
