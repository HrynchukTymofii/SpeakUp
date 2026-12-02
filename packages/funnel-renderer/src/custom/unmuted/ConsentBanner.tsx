import { createContext, useContext } from "react";
import type { CustomBlockProps } from "../index";
import { COPY } from "./content";
import s from "./custom.module.css";

/**
 * What the consent banner needs from the app: whether this visitor must be asked (the app decides,
 * e.g. by time zone and its consent mode), what they decided, and where a decision goes (the app
 * stores it, tracks it and sends or drops the events it held). The renderer never reads env or
 * storage itself.
 */
export interface ConsentAdapter {
  required: boolean;
  consent: "granted" | "denied" | null;
  decide: (value: "granted" | "denied") => void;
}

/** The app provides this around the player; without it the banner draws nothing. */
export const ConsentContext = createContext<ConsentAdapter | null>(null);

/**
 * Non-blocking cookie banner for measurement consent, in the page flow under the first screen's
 * answers (v1 hero). Shows while a visitor who must be asked hasn't decided; both choices are
 * equally easy to tap, as valid consent requires.
 */
export function ConsentBanner({ props }: CustomBlockProps<"consent_banner">) {
  const consent = useContext(ConsentContext);
  if (!consent?.required || consent.consent !== null) return null;
  const C = COPY.consent;
  return (
    <aside className={s.consent} role="region" aria-label={C.title}>
      <p className={s.consentText}>
        {C.body} <a href={props.termsHref}>{C.terms}</a>
        {props.privacyHref && (
          <>
            {" · "}
            <a href={props.privacyHref}>{C.privacy}</a>
          </>
        )}
      </p>
      <div className={s.consentActions}>
        <button
          type="button"
          className={`${s.consentButton} ${s.decline}`}
          onClick={() => consent.decide("denied")}
        >
          {C.decline}
        </button>
        <button
          type="button"
          className={`${s.consentButton} ${s.accept}`}
          onClick={() => consent.decide("granted")}
        >
          {C.accept}
        </button>
      </div>
    </aside>
  );
}
